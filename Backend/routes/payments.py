"""Aceptar versión, pagar (simulado/Tangem), cancelar y vista del proveedor."""

import os
import secrets

import psycopg
from flask import Blueprint, g, jsonify, request

import tangem
from auth import require_provider, require_user
from common import ApiError, get_my_member, lock_order, money, num, serialize_order, touch
from db import get_conn

bp = Blueprint("payments", __name__)


def _body() -> dict:
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def _version(body: dict) -> int:
    try:
        return int(body.get("version"))
    except (TypeError, ValueError):
        raise ApiError(400, "version_required", "Falta version (entero)")


def _check_version(order: dict, version: int):
    if version != order["version"]:
        raise ApiError(
            409, "version_conflict", "La orden cambió; revisa la nueva versión",
            {"current_version": order["version"]},
        )


def _maybe_mark_accepted(conn, order: dict) -> None:
    o = conn.execute("SELECT * FROM orders WHERE id = %s", (order["id"],)).fetchone()
    if o["status"] != "offered" or o["provider_accepted_version"] != o["version"]:
        return
    members = conn.execute(
        "SELECT accepted_version FROM order_members WHERE order_id = %s", (o["id"],)
    ).fetchall()
    if members and all(m["accepted_version"] == o["version"] for m in members):
        conn.execute("UPDATE orders SET status = 'accepted', updated_at = now() WHERE id = %s", (o["id"],))


# ------------------------------------------------------------ comprador
@bp.post("/api/orders/<int:order_id>/accept")
@require_user
def accept(order_id):
    version = _version(_body())
    with get_conn() as conn:
        order = lock_order(conn, order_id)
        me = get_my_member(conn, order_id, g.household["id"])
        if order["status"] not in ("offered", "accepted"):
            raise ApiError(409, "order_not_offered", "La orden no está en una oferta aceptable")
        _check_version(order, version)
        conn.execute("UPDATE order_members SET accepted_version = %s WHERE id = %s", (version, me["id"]))
        touch(conn, order_id)
        _maybe_mark_accepted(conn, order)
        return jsonify(serialize_order(conn, order_id, g.household["id"]))


# ------------------------------------------------------------ proveedor
@bp.get("/api/provider/orders")
@require_provider
def provider_orders():
    status = request.args.get("status")
    with get_conn() as conn:
        if status:
            rows = conn.execute(
                "SELECT id FROM orders WHERE provider_id = %s AND status = %s ORDER BY created_at DESC, id DESC",
                (g.provider["id"], status),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT id FROM orders WHERE provider_id = %s ORDER BY created_at DESC, id DESC",
                (g.provider["id"],),
            ).fetchall()
        return jsonify([serialize_order(conn, r["id"], None) for r in rows])


@bp.get("/api/provider/orders/<int:order_id>")
@require_provider
def provider_order(order_id):
    with get_conn() as conn:
        o = conn.execute("SELECT provider_id FROM orders WHERE id = %s", (order_id,)).fetchone()
        if not o or o["provider_id"] != g.provider["id"]:
            raise ApiError(404, "order_not_found", "No existe la orden")
        return jsonify(serialize_order(conn, order_id, None))


def _my_provider_order(conn, order_id: int) -> dict:
    order = lock_order(conn, order_id)
    if order["provider_id"] != g.provider["id"]:
        raise ApiError(404, "order_not_found", "No existe la orden")
    return order


@bp.post("/api/provider/orders/<int:order_id>/accept")
@require_provider
def provider_accept(order_id):
    version = _version(_body())
    with get_conn() as conn:
        order = _my_provider_order(conn, order_id)
        # Idempotente: si ya firmó esta versión (p. ej. pipa simulada), no es error.
        if order["provider_accepted_version"] == version and order["version"] == version:
            return jsonify(serialize_order(conn, order_id, None))
        if order["status"] != "offered":
            raise ApiError(409, "order_not_offered", "La orden no está ofrecida")
        _check_version(order, version)
        conn.execute("UPDATE orders SET provider_accepted_version = %s WHERE id = %s", (version, order_id))
        touch(conn, order_id)
        _maybe_mark_accepted(conn, order)
        return jsonify(serialize_order(conn, order_id, None))


@bp.post("/api/provider/orders/<int:order_id>/reject")
@require_provider
def provider_reject(order_id):
    reason = str(_body().get("reason") or "").strip() or "sin motivo"
    with get_conn() as conn:
        order = _my_provider_order(conn, order_id)
        if order["status"] != "offered":
            raise ApiError(409, "order_not_offered", "La orden no está ofrecida")
        nxt = conn.execute(
            "SELECT COALESCE(MAX(round), 0) + 1 AS n FROM negotiation_log WHERE order_id = %s", (order_id,)
        ).fetchone()["n"]
        conn.execute(
            """INSERT INTO negotiation_log (order_id, provider_id, round, offer, message)
               VALUES (%s, %s, %s, %s, %s)""",
            (order_id, g.provider["id"], nxt, order["total_price"] or 0, f"Proveedor rechazó: {reason}"),
        )
        conn.execute(
            """UPDATE orders SET status = 'no_offer', provider_id = NULL, total_price = NULL,
                      provider_accepted_version = NULL, updated_at = now() WHERE id = %s""",
            (order_id,),
        )
        conn.execute(
            "UPDATE order_members SET share = NULL, accepted_version = NULL WHERE order_id = %s", (order_id,)
        )
        return jsonify(serialize_order(conn, order_id, None))


# ------------------------------------------------------------ pago
@bp.get("/api/orders/<int:order_id>/payment-request")
@require_user
def payment_request(order_id):
    with get_conn() as conn:
        order = conn.execute("SELECT * FROM orders WHERE id = %s", (order_id,)).fetchone()
        if not order:
            raise ApiError(404, "order_not_found", "No existe la orden")
        me = get_my_member(conn, order_id, g.household["id"])
        if order["status"] != "accepted" or not order["provider_id"]:
            raise ApiError(409, "order_not_accepted", "La orden aún no está aceptada por todos")
        prov = conn.execute("SELECT * FROM providers WHERE id = %s", (order["provider_id"],)).fetchone()
        return jsonify(tangem.payment_request(order, me, prov))


def _payment_dict(m: dict, status: str | None = None) -> dict:
    return {
        "status": status or m["payment_status"],
        "mode": m["payment_mode"],
        "tx_hash": m["tx_hash"],
        "amount": num(m["paid_amount"] if m["paid_amount"] is not None else m["share"]),
    }


def _replay(conn, order_id: int, me_id: int):
    m = conn.execute("SELECT * FROM order_members WHERE id = %s", (me_id,)).fetchone()
    body = serialize_order(conn, order_id, g.household["id"])
    body["payment"] = _payment_dict(m)
    body["idempotent_replay"] = True
    return jsonify(body), 200


def _do_pay(order_id: int, key: str, tx_hash: str | None):
    with get_conn() as conn:
        order = lock_order(conn, order_id)
        me = get_my_member(conn, order_id, g.household["id"])

        existing = conn.execute("SELECT * FROM order_members WHERE idem_key = %s", (key,)).fetchone()
        if existing:
            if existing["id"] != me["id"] or existing["order_id"] != order_id:
                raise ApiError(409, "idempotency_key_conflict", "La llave de idempotencia ya se usó")
            if existing["payment_status"] == "confirmed":
                return _replay(conn, order_id, me["id"])
            if existing["tx_hash"] and not tx_hash:
                tx_hash = existing["tx_hash"]  # reintento de un pago pendiente
        if me["payment_status"] == "confirmed":
            return _replay(conn, order_id, me["id"])

        if order["status"] != "accepted":
            raise ApiError(409, "order_not_accepted", "La orden no está aceptada; aún no se puede pagar")
        if me["accepted_version"] != order["version"]:
            raise ApiError(409, "version_conflict", "Debes aceptar la versión vigente antes de pagar",
                           {"current_version": order["version"]})

        if tx_hash is None:
            if os.environ.get("PAYMENT_MODE") == "tangem":
                raise ApiError(400, "tx_hash_required", "Se requiere tx_hash (modo Tangem)")
            mode, tx, status = "simulated", "SIM-" + secrets.token_hex(8), "confirmed"
        else:
            if not tangem.is_valid_tx_hash(tx_hash):
                raise ApiError(400, "invalid_tx_hash", "tx_hash con formato inválido")
            dup = conn.execute(
                "SELECT id FROM order_members WHERE tx_hash = %s AND id <> %s", (tx_hash, me["id"])
            ).fetchone()
            if dup:
                raise ApiError(409, "tx_hash_already_used", "Ese tx_hash ya se usó en otro pago")
            prov = conn.execute("SELECT wallet_address FROM providers WHERE id = %s", (order["provider_id"],)).fetchone()
            res = tangem.verify_tx(tx_hash, prov["wallet_address"] if prov else None)
            if res["status"] == "failed":
                raise ApiError(402, "payment_failed", res["detail"])
            mode, tx = "tangem", tx_hash
            status = "none" if res["status"] == "pending" else "confirmed"

        if status == "confirmed":
            conn.execute(
                """UPDATE order_members SET idem_key = %s, payment_mode = %s, tx_hash = %s,
                          payment_status = 'confirmed', paid_amount = share, paid_at = now() WHERE id = %s""",
                (key, mode, tx, me["id"]),
            )
            pending = conn.execute(
                "SELECT 1 FROM order_members WHERE order_id = %s AND payment_status <> 'confirmed'", (order_id,)
            ).fetchone()
            if not pending:
                conn.execute("UPDATE orders SET status = 'funded' WHERE id = %s", (order_id,))
                from routes.fleet import maybe_dispatch
                maybe_dispatch(conn, order_id)
            touch(conn, order_id)
            code = 200
        else:
            conn.execute(
                "UPDATE order_members SET idem_key = %s, payment_mode = %s, tx_hash = %s WHERE id = %s",
                (key, mode, tx, me["id"]),
            )
            code = 202

        m = conn.execute("SELECT * FROM order_members WHERE id = %s", (me["id"],)).fetchone()
        body = serialize_order(conn, order_id, g.household["id"])
        body["payment"] = _payment_dict(m, "pending" if code == 202 else None)
        return jsonify(body), code


@bp.post("/api/orders/<int:order_id>/pay")
@require_user
def pay(order_id):
    body = _body()
    key = str(body.get("idempotency_key") or request.headers.get("Idempotency-Key") or "").strip()
    if not key:
        raise ApiError(400, "idempotency_key_required", "Falta idempotency_key")
    tx_hash = body.get("tx_hash") or None
    if tx_hash is not None and not isinstance(tx_hash, str):
        raise ApiError(400, "invalid_tx_hash", "tx_hash con formato inválido")
    try:
        return _do_pay(order_id, key, tx_hash)
    except psycopg.errors.UniqueViolation:
        # carrera con la misma llave: la segunda vuelta la ve como replay/conflicto
        return _do_pay(order_id, key, tx_hash)


# ------------------------------------------------------------ cancelar
@bp.post("/api/orders/<int:order_id>/cancel")
@require_user
def cancel(order_id):
    with get_conn() as conn:
        order = lock_order(conn, order_id)
        if order["organizer_id"] != g.household["id"]:
            raise ApiError(403, "not_organizer", "Solo el organizador puede cancelar")
        if order["status"] not in ("draft", "offered", "no_offer", "accepted"):
            if order["status"] == "cancelled":
                return jsonify(serialize_order(conn, order_id, g.household["id"]))
            raise ApiError(409, "cannot_cancel_after_funded", "No se puede cancelar una orden ya fondeada")
        conn.execute("UPDATE orders SET status = 'cancelled', updated_at = now() WHERE id = %s", (order_id,))
        conn.execute(
            "UPDATE order_members SET payment_status = 'refunded' WHERE order_id = %s AND payment_status = 'confirmed'",
            (order_id,),
        )
        return jsonify(serialize_order(conn, order_id, g.household["id"]))
