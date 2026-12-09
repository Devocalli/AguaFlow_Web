"""Entregas, confirmación/reclamo por hogar, liquidación y evidencia."""

from decimal import Decimal

from flask import Blueprint, g, jsonify, request

from auth import require_provider, require_user
from common import ApiError, get_my_member, lock_order, money, num, serialize_order, touch
from db import get_conn

bp = Blueprint("delivery", __name__)

MAX_EVIDENCE_CHARS = 1_500_000  # ~1.5 MB


def _int_ge0(value, field):
    if isinstance(value, bool) or value is None:
        raise ApiError(400, "invalid_liters", f"{field} debe ser un entero >= 0")
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    if isinstance(value, str) and value.strip().isdigit():
        value = int(value.strip())
    if not isinstance(value, int) or value < 0:
        raise ApiError(400, "invalid_liters", f"{field} debe ser un entero >= 0")
    return value


def _check_evidence(url, required=True):
    if url is None or url == "":
        if required:
            raise ApiError(400, "evidence_required", "Falta evidence_url")
        return None
    if not isinstance(url, str):
        raise ApiError(400, "invalid_evidence", "evidence_url debe ser texto")
    if len(url) > MAX_EVIDENCE_CHARS:
        raise ApiError(413, "evidence_too_large", "La evidencia excede 1.5 MB")
    low = url[:12].lower()
    if not (low.startswith("http://") or low.startswith("https://") or low.startswith("data:image/")):
        raise ApiError(400, "invalid_evidence", "evidence_url debe ser URL http(s) o data:image/...")
    return url


def _is_assigned_provider(conn, order) -> bool:
    if order["provider_id"] is None:
        return False
    row = conn.execute(
        "SELECT 1 FROM providers WHERE id = %s AND clerk_user_id = %s",
        (order["provider_id"], g.user_id),
    ).fetchone()
    return row is not None


def _is_member(conn, order_id) -> bool:
    return conn.execute(
        "SELECT 1 FROM order_members WHERE order_id = %s AND household_id = %s",
        (order_id, g.household["id"]),
    ).fetchone() is not None


def _require_access(conn, order):
    if _is_member(conn, order["id"]) or _is_assigned_provider(conn, order):
        return
    raise ApiError(403, "forbidden", "No tienes acceso a esta orden")


def _get_order(conn, order_id):
    o = conn.execute("SELECT * FROM orders WHERE id = %s", (order_id,)).fetchone()
    if not o:
        raise ApiError(404, "order_not_found", "No existe la orden")
    return o


# --------------------------------------------------------------- proveedor
@bp.post("/api/provider/orders/<int:order_id>/deliveries")
@require_provider
def register_delivery(order_id):
    body = request.get_json(silent=True) or {}
    member_id = body.get("member_id")
    if isinstance(member_id, bool) or not isinstance(member_id, int):
        raise ApiError(400, "invalid_member", "member_id debe ser entero")
    liters = _int_ge0(body.get("liters"), "liters")
    evidence = _check_evidence(body.get("evidence_url"))
    with get_conn() as conn:
        order = lock_order(conn, order_id)
        if order["provider_id"] != g.provider["id"]:
            raise ApiError(404, "order_not_found", "No existe la orden")
        if order["status"] != "funded":
            raise ApiError(409, "order_not_funded", "La orden no está fondeada: no se puede despachar")
        m = conn.execute(
            "SELECT * FROM order_members WHERE id = %s AND order_id = %s FOR UPDATE",
            (member_id, order_id),
        ).fetchone()
        if not m:
            raise ApiError(404, "member_not_found", "El miembro no pertenece a la orden")
        if m["delivery_status"] not in ("pending", "delivered"):
            raise ApiError(409, "already_confirmed", "Este hogar ya confirmó o reclamó su entrega")
        conn.execute(
            """UPDATE order_members
                  SET delivered_liters = %s, evidence_url = %s, delivery_status = 'delivered'
                WHERE id = %s""",
            (liters, evidence, member_id),
        )
        touch(conn, order_id)
        return jsonify(serialize_order(conn, order_id, None))


# --------------------------------------------------------------- hogar
@bp.post("/api/orders/<int:order_id>/confirm")
@require_user
def confirm(order_id):
    body = request.get_json(silent=True) or {}
    ok = body.get("ok")
    if not isinstance(ok, bool):
        raise ApiError(400, "invalid_ok", "ok debe ser booleano")
    liters = body.get("liters")
    if liters is not None:
        liters = _int_ge0(liters, "liters")
    evidence = _check_evidence(body.get("evidence_url"), required=False)
    note = body.get("note")
    note = note.strip() if isinstance(note, str) and note.strip() else None
    hid = g.household["id"]
    with get_conn() as conn:
        order = lock_order(conn, order_id)
        m = get_my_member(conn, order_id, hid)
        if order["status"] != "funded":
            raise ApiError(409, "order_not_funded", "La orden no está en estado funded")
        if m["delivery_status"] in ("confirmed", "disputed"):
            raise ApiError(409, "already_confirmed", "Ya confirmaste o reclamaste tu entrega")
        if ok:
            conf = liters if liters is not None else (
                m["delivered_liters"] if m["delivered_liters"] is not None else m["liters"]
            )
            conn.execute(
                """UPDATE order_members
                      SET delivery_status = 'confirmed', confirmed_liters = %s,
                          note = COALESCE(%s, note), evidence_url = COALESCE(%s, evidence_url)
                    WHERE id = %s""",
                (conf, note, evidence, m["id"]),
            )
        else:
            conn.execute(
                """UPDATE order_members
                      SET delivery_status = 'disputed', confirmed_liters = %s,
                          note = %s, evidence_url = COALESCE(%s, evidence_url)
                    WHERE id = %s""",
                (liters, note or "Sin nota", evidence, m["id"]),
            )
        open_left = conn.execute(
            """SELECT count(*) AS n FROM order_members
                WHERE order_id = %s AND delivery_status NOT IN ('confirmed','disputed')""",
            (order_id,),
        ).fetchone()["n"]
        if open_left == 0:
            conn.execute("UPDATE orders SET status = 'delivered' WHERE id = %s", (order_id,))
        touch(conn, order_id)
        return jsonify(serialize_order(conn, order_id, hid))


# --------------------------------------------------------------- liquidación
def build_settlement(conn, order_id):
    order = _get_order(conn, order_id)
    rows = conn.execute(
        """SELECT m.*, h.name AS household_name
             FROM order_members m JOIN households h ON h.id = m.household_id
            WHERE m.order_id = %s ORDER BY m.id""",
        (order_id,),
    ).fetchall()
    zero = Decimal("0")
    tot = {k: zero for k in ("paid", "released", "retained", "refunded", "pending")}
    households = []
    for m in rows:
        paid = zero
        if m["payment_status"] in ("confirmed", "refunded"):
            paid = money(m["paid_amount"] if m["paid_amount"] is not None else (m["share"] or 0))
        released = retained = refunded = pending = zero
        if order["status"] == "cancelled" or m["payment_status"] == "refunded":
            refunded = paid
        elif m["delivery_status"] == "confirmed":
            released = paid
        elif m["delivery_status"] == "disputed":
            retained = paid
        else:
            pending = paid
        for k, v in (("paid", paid), ("released", released), ("retained", retained),
                     ("refunded", refunded), ("pending", pending)):
            tot[k] += v
        households.append({
            "member_id": m["id"],
            "household_id": m["household_id"],
            "name": m["household_name"],
            "liters": m["liters"],
            "delivered_liters": m["delivered_liters"],
            "confirmed_liters": m["confirmed_liters"],
            "delivery_status": m["delivery_status"],
            "payment_status": m["payment_status"],
            "tx_hash": m["tx_hash"],
            "paid": num(paid),
            "released": num(released),
            "retained": num(retained),
            "refunded": num(refunded),
            "pending": num(pending),
            "note": m["note"],
            "evidence_url": m["evidence_url"],
        })
    provider = None
    if order["provider_id"] is not None:
        p = conn.execute(
            "SELECT id, name, wallet_address FROM providers WHERE id = %s", (order["provider_id"],)
        ).fetchone()
        if p:
            provider = {
                "id": p["id"], "name": p["name"], "wallet_address": p["wallet_address"],
                "released": num(tot["released"]), "retained": num(tot["retained"]),
                "pending": num(tot["pending"]),
            }
    return {
        "order_id": order["id"],
        "status": order["status"],
        "total": num(order["total_price"]),
        "households": households,
        "provider": provider,
        "totals": {k: num(v) for k, v in tot.items()},
    }


@bp.get("/api/orders/<int:order_id>/settlement")
@require_user
def settlement(order_id):
    with get_conn() as conn:
        order = _get_order(conn, order_id)
        _require_access(conn, order)
        return jsonify(build_settlement(conn, order_id))


@bp.post("/api/orders/<int:order_id>/settle")
@require_user
def settle(order_id):
    with get_conn() as conn:
        order = lock_order(conn, order_id)
        if g.household["id"] != order["organizer_id"] and not _is_assigned_provider(conn, order):
            raise ApiError(403, "forbidden", "Solo el organizador o la pipa asignada pueden liquidar")
        if order["status"] != "delivered":
            raise ApiError(409, "invalid_status", "La orden debe estar en 'delivered' para liquidar")
        conn.execute("UPDATE orders SET status = 'settled' WHERE id = %s", (order_id,))
        touch(conn, order_id)
        return jsonify(build_settlement(conn, order_id))


# --------------------------------------------------------------- evidencia
@bp.get("/api/orders/<int:order_id>/evidence")
@require_user
def evidence(order_id):
    with get_conn() as conn:
        order = _get_order(conn, order_id)
        _require_access(conn, order)
        rows = conn.execute(
            """SELECT m.*, h.name AS household_name
                 FROM order_members m JOIN households h ON h.id = m.household_id
                WHERE m.order_id = %s ORDER BY m.id""",
            (order_id,),
        ).fetchall()
    return jsonify([
        {
            "member_id": m["id"],
            "name": m["household_name"],
            "evidence_url": m["evidence_url"],
            "delivered_liters": m["delivered_liters"],
            "delivery_status": m["delivery_status"],
            "note": m["note"],
        }
        for m in rows
    ])
