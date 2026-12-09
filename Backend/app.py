"""AguaFlow · API Flask.

Arranque:
    local   ->  flask --app app run --port 8000      (o docker compose up)
    Render  ->  gunicorn -c gunicorn.conf.py app:app

Rutas por archivo:
    app.py                 /health, /api/me, /api/me/role, /api/providers
    routes/orders.py       crear, corregir, unirse, negociar y ver órdenes
    routes/payments.py     aceptar versión, pagar (simulado/Tangem), cancelar, proveedor
    routes/delivery.py     entregas, confirmación/reclamo y liquidación
    routes/fleet.py        flota, cotizaciones, pedido directo, rastreo y calificación
    routes/interview.py    entrevista del agente al piparo
"""

import os
import pathlib

from dotenv import load_dotenv
from flask import Flask, g, jsonify, request
from flask_cors import CORS

load_dotenv()

from auth import require_user  # noqa: E402
from common import ApiError, num  # noqa: E402
from db import get_conn, run_sql_file  # noqa: E402

BASE_DIR = pathlib.Path(__file__).resolve().parent


def _cors_origins():
    raw = os.environ.get("FRONTEND_URL", "http://localhost:5173")
    return [o.strip() for o in raw.split(",") if o.strip()]


def init_db_if_requested():
    """Render free no tiene preDeployCommand: con INIT_DB_ON_START=1 se aplica
    schema.sql + seed.sql al arrancar (ambos son idempotentes). Con
    SEED_DEMO=1 también se cargan los usuarios y la orden de respaldo."""
    if os.environ.get("INIT_DB_ON_START") != "1":
        return
    run_sql_file(str(BASE_DIR / "database" / "schema.sql"))
    run_sql_file(str(BASE_DIR / "database" / "seed.sql"))
    if os.environ.get("SEED_DEMO") == "1":
        run_sql_file(str(BASE_DIR / "database" / "seed_demo.sql"))


def create_app():
    app = Flask(__name__)
    app.json.sort_keys = False
    CORS(
        app,
        resources={r"/api/*": {"origins": _cors_origins()}},
        allow_headers=["Authorization", "Content-Type", "X-User-Id", "Idempotency-Key"],
        methods=["GET", "POST", "PATCH", "OPTIONS"],
    )

    @app.errorhandler(ApiError)
    def _api_error(err: ApiError):
        return jsonify(err.to_dict()), err.status

    @app.errorhandler(404)
    def _not_found(_):
        return jsonify({"error": "not_found", "message": "Ruta no encontrada"}), 404

    @app.errorhandler(405)
    def _method(_):
        return jsonify({"error": "method_not_allowed", "message": "Método no permitido"}), 405

    @app.errorhandler(500)
    def _internal(_):
        return jsonify({"error": "internal_error", "message": "Error interno"}), 500

    # ------------------------------------------------------------ salud
    @app.get("/health")
    @app.get("/api/health")
    def health():
        db_ok = True
        try:
            with get_conn() as conn:
                conn.execute("SELECT 1")
        except Exception:
            db_ok = False
        return jsonify({"ok": True, "db": db_ok})

    # ------------------------------------------------------------ usuario
    @app.get("/api/me")
    @require_user
    def me():
        h = g.household
        with get_conn() as conn:
            prov = conn.execute(
                "SELECT * FROM providers WHERE clerk_user_id = %s", (g.user_id,)
            ).fetchone()
        return jsonify(
            {
                "id": h["id"],
                "name": h["name"],
                "role": h["role"],
                "address": h["address"],
                "wallet_address": h["wallet_address"],
                "interface": "proveedor" if h["role"] == "proveedor" else "cliente",
                "provider": _provider_json(prov) if prov else None,
            }
        )

    @app.post("/api/me/role")
    @require_user
    def set_role():
        body = request.get_json(silent=True) or {}
        role = body.get("role")
        if role not in ("solicitante", "vecino", "proveedor"):
            raise ApiError(400, "invalid_role", "role debe ser solicitante, vecino o proveedor")
        name = body.get("name") or g.household["name"]
        address = body.get("address") or g.household["address"]
        wallet = body.get("wallet_address") or g.household["wallet_address"]
        with get_conn() as conn:
            h = conn.execute(
                """UPDATE households SET role = %s, name = %s, address = %s, wallet_address = %s
                    WHERE id = %s RETURNING *""",
                (role, name, address, wallet, g.household["id"]),
            ).fetchone()
            provider = None
            if role == "proveedor":
                # Datos de la pipa (P01 · Ofrecer servicio). Se crean o actualizan.
                p = body.get("provider") or {}
                existing = conn.execute(
                    "SELECT * FROM providers WHERE clerk_user_id = %s", (g.user_id,)
                ).fetchone()
                claim_id = body.get("claim_provider_id")
                if not existing and claim_id and os.environ.get("DEMO_CLAIM_PROVIDERS") == "1":
                    # Demo con Clerk: la cuenta de proveedor se queda con una pipa
                    # sembrada (p. ej. Pipas Don Beto) para recibir sus pedidos.
                    existing = conn.execute(
                        "UPDATE providers SET clerk_user_id = %s WHERE id = %s RETURNING *",
                        (g.user_id, int(claim_id)),
                    ).fetchone()
                if existing and not body.get("provider"):
                    provider = existing
                elif existing:
                    provider = conn.execute(
                        """UPDATE providers SET
                               name = COALESCE(%s, name), zone = COALESCE(%s, zone),
                               capacity_l = COALESCE(%s, capacity_l),
                               price_per_1000 = COALESCE(%s, price_per_1000),
                               fixed_fee = COALESCE(%s, fixed_fee),
                               min_total = COALESCE(%s, min_total),
                               wallet_address = COALESCE(%s, wallet_address)
                         WHERE id = %s RETURNING *""",
                        (
                            p.get("name"), p.get("zone"), p.get("capacity_l"),
                            p.get("price_per_1000"), p.get("fixed_fee"), p.get("min_total"),
                            p.get("wallet_address") or wallet, existing["id"],
                        ),
                    ).fetchone()
                else:
                    # Precio, zona y capacidad son provisionales: los fija el agente en la
                    # entrevista (GET/POST /api/provider/interview, interview_done=false).
                    provider = conn.execute(
                        """INSERT INTO providers (name, zone, capacity_l, price_per_1000, fixed_fee,
                                                  min_total, wallet_address, clerk_user_id)
                           VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING *""",
                        (
                            p.get("name") or (f"Pipa de {name}" if name else "Mi pipa"),
                            p.get("zone") or "Iztapalapa",
                            int(p.get("capacity_l") or 10000),
                            p.get("price_per_1000") or 200, p.get("fixed_fee") or 0,
                            p.get("min_total") or 600,
                            p.get("wallet_address") or wallet, g.user_id,
                        ),
                    ).fetchone()
            if provider and name:
                # Una pipa de cuenta real no puede llamarse igual que otra (p. ej. quedó
                # "Pipas Don Beto" por el nombre demo que usaba el front como respaldo).
                dup = conn.execute(
                    "SELECT 1 FROM providers WHERE name = %s AND id <> %s LIMIT 1",
                    (provider["name"], provider["id"]),
                ).fetchone()
                if dup:
                    provider = conn.execute(
                        "UPDATE providers SET name = %s WHERE id = %s RETURNING *",
                        (f"Pipa de {name}", provider["id"]),
                    ).fetchone()
        out = {"id": h["id"], "role": h["role"], "name": h["name"], "address": h["address"]}
        if provider:
            out["provider"] = _provider_json(provider)
        return jsonify(out)

    @app.get("/api/providers")
    def list_providers():
        zone = request.args.get("zone")
        with get_conn() as conn:
            if zone:
                rows = conn.execute(
                    "SELECT * FROM providers WHERE active AND lower(zone) = lower(%s) ORDER BY id", (zone,)
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM providers WHERE active ORDER BY id").fetchall()
        return jsonify([_provider_json(p) for p in rows])

    # ------------------------------------------------------------ blueprints
    from routes.delivery import bp as delivery_bp
    from routes.fleet import bp as fleet_bp
    from routes.interview import bp as interview_bp
    from routes.requests import bp as requests_bp
    from routes.orders import bp as orders_bp
    from routes.payments import bp as payments_bp

    app.register_blueprint(orders_bp)
    app.register_blueprint(payments_bp)
    app.register_blueprint(delivery_bp)
    app.register_blueprint(fleet_bp)
    app.register_blueprint(interview_bp)
    app.register_blueprint(requests_bp)

    return app


def _provider_json(p):
    from fleet import tier_for

    return {
        "id": p["id"],
        "name": p["name"],
        "zone": p["zone"],
        "capacity_l": p["capacity_l"],
        "price_per_1000": num(p["price_per_1000"]),
        "fixed_fee": num(p["fixed_fee"]),
        "min_total": num(p["min_total"]),
        "wallet_address": p["wallet_address"],
        "interview_done": bool(p.get("interview_done")),
        "driver": p.get("driver_name"),
        "plate": p.get("plate"),
        "rating": num(p.get("rating_avg")) or 0,
        "rating_count": p.get("rating_count") or 0,
        "tier": tier_for(p.get("rating_avg"), p.get("rating_count")),
    }


init_db_if_requested()
app = create_app()
