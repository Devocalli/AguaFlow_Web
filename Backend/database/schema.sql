-- =====================================================================
-- AguaFlow · esquema de base de datos (PostgreSQL 16 / Neon)
-- Se ejecuta sobre una base vacía:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/schema.sql
-- Es idempotente: se puede correr de nuevo sin borrar datos.
-- Diagrama ER en texto: database/diagrama_ER.txt
-- =====================================================================

-- ---------------------------------------------------------------------
-- households: cada usuario de Clerk (hogar). role decide qué interfaz ve:
--   solicitante / vecino  -> app de clientes
--   proveedor             -> app de la pipa
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS households (
    id              SERIAL PRIMARY KEY,
    clerk_user_id   TEXT NOT NULL UNIQUE,
    name            TEXT,
    role            TEXT NOT NULL DEFAULT 'vecino'
                    CHECK (role IN ('solicitante', 'vecino', 'proveedor')),
    address         TEXT,
    wallet_address  TEXT,                       -- wallet Tangem/EVM del hogar (opcional)
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- providers: pipas. clerk_user_id liga al dueño/repartidor que entra a la
-- interfaz de proveedor. min_total = piso al que baja negociando.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS providers (
    id              SERIAL PRIMARY KEY,
    name            TEXT NOT NULL,
    zone            TEXT NOT NULL,
    capacity_l      INTEGER NOT NULL CHECK (capacity_l > 0),
    price_per_1000  NUMERIC(12,2) NOT NULL CHECK (price_per_1000 >= 0),
    fixed_fee       NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (fixed_fee >= 0),
    min_total       NUMERIC(12,2) NOT NULL CHECK (min_total >= 0),
    wallet_address  TEXT,
    clerk_user_id   TEXT UNIQUE,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_providers_zone ON providers (lower(zone));

-- ---------------------------------------------------------------------
-- orders: el pedido (individual o colectivo).
-- status: draft -> offered | no_offer -> accepted -> funded -> delivered
--         -> settled   (o cancelled antes de funded)
-- version sube cada vez que cambia lo que se acepta (precio, litros,
-- reparto). Aceptar con una versión vieja -> 409.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
    id                          SERIAL PRIMARY KEY,
    organizer_id                INTEGER NOT NULL REFERENCES households(id),
    raw_text                    TEXT,
    liters_total                INTEGER NOT NULL DEFAULT 0 CHECK (liters_total >= 0),
    zone                        TEXT,
    time_window                 TEXT,
    max_budget                  NUMERIC(12,2) CHECK (max_budget IS NULL OR max_budget >= 0),
    status                      TEXT NOT NULL DEFAULT 'draft'
                                CHECK (status IN ('draft','offered','no_offer','accepted',
                                                  'funded','delivered','settled','cancelled')),
    provider_id                 INTEGER REFERENCES providers(id),
    version                     INTEGER NOT NULL DEFAULT 0,
    provider_accepted_version   INTEGER,
    total_price                 NUMERIC(12,2),
    invite_code                 TEXT NOT NULL UNIQUE,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_orders_provider ON orders (provider_id);
CREATE INDEX IF NOT EXISTS idx_orders_organizer ON orders (organizer_id);

-- ---------------------------------------------------------------------
-- order_members: la parte de cada hogar. Cada hogar acepta, paga y
-- confirma SOLO lo suyo.
-- payment_status:  none | confirmed | refunded
-- delivery_status: pending | delivered | confirmed | disputed
-- idem_key: llave de idempotencia de /pay (no cobra dos veces).
-- tx_hash: "SIM-..." en modo simulado, hash EVM real con Tangem.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS order_members (
    id                  SERIAL PRIMARY KEY,
    order_id            INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    household_id        INTEGER NOT NULL REFERENCES households(id),
    liters              INTEGER NOT NULL CHECK (liters > 0),
    share               NUMERIC(12,2),
    accepted_version    INTEGER,
    payment_status      TEXT NOT NULL DEFAULT 'none'
                        CHECK (payment_status IN ('none','confirmed','refunded')),
    payment_mode        TEXT CHECK (payment_mode IN ('simulated','tangem')),
    idem_key            TEXT UNIQUE,
    tx_hash             TEXT,
    paid_amount         NUMERIC(12,2),
    paid_at             TIMESTAMPTZ,
    delivered_liters    INTEGER CHECK (delivered_liters IS NULL OR delivered_liters >= 0),
    evidence_url        TEXT,
    delivery_status     TEXT NOT NULL DEFAULT 'pending'
                        CHECK (delivery_status IN ('pending','delivered','confirmed','disputed')),
    confirmed_liters    INTEGER,
    note                TEXT,
    UNIQUE (order_id, household_id)
);
CREATE INDEX IF NOT EXISTS idx_members_household ON order_members (household_id);

-- ---------------------------------------------------------------------
-- negotiation_log: cada ronda de la negociación del agente.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS negotiation_log (
    id           SERIAL PRIMARY KEY,
    order_id     INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    provider_id  INTEGER NOT NULL REFERENCES providers(id),
    round        INTEGER NOT NULL,
    offer        NUMERIC(12,2) NOT NULL,
    message      TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_neglog_order ON negotiation_log (order_id);

-- ---------------------------------------------------------------------
-- Pipas en el mapa (contrato: API_PIPAS.md). Todo idempotente: se puede
-- re-aplicar sobre una base con datos.
-- providers: datos del piparo, ruta simulada (route = lista cerrada de
-- [lat,lng]; posición = f((t/period_s)+phase)), calificación y entrevista.
-- ---------------------------------------------------------------------
ALTER TABLE providers ADD COLUMN IF NOT EXISTS driver_name     TEXT;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS plate           TEXT;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS price_per_km    NUMERIC(12,2);
ALTER TABLE providers ADD COLUMN IF NOT EXISTS years_active    INTEGER;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS work_days       TEXT;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS work_hours      TEXT;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS base_lat        DOUBLE PRECISION;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS base_lng        DOUBLE PRECISION;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS route           JSONB;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS period_s        INTEGER;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS phase           DOUBLE PRECISION;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS rating_avg      NUMERIC(3,2);
ALTER TABLE providers ADD COLUMN IF NOT EXISTS rating_count    INTEGER DEFAULT 0;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS interview_done  BOOLEAN DEFAULT false;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS interview       JSONB;

-- orders: pedido directo con cita y destino. mode: negotiated | direct.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS lat             DOUBLE PRECISION;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS lng             DOUBLE PRECISION;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS address         TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS scheduled_at    TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispatched_at   TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispatched_from JSONB;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS mode            TEXT DEFAULT 'negotiated';

-- ratings: una calificación por hogar y pedido (1 a 5 estrellas).
CREATE TABLE IF NOT EXISTS ratings (
    id            SERIAL PRIMARY KEY,
    order_id      INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    household_id  INTEGER NOT NULL REFERENCES households(id),
    provider_id   INTEGER NOT NULL REFERENCES providers(id),
    stars         INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
    comment       TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (order_id, household_id)
);
CREATE INDEX IF NOT EXISTS idx_ratings_provider ON ratings (provider_id);
