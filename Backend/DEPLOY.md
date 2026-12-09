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

## d) Render Free

Limitaciones del plan free: sin `preDeployCommand` (por eso `INIT_DB_ON_START`), 512 MB de RAM y el servicio **se duerme a los 15 min** sin tráfico.

**Opción 1: Blueprint**
1. Sube el repositorio a GitHub (rama `main`).
2. Render > **New > Blueprint** > elige el repositorio.
3. En **Blueprint path** escribe `Backend/render.yaml`.
4. Render pide los valores de `DATABASE_URL`, `CLERK_JWKS_URL`, `CLERK_ISSUER`, `GEMINI_API_KEY`, `FRONTEND_URL` y `EVM_RPC_URL` (déjalos vacíos los que aún no uses, p. ej. `EVM_RPC_URL`).
5. **Apply**. Render construye la imagen Docker y despliega.

**Opción 2: Web Service a mano**
1. Render > **New > Web Service** > repositorio > rama `main`.
2. **Runtime**: Docker. **Root Directory**: `Backend`. **Plan**: Free.
3. **Health Check Path**: `/health`.
4. Agrega las variables de la tabla (sección g), incluidas `INIT_DB_ON_START=1`, `SEED_DEMO=1`, `ALLOW_DEV_AUTH=1`.

Después del primer despliegue:

```bash
curl https://aguaflow-api.onrender.com/health      # {"db":true,"ok":true}
```

`FRONTEND_URL` debe ser el origen exacto del front (por ejemplo `https://aguaflow.vercel.app`, sin `/` final; varios con comas). Si no, el navegador bloquea las peticiones por CORS.

**Antes de la demo:** como el servicio se duerme, la primera petición tarda ~50 s. Haz un ping a `/health` unos minutos antes (y otro justo antes de presentar) para despertarlo.

## e) Clerk

**Valores de AguaFlow** (app `app_3NFnBQekd0LmJTzQFyc1dPjPUd6`, instancia de desarrollo; nada de esto es secreto):

| Servicio en Render | Variable | Valor |
|---|---|---|
| Backend | `CLERK_JWKS_URL` | `https://amused-shark-5817.clerk.accounts.dev/.well-known/jwks.json` |
| Backend | `CLERK_ISSUER` | `https://amused-shark-5817.clerk.accounts.dev` |
| Backend | `DEMO_CLAIM_PROVIDERS` | `1` (la cuenta con rol proveedor toma "Pipas Don Beto") |
| Frontend | `VITE_CLERK_PUBLISHABLE_KEY` | `pk_test_YW11c2VkLXNoYXJrLTU4MTcuY2xlcmsuYWNjb3VudHMuZGV2JA` |
| Frontend | `VITE_DEMO_PROVIDER_ID` | `1` |

La `CLERK_SECRET_KEY` (`sk_test_…`) **no se usa** en este proyecto: el backend valida
los tokens con el JWKS público. No la pongas en el front ni en el repo.

En el dashboard de Clerk > **Domains / Allowed origins** agrega la URL del front en
Render si Clerk la rechaza. Las variables `VITE_*` se leen al compilar: después de
cambiarlas en Render hay que hacer **Manual Deploy** del front.

Pasos genéricos:

1. En el dashboard de Clerk > **API Keys** (o **Configure > Developers > API keys**) toma el *Frontend API URL*: `https://<tu-dominio-clerk>`.
2. `CLERK_ISSUER` = `https://<tu-dominio-clerk>` (sin `/` final).
3. `CLERK_JWKS_URL` = `https://<tu-dominio-clerk>/.well-known/jwks.json`.
4. El frontend debe mandar el token en cada petición:
   ```js
   headers: { Authorization: `Bearer ${await getToken()}` }
   ```
5. Cuando funcione, pon `ALLOW_DEV_AUTH=0` (o bórrala) en Render.
6. El `sub` de Clerk (`user_xxx`) es el `clerk_user_id`. Para que una cuenta real use los datos demo, cambia el `clerk_user_id` correspondiente (ver comentario en `seed_demo.sql`).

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
