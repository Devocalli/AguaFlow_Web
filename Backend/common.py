"""Piezas compartidas por todas las rutas: errores, reparto y serialización.

Contrato de GET /api/orders/<id> -> serialize_order(). Los demás endpoints que
devuelven una orden deben usar la misma función para que el front reciba
siempre la misma forma.
"""

import secrets
import string
from decimal import ROUND_HALF_UP, Decimal


class ApiError(Exception):
    """Error que se convierte en JSON {"error": code, "message": msg} con status."""

    def __init__(self, status: int, code: str, message: str = "", extra: dict | None = None):
        super().__init__(message or code)
        self.status = status
        self.code = code
        self.message = message or code
        self.extra = extra or {}

    def to_dict(self):
        return {"error": self.code, "message": self.message, **self.extra}


CENT = Decimal("0.01")


def money(x) -> Decimal:
    return Decimal(str(x)).quantize(CENT, rounding=ROUND_HALF_UP)


def num(x):
    """Decimal -> int si es entero, si no float (para JSON limpio)."""
    if x is None:
        return None
    d = Decimal(str(x))
    return int(d) if d == d.to_integral_value() else float(d)


def split(total, members):
    """Reparte `total` según litros.

    members: lista de dicts con "id" y "liters" (en orden estable).
    share_i = round(total * liters_i / suma_litros, 2); el último absorbe los
    centavos para que la suma sea exactamente `total`.
    Devuelve {member_id: Decimal}.
    """
    total = money(total)
    members = list(members)
    if not members:
        return {}
    suma = sum(int(m["liters"]) for m in members)
    if suma <= 0:
        raise ApiError(400, "invalid_liters", "La suma de litros debe ser mayor a 0")
    shares = {}
    acc = Decimal("0")
    for m in members[:-1]:
        s = money(total * int(m["liters"]) / suma)
        shares[m["id"]] = s
        acc += s
    shares[members[-1]["id"]] = total - acc
    return shares


def new_invite_code(n: int = 6) -> str:
    alphabet = string.ascii_uppercase + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(n))


def lock_order(conn, order_id: int) -> dict:
    """SELECT ... FOR UPDATE de la orden; 404 si no existe."""
    order = conn.execute("SELECT * FROM orders WHERE id = %s FOR UPDATE", (order_id,)).fetchone()
    if not order:
        raise ApiError(404, "order_not_found", "No existe la orden")
    return order


def get_my_member(conn, order_id: int, household_id: int) -> dict:
    m = conn.execute(
        "SELECT * FROM order_members WHERE order_id = %s AND household_id = %s",
        (order_id, household_id),
    ).fetchone()
    if not m:
        raise ApiError(403, "not_a_member", "No eres parte de esta orden")
    return m


def touch(conn, order_id: int) -> None:
    conn.execute("UPDATE orders SET updated_at = now() WHERE id = %s", (order_id,))


def serialize_order(conn, order_id: int, household_id: int | None = None) -> dict:
    """Estado completo de la orden según el contrato de API."""
    o = conn.execute("SELECT * FROM orders WHERE id = %s", (order_id,)).fetchone()
    if not o:
        raise ApiError(404, "order_not_found", "No existe la orden")

    from fleet import tier_for  # import perezoso: fleet importa este módulo

    offer = None
    if o["provider_id"] is not None:
        p = conn.execute(
            """SELECT id, name, wallet_address, fixed_fee, driver_name, plate, rating_avg, rating_count
                 FROM providers WHERE id = %s""", (o["provider_id"],)
        ).fetchone()
        offer = {
            "provider": {
                "id": p["id"], "name": p["name"], "wallet_address": p["wallet_address"],
                "driver": p["driver_name"], "plate": p["plate"],
                "rating": num(p["rating_avg"]) or 0, "rating_count": p["rating_count"] or 0,
                "tier": tier_for(p["rating_avg"], p["rating_count"]),
            },
            "total": num(o["total_price"]),
            # Cargo fijo de traslado de la pipa (incluido en total): no se oculta.
            "fixed_fee": num(p["fixed_fee"]),
            "provider_accepted_version": o["provider_accepted_version"],
        }

    rows = conn.execute(
        """SELECT m.*, h.name AS household_name
             FROM order_members m JOIN households h ON h.id = m.household_id
            WHERE m.order_id = %s ORDER BY m.id""",
        (order_id,),
    ).fetchall()
    members = []
    confirmed = Decimal("0")
    for m in rows:
        if m["payment_status"] == "confirmed":
            confirmed += Decimal(str(m["paid_amount"] if m["paid_amount"] is not None else m["share"] or 0))
        members.append(
            {
                "id": m["id"],
                "household_id": m["household_id"],
                "name": m["household_name"],
                "liters": m["liters"],
                "share": num(m["share"]),
                "accepted_version": m["accepted_version"],
                "payment_status": m["payment_status"],
                "payment_mode": m["payment_mode"],
                "tx_hash": m["tx_hash"],
                "delivery_status": m["delivery_status"],
                "delivered_liters": m["delivered_liters"],
                "confirmed_liters": m["confirmed_liters"],
                "evidence_url": m["evidence_url"],
                "note": m["note"],
                "is_me": household_id is not None and m["household_id"] == household_id,
                "is_organizer": m["household_id"] == o["organizer_id"],
            }
        )

    my_rating = None
    if household_id is not None:
        r = conn.execute(
            "SELECT stars FROM ratings WHERE order_id = %s AND household_id = %s",
            (order_id, household_id),
        ).fetchone()
        my_rating = r["stars"] if r else None
    is_member = household_id is not None and any(m["is_me"] for m in members)
    can_rate = bool(
        is_member and my_rating is None and o["provider_id"] is not None
        and o["status"] in ("delivered", "settled")
    )

    log = conn.execute(
        """SELECT l.round, l.offer, l.message, p.name AS provider, p.id AS provider_id
             FROM negotiation_log l JOIN providers p ON p.id = l.provider_id
            WHERE l.order_id = %s ORDER BY l.provider_id, l.round""",
        (order_id,),
    ).fetchall()

    return {
        "id": o["id"],
        "status": o["status"],
        "version": o["version"],
        "invite_code": o["invite_code"],
        "raw_text": o["raw_text"],
        "liters_total": o["liters_total"],
        "zone": o["zone"],
        "time_window": o["time_window"],
        "max_budget": num(o["max_budget"]),
        "organizer_id": o["organizer_id"],
        "offer": offer,
        "members": members,
        "funding": {"confirmed": num(confirmed), "total": num(o["total_price"]) if o["total_price"] is not None else None},
        "negotiation_log": [
            {
                "round": r["round"],
                "provider": r["provider"],
                "provider_id": r["provider_id"],
                "offer": num(r["offer"]),
                "message": r["message"],
            }
            for r in log
        ],
        "created_at": o["created_at"].isoformat() if o["created_at"] else None,
        "updated_at": o["updated_at"].isoformat() if o["updated_at"] else None,
        "lat": o["lat"],
        "lng": o["lng"],
        "address": o["address"],
        "scheduled_at": o["scheduled_at"].isoformat() if o["scheduled_at"] else None,
        "mode": o["mode"] or "negotiated",
        "my_rating": my_rating,
        "can_rate": can_rate,
    }
