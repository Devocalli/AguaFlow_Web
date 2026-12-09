"""Pipas en el mapa: flota, cotizaciones, pedido directo, rastreo y calificación.

Contrato en API_PIPAS.md. La lógica pura está en fleet.py; aquí solo la
conexión con la base de datos y las rutas.
"""

import json
import math
from decimal import Decimal

from flask import Blueprint, g, jsonify, request

import fleet
from auth import require_user
from common import ApiError, lock_order, money, new_invite_code, num, serialize_order, split, touch
from db import get_conn

# Evidencia que dejan las pipas simuladas al llegar (dibujo de una pipa).
SIM_EVIDENCE = (
    "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 70'>"
    "<rect width='120' height='70' fill='%23E6F4F3'/><rect x='10' y='22' width='62' height='28' rx='6' "
    "fill='%230A7C7A'/><rect x='74' y='30' width='30' height='20' rx='4' fill='%230B2545'/>"
    "<circle cx='30' cy='54' r='7' fill='%230B2545'/><circle cx='88' cy='54' r='7' fill='%230B2545'/></svg>"
)


def is_simulated(prov) -> bool:
    """Pipa de demo (sembrada, sin cuenta real de Clerk): acepta y entrega sola."""
    return bool(prov) and not str(prov.get("clerk_user_id") or "").startswith("user_")


def auto_accept(conn, order_id: int, prov) -> None:
    """Las pipas simuladas firman en automático la versión vigente del pedido."""
    if is_simulated(prov):
        conn.execute(
            "UPDATE orders SET provider_accepted_version = version WHERE id = %s", (order_id,)
        )


bp = Blueprint("fleet", __name__)


# ---------------------------------------------------------------- helpers
def _body() -> dict:
    data = request.get_json(silent=True)
    if data is None:
        return {}
    if not isinstance(data, dict):
        raise ApiError(400, "invalid_body", "El cuerpo debe ser un objeto JSON")
    return data


def _coord(v, field, lo, hi) -> float:
    if isinstance(v, bool) or v is None or v == "":
        raise ApiError(400, "invalid_" + field, f"{field} debe ser un número")
    try:
        x = float(v)
    except (TypeError, ValueError):
        raise ApiError(400, "invalid_" + field, f"{field} debe ser un número")
    if not math.isfinite(x) or not lo <= x <= hi:
        raise ApiError(400, "invalid_" + field, f"{field} fuera de rango")
    return x


def _liters(v) -> int:
    try:
        d = Decimal(str(v).replace(",", "").strip())
        if not d.is_finite() or d != d.to_integral_value() or d <= 0 or d > 1_000_000:
            raise ValueError
    except Exception:
        raise ApiError(400, "invalid_liters", "liters debe ser un entero positivo")
    return int(d)


def _json_field(v):
    if isinstance(v, str):
        try:
            return json.loads(v)
        except ValueError:
            return None
    return v


def motion(p) -> tuple:
    """(route, period_s, phase) de la pipa; si faltan, se generan de forma determinista."""
    route = _json_field(p.get("route"))
    if not route or len(route) < 2:
        if p.get("base_lat") is not None and p.get("base_lng") is not None:
            lat, lng = p["base_lat"], p["base_lng"]
        else:
            lat, lng = fleet.zone_center(p.get("zone"))
        route = fleet.generate_route(lat, lng, int(p["id"]))
    period = p.get("period_s") or fleet.DEFAULT_PERIOD_S
    phase = p.get("phase")
    if phase is None:
        phase = (int(p["id"]) * 0.137) % 1.0
    return route, period, phase


def active_trips(conn) -> dict:
    """provider_id -> pedido fondeado y despachado más reciente."""
    rows = conn.execute(
        """SELECT DISTINCT ON (provider_id) * FROM orders
            WHERE status = 'funded' AND dispatched_at IS NOT NULL AND provider_id IS NOT NULL
            ORDER BY provider_id, dispatched_at DESC"""
    ).fetchall()
    return {r["provider_id"]: r for r in rows}


def trip_position(order, t):
    a = _json_field(order["dispatched_from"]) or {}
    a = (a.get("lat"), a.get("lng"))
    if a[0] is None:
        return None
    b = (order["lat"], order["lng"]) if order["lat"] is not None and order["lng"] is not None else a
    k = fleet.trip_progress(order["dispatched_at"].timestamp(), t)
    return fleet.lerp_point(a, b, k)


def provider_view(p, trip, t) -> dict:
    """Estado de una pipa en el instante t (posición, estado, nivel)."""
    route, period, phase = motion(p)
    tier = fleet.tier_for(p["rating_avg"], p["rating_count"])
    pos = None
    if trip is not None:
        status = "en_servicio"
        pos = trip_position(trip, t)
    elif not fleet.is_open(p["work_days"], p["work_hours"], t):
        status = "fuera_de_horario"
    else:
        status = "disponible"
    if pos is None:
        pos = fleet.truck_position(route, period, phase, t)
    return {"route": route, "period_s": period, "phase": phase, "tier": tier,
            "status": status, "lat": pos[0], "lng": pos[1]}


def quote_for(p, view, liters, lat, lng) -> dict:
    dist = fleet.haversine_km(view["lat"], view["lng"], lat, lng)
    q = fleet.compute_quote(liters, dist, p["price_per_1000"], p["price_per_km"],
                            p["fixed_fee"], p["min_total"], view["tier"])
    return {
        "provider_id": p["id"], "name": p["name"], "driver": p["driver_name"], "plate": p["plate"],
        "rating": num(p["rating_avg"]) or 0, "rating_count": p["rating_count"] or 0,
        "tier": view["tier"], "lat": round(view["lat"], 6), "lng": round(view["lng"], 6),
        "distance_km": round(dist, 2), "eta_min": fleet.eta_min(dist),
        "breakdown": q["breakdown"], "total": num(q["total"]), "_total": q["total"],
    }


def _dispatch(conn, order, t) -> None:
    """Fija dispatched_at / dispatched_from si el pedido ya puede salir."""
    sched = order["scheduled_at"].timestamp() if order["scheduled_at"] else None
    disp = order["dispatched_at"].timestamp() if order["dispatched_at"] else None
    if order["provider_id"] is None or not fleet.should_dispatch(order["status"], disp, sched, t):
        return
    p = conn.execute("SELECT * FROM providers WHERE id = %s", (order["provider_id"],)).fetchone()
    route, period, phase = motion(p)
    lat, lng = fleet.truck_position(route, period, phase, t)
    conn.execute(
        """UPDATE orders SET dispatched_at = to_timestamp(%s), dispatched_from = %s::jsonb
            WHERE id = %s""",
        (t, json.dumps({"lat": lat, "lng": lng}), order["id"]),
    )


def maybe_dispatch(conn, order_id: int, t: float | None = None) -> None:
    t = fleet.now() if t is None else t
    order = conn.execute("SELECT * FROM orders WHERE id = %s", (order_id,)).fetchone()
    if order:
        _dispatch(conn, order, t)


def dispatch_due(conn, t) -> None:
    rows = conn.execute(
        """SELECT * FROM orders WHERE status = 'funded' AND dispatched_at IS NULL
                                  AND provider_id IS NOT NULL"""
    ).fetchall()
    for o in rows:
        _dispatch(conn, o, t)


# ---------------------------------------------------------------- flota
@bp.get("/api/fleet")
@require_user
def get_fleet():
    t = fleet.now()
    with get_conn() as conn:
        dispatch_due(conn, t)
        providers = conn.execute("SELECT * FROM providers WHERE active ORDER BY id").fetchall()
        trips = active_trips(conn)
    trucks = []
    for p in providers:
        v = provider_view(p, trips.get(p["id"]), t)
        trucks.append({
            "id": p["id"], "name": p["name"], "driver": p["driver_name"], "plate": p["plate"],
            "capacity_l": p["capacity_l"], "rating": num(p["rating_avg"]) or 0,
            "rating_count": p["rating_count"] or 0, "tier": v["tier"],
            "price_per_1000": num(p["price_per_1000"]), "price_per_km": num(p["price_per_km"]),
            "fixed_fee": num(p["fixed_fee"]), "years_active": p["years_active"],
            "work_days": p["work_days"], "work_hours": p["work_hours"],
            "status": v["status"], "route": v["route"], "period_s": v["period_s"],
            "phase": v["phase"], "lat": round(v["lat"], 6), "lng": round(v["lng"], 6),
            "zone": p["zone"],
        })
    return jsonify({"server_time": t, "trucks": trucks})


# ---------------------------------------------------------------- cotizaciones
def build_quotes(conn, liters, lat, lng, t, only_provider=None) -> list:
    providers = conn.execute(
        "SELECT * FROM providers WHERE active AND capacity_l >= %s ORDER BY id", (liters,)
    ).fetchall()
    trips = active_trips(conn)
    out = []
    for p in providers:
        if only_provider is not None and p["id"] != only_provider:
            continue
        v = provider_view(p, trips.get(p["id"]), t)
        if v["status"] == "fuera_de_horario":
            continue
        out.append(quote_for(p, v, liters, lat, lng))
    out.sort(key=lambda q: (fleet.tier_rank(q["tier"]), q["_total"], q["eta_min"]))
    for q in out:
        q.pop("_total")
    return out


@bp.get("/api/quotes")
@require_user
def get_quotes():
    lat = _coord(request.args.get("lat"), "lat", -90, 90)
    lng = _coord(request.args.get("lng"), "lng", -180, 180)
    liters = _liters(request.args.get("liters"))
    t = fleet.now()
    with get_conn() as conn:
        quotes = build_quotes(conn, liters, lat, lng, t)
    return jsonify({"server_time": t, "liters": liters, "origin": {"lat": lat, "lng": lng},
                    "quotes": quotes})


# ---------------------------------------------------------------- pedido directo
@bp.post("/api/orders/direct")
@require_user
def create_direct():
    body = _body()
    try:
        provider_id = int(body.get("provider_id"))
    except (TypeError, ValueError):
        raise ApiError(400, "invalid_provider_id", "provider_id es obligatorio")
    liters = _liters(body.get("liters"))
    lat = _coord(body.get("lat"), "lat", -90, 90)
    lng = _coord(body.get("lng"), "lng", -180, 180)
    address = body.get("address")
    address = address.strip()[:200] if isinstance(address, str) and address.strip() else None
    t = fleet.now()
    sched_raw = body.get("scheduled_at")
    sched_ts = None
    if sched_raw not in (None, ""):
        sched_ts = fleet.parse_iso(sched_raw)
        if sched_ts is None or sched_ts <= t:
            raise ApiError(400, "invalid_scheduled_at", "scheduled_at debe ser una fecha futura (ISO-8601)")
    budget = body.get("max_budget")
    if budget not in (None, ""):
        try:
            budget = money(Decimal(str(budget).replace(",", "").replace("$", "")))
            if budget <= 0:
                raise ValueError
        except Exception:
            raise ApiError(400, "invalid_max_budget", "max_budget debe ser un número positivo")
    else:
        budget = None

    with get_conn() as conn:
        quotes = build_quotes(conn, liters, lat, lng, t, only_provider=provider_id)
        if not quotes:
            exists = conn.execute(
                "SELECT capacity_l, active FROM providers WHERE id = %s", (provider_id,)
            ).fetchone()
            if not exists or not exists["active"]:
                raise ApiError(404, "provider_not_found", "No existe esa pipa")
            if exists["capacity_l"] < liters:
                raise ApiError(409, "capacity_exceeded", "La pipa no tiene capacidad para esos litros")
            raise ApiError(409, "provider_unavailable", "La pipa está fuera de horario")
        q = quotes[0]
        total = money(q["total"])
        prov = conn.execute("SELECT * FROM providers WHERE id = %s", (provider_id,)).fetchone()
        sched_sql = "to_timestamp(%s)" if sched_ts is not None else "%s"
        order_id = None
        for _ in range(8):
            row = conn.execute(
                f"""INSERT INTO orders (organizer_id, raw_text, liters_total, zone, time_window,
                                       max_budget, status, provider_id, version, total_price,
                                       invite_code, lat, lng, address, scheduled_at, mode)
                   VALUES (%s, %s, %s, %s, %s, %s, 'offered', %s, 1, %s, %s, %s, %s, %s,
                           {sched_sql}, 'direct')
                   ON CONFLICT (invite_code) DO NOTHING RETURNING id""",
                (g.household["id"], f"Pedido directo a {prov['name']}", liters, prov["zone"],
                 _window_text(sched_ts), budget if budget is not None else total, provider_id,
                 total, new_invite_code(), lat, lng, address, sched_ts),
            ).fetchone()
            if row:
                order_id = row["id"]
                break
        if order_id is None:
            raise ApiError(500, "invite_code_failed", "No se pudo generar el código de invitación")
        conn.execute(
            "INSERT INTO order_members (order_id, household_id, liters, share) VALUES (%s, %s, %s, %s)",
            (order_id, g.household["id"], liters, total),
        )
        conn.execute(
            """INSERT INTO negotiation_log (order_id, provider_id, round, offer, message)
               VALUES (%s, %s, 1, %s, %s)""",
            (order_id, provider_id, total, f"Elegiste a {prov['name']}: total ${total:,.2f}"),
        )
        auto_accept(conn, order_id, prov)
        out = serialize_order(conn, order_id, g.household["id"])
    return jsonify(out), 201


def _window_text(sched_ts):
    if sched_ts is None:
        return "lo antes posible"
    from datetime import datetime
    return datetime.fromtimestamp(sched_ts, fleet.MX_TZ).strftime("%d/%m %H:%M")


def requote_direct(conn, order) -> None:
    """Un pedido directo ofrecido cambió de litros: se vuelve a cotizar con la misma pipa."""
    t = fleet.now()
    liters = conn.execute(
        "SELECT COALESCE(SUM(liters), 0) AS s FROM order_members WHERE order_id = %s", (order["id"],)
    ).fetchone()["s"]
    p = conn.execute("SELECT * FROM providers WHERE id = %s", (order["provider_id"],)).fetchone()
    if liters > p["capacity_l"]:
        raise ApiError(409, "capacity_exceeded", "La pipa elegida no tiene capacidad para esos litros")
    v = provider_view(p, active_trips(conn).get(p["id"]), t)
    q = quote_for(p, v, liters, order["lat"] or v["lat"], order["lng"] or v["lng"])
    total = money(q["total"])
    conn.execute(
        # Si el máximo era el total por defecto (nadie lo fijó), sigue al nuevo total.
        """UPDATE orders SET version = version + 1, total_price = %s, provider_accepted_version = NULL,
                             max_budget = CASE WHEN max_budget = total_price THEN %s ELSE max_budget END,
                             liters_total = %s, updated_at = now() WHERE id = %s""",
        (total, total, liters, order["id"]),
    )
    members = conn.execute(
        "SELECT id, liters FROM order_members WHERE order_id = %s ORDER BY id", (order["id"],)
    ).fetchall()
    conn.execute("UPDATE order_members SET accepted_version = NULL WHERE order_id = %s", (order["id"],))
    for mid, share in split(total, members).items():
        conn.execute("UPDATE order_members SET share = %s WHERE id = %s", (share, mid))
    nxt = conn.execute(
        "SELECT COALESCE(MAX(round), 0) + 1 AS n FROM negotiation_log WHERE order_id = %s", (order["id"],)
    ).fetchone()["n"]
    conn.execute(
        """INSERT INTO negotiation_log (order_id, provider_id, round, offer, message)
           VALUES (%s, %s, %s, %s, %s)""",
        (order["id"], p["id"], nxt, total,
         f"Pedido actualizado a {liters:,} L con {p['name']}: total ${total:,.2f}"),
    )
    auto_accept(conn, order["id"], p)


# ---------------------------------------------------------------- rastreo
@bp.get("/api/orders/<int:order_id>/tracking")
@require_user
def tracking(order_id):
    t = fleet.now()
    with get_conn() as conn:
        order = lock_order(conn, order_id)
        member = conn.execute(
            "SELECT 1 FROM order_members WHERE order_id = %s AND household_id = %s",
            (order_id, g.household["id"]),
        ).fetchone()
        is_prov = order["provider_id"] is not None and conn.execute(
            "SELECT 1 FROM providers WHERE id = %s AND clerk_user_id = %s",
            (order["provider_id"], g.user_id),
        ).fetchone()
        if not member and not is_prov:
            raise ApiError(403, "forbidden", "No tienes acceso a esta orden")
        _dispatch(conn, order, t)
        order = conn.execute("SELECT * FROM orders WHERE id = %s", (order_id,)).fetchone()
        prov = None
        if order["provider_id"] is not None:
            prov = conn.execute("SELECT * FROM providers WHERE id = %s", (order["provider_id"],)).fetchone()
        # Pipa simulada que ya llegó: registra la entrega de cada casa con evidencia.
        disp0 = order["dispatched_at"].timestamp() if order["dispatched_at"] else None
        if (order["status"] == "funded" and is_simulated(prov)
                and fleet.tracking_phase(order["status"], disp0, t) == "llego"):
            done = conn.execute(
                """UPDATE order_members SET delivered_liters = liters, evidence_url = %s,
                                            delivery_status = 'delivered'
                    WHERE order_id = %s AND delivery_status = 'pending' RETURNING id""",
                (SIM_EVIDENCE, order_id),
            ).fetchall()
            if done:
                touch(conn, order_id)

    disp = order["dispatched_at"].timestamp() if order["dispatched_at"] else None
    phase = fleet.tracking_phase(order["status"], disp, t)
    dest = {"lat": order["lat"], "lng": order["lng"], "address": order["address"]}
    truck, route, progress, eta = None, [], 0.0, None
    a = _json_field(order["dispatched_from"])
    if disp is not None and a:
        start = (a["lat"], a["lng"])
        end = (order["lat"], order["lng"]) if order["lat"] is not None else start
        progress = fleet.trip_progress(disp, t)
        pos = fleet.lerp_point(start, end, progress)
        truck = {"lat": pos[0], "lng": pos[1]}
        route = [[start[0], start[1]], [end[0], end[1]]]
        eta = math.ceil((1 - progress) * fleet.TRIP_S / 60)
    elif prov is not None:
        r, period, ph = motion(prov)
        pos = fleet.truck_position(r, period, ph, t)
        truck = {"lat": pos[0], "lng": pos[1]}
    if phase == "entregada":
        progress, eta = 1.0, 0
    provider = None
    if prov is not None:
        provider = {
            "id": prov["id"], "name": prov["name"], "driver": prov["driver_name"],
            "plate": prov["plate"], "rating": num(prov["rating_avg"]) or 0,
            "tier": fleet.tier_for(prov["rating_avg"], prov["rating_count"]),
        }
    return jsonify({
        "order_id": order_id, "status": order["status"], "phase": phase, "provider": provider,
        "destination": dest, "truck": truck, "route": route,
        "dispatched_at": order["dispatched_at"].isoformat() if order["dispatched_at"] else None,
        "trip_s": fleet.TRIP_S, "progress": round(progress, 4), "eta_min": eta,
        "scheduled_at": order["scheduled_at"].isoformat() if order["scheduled_at"] else None,
        "server_time": t,
    })


# ---------------------------------------------------------------- calificar
@bp.post("/api/orders/<int:order_id>/rate")
@require_user
def rate(order_id):
    body = _body()
    stars = body.get("stars")
    if isinstance(stars, bool) or not isinstance(stars, (int, float)) or stars != int(stars) \
            or not 1 <= int(stars) <= 5:
        raise ApiError(400, "invalid_stars", "stars debe ser un entero de 1 a 5")
    stars = int(stars)
    comment = body.get("comment")
    comment = comment.strip()[:500] if isinstance(comment, str) and comment.strip() else None
    with get_conn() as conn:
        order = lock_order(conn, order_id)
        member = conn.execute(
            "SELECT 1 FROM order_members WHERE order_id = %s AND household_id = %s",
            (order_id, g.household["id"]),
        ).fetchone()
        if not member:
            raise ApiError(403, "not_a_member", "No eres parte de esta orden")
        if order["status"] not in ("delivered", "settled") or order["provider_id"] is None:
            raise ApiError(409, "order_not_delivered", "Solo se puede calificar un pedido entregado")
        if conn.execute(
            "SELECT 1 FROM ratings WHERE order_id = %s AND household_id = %s",
            (order_id, g.household["id"]),
        ).fetchone():
            raise ApiError(409, "already_rated", "Ya calificaste este pedido")
        prov = conn.execute(
            "SELECT * FROM providers WHERE id = %s FOR UPDATE", (order["provider_id"],)
        ).fetchone()
        conn.execute(
            """INSERT INTO ratings (order_id, household_id, provider_id, stars, comment)
               VALUES (%s, %s, %s, %s, %s)""",
            (order_id, g.household["id"], prov["id"], stars, comment),
        )
        avg, count = fleet.new_rating(prov["rating_avg"], prov["rating_count"], stars)
        conn.execute(
            "UPDATE providers SET rating_avg = %s, rating_count = %s WHERE id = %s",
            (avg, count, prov["id"]),
        )
        touch(conn, order_id)
        out = serialize_order(conn, order_id, g.household["id"])
    out["provider_rating"] = {"rating": avg, "rating_count": count, "tier": fleet.tier_for(avg, count)}
    return jsonify(out)
