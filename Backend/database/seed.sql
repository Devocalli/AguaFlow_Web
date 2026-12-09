-- =====================================================================
-- AguaFlow · datos base: 4 proveedores de pipa.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/seed.sql
-- Idempotente (ON CONFLICT por clerk_user_id / nombre).
--
-- Negociación esperada para 5,000 L en Iztapalapa con máximo $1,000:
--   Pipas Don Beto       base 100 + 200*5 = 1100 -> 990 -> 950 (piso)  ✔ entra
--   Agua La Esperanza    base 150 + 210*5 = 1200 -> 1080 -> 1020       ✘ no entra
--   Pipas Premium 24/7   base 300 + 400*5 = 2300 -> ... -> 2000         ✘ caro, nunca entra
--   Hidro Coyoacán       otra zona, no participa
-- =====================================================================

INSERT INTO providers (name, zone, capacity_l, price_per_1000, fixed_fee, min_total, wallet_address, clerk_user_id)
VALUES
  ('Pipas Don Beto',      'Iztapalapa', 10000, 200.00, 100.00,  950.00, '0x1111111111111111111111111111111111111111', 'demo_beto'),
  ('Agua La Esperanza',   'Iztapalapa',  6000, 210.00, 150.00, 1020.00, '0x2222222222222222222222222222222222222222', 'demo_esperanza'),
  ('Pipas Premium 24/7',  'Iztapalapa', 20000, 400.00, 300.00, 2000.00, '0x3333333333333333333333333333333333333333', 'demo_premium'),
  ('Hidro Coyoacán',      'Coyoacán',    8000, 180.00, 100.00,  850.00, '0x4444444444444444444444444444444444444444', 'demo_coyoacan')
ON CONFLICT (clerk_user_id) DO NOTHING;
