# AguaFlow · Backend: ejecución y despliegue

Todos los comandos se corren desde la carpeta `Backend/`.

## a) Local con Docker

```bash
docker compose up --build
curl http://localhost:8000/health        # {"db":true,"ok":true}
```

Levanta Postgres 16 (en `127.0.0.1:5434`) con `schema.sql`, `seed.sql` y `seed_demo.sql` ya cargados, y la API en `:8000` con `ALLOW_DEV_AUTH=1`. Para variables extra (Gemini, pagos) crea un `.env` desde `.env.example`; es opcional.

Ejemplos (el header `X-User-Id` simula al usuario):

```bash
curl http://localhost:8000/api/me        -H "X-User-Id: demo_lupita"   # solicitante
curl http://localhost:8000/api/me        -H "X-User-Id: demo_ariana"   # vecino
curl http://localhost:8000/api/me        -H "X-User-Id: demo_beto"     # proveedor (Pipas Don Beto)
curl http://localhost:8000/api/providers
```

Empezar de cero (borra los datos): `docker compose down -v`.

## b) Local sin Docker

Necesitas un Postgres propio (o el de Neon) y su URL.

```bash
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env                      # pon DATABASE_URL y ALLOW_DEV_AUTH=1
python scripts/init_db.py --demo
flask --app app run --port 8000
```

Pruebas: `pytest`.

## c) Neon Free (base de datos)

1. En https://neon.tech crea un proyecto (plan Free).
2. En **Connect** activa **Connection pooling** y copia la connection string: el host debe llevar `-pooler` y terminar en `?sslmode=require`. Esa es la `DATABASE_URL` para la app.
3. Crea el esquema (elige una opción):
   - `psql`: 
     ```bash
     export DATABASE_URL='postgresql://...-pooler.../neondb?sslmode=require'
     psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/schema.sql
     psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/seed.sql
     psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/seed_demo.sql
     ```
   - **SQL Editor** de Neon: pega y ejecuta, en ese orden, `schema.sql`, `seed.sql` y `seed_demo.sql`.
   - Sin psql: `DATABASE_URL='...' python scripts/init_db.py --demo`.
4. Opcional: en Render con `INIT_DB_ON_START=1` y `SEED_DEMO=1` esto se hace solo al arrancar (los archivos son idempotentes), así que el paso 3 no es obligatorio.

Neon Free suspende el cómputo tras unos minutos sin uso; la primera consulta tarda un poco más.

## d) Render Free (API + frontend con un solo Blueprint)

El archivo `render.yaml` está en la **raíz** del repo y crea dos servicios desde `main`:
`aguaflow-api` (Docker, Flask) y `aguaflow-web` (sitio estático, Vite + pnpm).

1. Render > **New > Blueprint** > conecta el repo de AguaFlow > rama `main`.
2. Render pide los valores secretos (`sync: false`):
   - `aguaflow-api`:
     - `DATABASE_URL`: la cadena de Neon (sección c).
     - `GEMINI_API_KEY`.
     - `FRONTEND_URL`: si aún no sabes la URL, pon `https://aguaflow-web.onrender.com`.
   - `aguaflow-web`:
     - `VITE_API_URL`: `https://aguaflow-api.onrender.com`.
     - `VITE_WALLETCONNECT_PROJECT_ID`: opcional, se puede dejar vacía.
3. **Apply**. La API tarda unos minutos (Docker); al arrancar aplica el esquema y los
   datos de demo en Neon (si ya estaban, no los duplica).
4. Copia las URLs reales que asignó Render (pueden llevar un sufijo, p. ej.
   `aguaflow-web-x1y2.onrender.com`). Si no coinciden con lo que capturaste:
   - corrige `FRONTEND_URL` en la API (sin `/` final; varias con comas);
   - corrige `VITE_API_URL` en el front y haz **Manual Deploy** del front, porque `VITE_*`
     se fija al compilar.
5. Clerk > **Domains / Allowed origins**: agrega la URL del front si Clerk la rechaza.
6. Prueba: `https://<api>/health` → `{"ok": true, "db": true}` y abre el front.

Notas del plan Free:
- La API se duerme a los 15 min sin tráfico. Abre `/health` un minuto antes de la demo.
- El front se construye con `corepack enable && pnpm install --frozen-lockfile && pnpm run build`
  y Node 24 (pnpm 12 lo exige). Si Render no tiene corepack, cambia el build a
  `npm i -g pnpm@12.28.0 && pnpm install --frozen-lockfile && pnpm run build`.

## e) Clerk

**Valores de AguaFlow** (app `app_3NFnBQekd0LmJTzQFyc1dPjPUd6`, instancia de desarrollo;
nada de esto es secreto y ya va en `render.yaml`):

| Servicio | Variable | Valor |
|---|---|---|
| API | `CLERK_JWKS_URL` | `https://amused-shark-5817.clerk.accounts.dev/.well-known/jwks.json` |
| API | `CLERK_ISSUER` | `https://amused-shark-5817.clerk.accounts.dev` |
| API | `ALLOW_DEV_AUTH` | `0` (solo tokens de Clerk) |
| API | `DEMO_CLAIM_PROVIDERS` | `0` (cada piparo crea su pipa con la entrevista del agente) |
| Front | `VITE_CLERK_PUBLISHABLE_KEY` | `pk_test_YW11c2VkLXNoYXJrLTU4MTcuY2xlcmsuYWNjb3VudHMuZGV2JA` |

La `CLERK_SECRET_KEY` (`sk_test_…`) **no se usa**: el backend valida los tokens con el
JWKS público. No la pongas en el front ni en el repo.

Cómo se comporta con Clerk:
- Sin sesión, cualquier ruta (incluido un link de invitación `/unirse/CODIGO`) manda al
  login y, al entrar, regresa a esa ruta. Quien llega por invitación ve "Vecino" preseleccionado.
- Una cuenta con rol **Proveedor** crea su propia pipa y el agente la entrevista para fijar
  su tarifa. Sus pedidos los acepta y entrega a mano.
- Las 12 pipas sembradas son simuladas: aceptan solas, viajan en el mapa y al llegar
  registran la entrega con evidencia; el hogar solo confirma y califica.

## f) Tangem (pagos en testnet)

- El front conecta la tarjeta Tangem por **WalletConnect**, firma la transacción hacia `provider.wallet_address` (Sepolia, chain 11155111) y manda el `tx_hash` al endpoint `/pay`.
- `PAYMENT_MODE=mixed`: sin `tx_hash` el pago se simula (útil como respaldo en la demo); con `tx_hash` se registra. `simulated` siempre simula; `tangem` exige `tx_hash`.
- `TANGEM_VERIFY=1` + `EVM_RPC_URL=<RPC de Sepolia>` hace que el backend verifique el recibo de la transacción en la red. Con `TANGEM_VERIFY=0` se acepta el hash sin verificar.

## g) Variables de entorno

| Variable | Obligatoria | Valor / descripción |
|---|---|---|
| `DATABASE_URL` | Sí | Postgres. En Neon: URL pooled (`-pooler`) con `?sslmode=require`. |
| `INIT_DB_ON_START` | No | `1` aplica `schema.sql` + `seed.sql` al arrancar (Render Free). |
| `SEED_DEMO` | No | `1` (con `INIT_DB_ON_START=1`) carga `seed_demo.sql`. |
| `CLERK_JWKS_URL` | Con Clerk | `https://<dominio-clerk>/.well-known/jwks.json` |
| `CLERK_ISSUER` | Recomendada | `https://<dominio-clerk>`; si se omite no se valida el emisor. |
| `ALLOW_DEV_AUTH` | No | `1` acepta `X-User-Id` (solo demo). Apagar al activar Clerk. |
| `FRONTEND_URL` | Sí en prod | Orígenes CORS separados por comas. Default `http://localhost:5173`. |
| `GEMINI_API_KEY` | Para la IA | Llave de Google AI Studio. |
| `GEMINI_MODEL` | No | Modelo de Gemini a usar. |
| `PAYMENT_MODE` | No | `simulated`, `tangem` o `mixed` (default). |
| `TANGEM_VERIFY` | No | `1` verifica el recibo en la red (requiere `EVM_RPC_URL`). |
| `EVM_RPC_URL` | Si verifica | RPC HTTP de Sepolia. |
| `EVM_CHAIN_ID` | No | `11155111` (Sepolia). |
| `PORT` | No | Lo define Render; en local 8000. |
