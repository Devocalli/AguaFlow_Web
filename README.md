<p align="center">
  <img src="Frontend/public/brand/aguaflow-gota-color-claro.svg" alt="AguaFlow" width="96" />
</p>

<h1 align="center">AguaFlow</h1>

<p align="center">
  <strong>Vecinos que cooperan, un agente que negocia.</strong><br/>
  Pide una pipa de agua como pides un auto: ves las pipas en el mapa, eliges, invitas a tus
  vecinos por WhatsApp y cada hogar paga solo su parte. La pipa sale cuando el grupo junta el 100 %.
</p>

<p align="center">
  <a href="https://aguaflow-web.onrender.com"><b>Ver la demo</b></a> ·
  <a href="Backend/DEPLOY.md">Desplegar</a> ·
  <a href="Backend/API_PIPAS.md">Contrato de la API</a> ·
  <a href="Backend/database/diagrama_ER.txt">Diagrama ER</a>
</p>

---

## El problema

En muchas colonias de la CDMX el agua llega por pipa. Una pipa completa (5,000–10,000 L) es
cara para una sola casa, y organizarse entre vecinos es un caos: quién paga, cuánto, y qué pasa
si la pipa no llega o llega incompleta.

## La solución

| Para quien necesita agua | Para quien tiene una pipa |
|---|---|
| Mapa en vivo con las pipas cercanas: nombre, calificación, precio y tiempo de llegada | Un **agente de IA** lo entrevista y fija su tarifa según su zona y su nivel |
| Cotización por pipa: agua + distancia + servicio | Recibe pedidos **ya fondeados**: no trabaja sin cobrar |
| Agenda "lo antes posible" o en un horario | Mapa de navegación hacia cada casa y botón a Google Maps |
| Invita por **WhatsApp**; el reparto entre casas se calcula solo | Registra la entrega por casa con foto |
| Paga solo su parte; el dinero queda en custodia hasta la entrega | Mejor calificación → mejor nivel → mejores precios y más visibilidad |
| Rastreo en vivo de la pipa y calificación de 1 a 5 estrellas | |

### Niveles por calificación

| Nivel | Calificación | Efecto |
|---|---|---|
| 🥇 Oro | ≥ 4.8 (10+ calificaciones) | puede cobrar hasta +10 % y aparece primero |
| 🥈 Plata | ≥ 4.5 | +5 % |
| 🥉 Bronce | < 4.5 | precio base |
| ⚠️ Observación | < 4.0 (5+ calificaciones) | −5 % y aparece al final |
| 🆕 Nuevo | sin calificaciones | precio base |

## Cómo funciona

```mermaid
sequenceDiagram
    autonumber
    actor L as Lupita (pide)
    actor A as Ariana (vecina)
    participant W as AguaFlow
    actor P as Pipa
    L->>W: Elige pipa en el mapa y agenda
    W-->>L: Pedido con link de invitación
    L->>A: Comparte el link por WhatsApp
    A->>W: Se une y aparta sus litros
    W-->>L: Reparto recalculado (misma versión para todos)
    L->>W: Acepta y paga su parte
    A->>W: Acepta y paga su parte
    P->>W: Acepta el pedido
    W-->>P: Fondeado al 100 %: ¡sal!
    P->>W: Entrega por casa con foto (rastreo en vivo)
    L->>W: Confirma y califica
    A->>W: Confirma o reporta problema (su dinero se retiene)
```

Estados de un pedido:

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> offered: el agente negocia / eliges pipa
    draft --> no_offer: nadie acepta tus condiciones
    offered --> accepted: todos aceptan la misma versión
    accepted --> funded: todos pagaron
    funded --> delivered: entregas confirmadas
    delivered --> settled: liquidación
    offered --> cancelled
    accepted --> cancelled: se reembolsa lo pagado
```

Si alguien cambia los litros, el pedido sube de **versión** y todos tienen que volver a aceptar:
nadie paga por un acuerdo que no vio.

## Arquitectura

```mermaid
flowchart LR
    U[Navegador<br/>React + Vite] -- JWT de Clerk --> API[API Flask<br/>Render · Docker]
    U -- inicio de sesión --> C[Clerk]
    API -- valida JWKS --> C
    API --> DB[(PostgreSQL<br/>Neon)]
    API -- entiende pedidos y<br/>entrevista al piparo --> G[Gemini]
    U -- pago opcional --> T[Tangem / WalletConnect<br/>Sepolia]
    U -- mapas --> OSM[OpenStreetMap]
```

| Capa | Tecnología |
|---|---|
| Frontend | React 19, Vite, TypeScript, Tailwind v4, React Router 7, Leaflet + OpenStreetMap |
| Auth | Clerk (`@clerk/react`, Google y correo) |
| Backend | Python 3.12, Flask 3, psycopg 3, gunicorn |
| Base de datos | PostgreSQL 16+ (Neon Free) |
| IA | Google Gemini (`gemini-3.5-flash-lite`) con reglas de respaldo si no hay clave |
| Pagos | Simulados por defecto; Tangem vía Reown AppKit + ethers en Sepolia |
| Deploy | Render Free (Blueprint `render.yaml`), Docker |

> Las 12 pipas del mapa son **simuladas**: se pasean por rutas, aceptan pedidos solas y al
> llegar registran la entrega. Así se puede probar todo el servicio sin piparos reales.
> Una cuenta real con rol "Tengo una pipa" crea su propia pipa y la opera a mano.

## Estructura

```
AguaFlow_Web/
├── render.yaml              # Blueprint de Render: API + front
├── Backend/
│   ├── app.py               # Flask: /api/me, /api/providers, registro de blueprints
│   ├── auth.py              # verificación de JWT de Clerk (JWKS)
│   ├── agent.py             # agente: entender pedidos, negociar, entrevistar al piparo
│   ├── fleet.py             # simulación de flota, cotizaciones, niveles, rastreo
│   ├── routes/              # orders, payments, delivery, fleet, interview
│   ├── database/            # schema.sql, seed.sql, seed_demo.sql, diagrama_ER.txt
│   ├── tests/               # pytest (Postgres embebido)
│   ├── Dockerfile · docker-compose.yml
│   └── DEPLOY.md · API_PIPAS.md
└── Frontend/
    └── src/
        ├── pages/           # PedirPipa, OrderDetail, ProviderInterview, ProviderDelivery…
        ├── components/map/  # mapa, marcadores de pipas, rastreo
        ├── fleet/           # misma fórmula de movimiento que el backend
        ├── backend.ts       # adaptador front ↔ API
        └── api.ts           # cliente HTTP (y mocks locales)
```

## Correr en local

Requisitos: Node 24+ con **pnpm** y Python 3.12 (o Docker para la base).

**1. Base de datos y API**

```bash
cd Backend
cp .env.example .env          # llena DATABASE_URL, CLERK_*, GEMINI_API_KEY
docker compose up -d db       # Postgres en 127.0.0.1:5434 (o usa tu URL de Neon)
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python scripts/init_db.py --demo
flask --app app run --port 8000
```

**2. Frontend**

```bash
cd Frontend
cp .env.example .env          # VITE_CLERK_PUBLISHABLE_KEY, VITE_API_URL=http://localhost:8000
pnpm install
pnpm dev
```

Abre http://localhost:5173.

- **Sin Clerk:** deja `VITE_CLERK_PUBLISHABLE_KEY` vacía y pon `ALLOW_DEV_AUTH=1` en el backend para
  entrar con las personas de demo (Lupita, Ariana, Don Beto).
- **Sin backend:** `VITE_USE_MOCKS=true` corre todo con datos locales.

**Pruebas**

```bash
cd Backend && python -m pytest -q
```

```bash
cd Frontend && pnpm run lint && pnpm run build
```

## Desplegar

Render (API + front) con Neon como base: guía paso a paso en [`Backend/DEPLOY.md`](Backend/DEPLOY.md).

Variables que se capturan en Render (nunca en git):

| Servicio | Variable | Ejemplo |
|---|---|---|
| `aguaflow-api` | `DATABASE_URL` | cadena de Neon |
| `aguaflow-api` | `GEMINI_API_KEY` | clave de Google AI Studio |
| `aguaflow-api` | `FRONTEND_URL` | `https://aguaflow-web.onrender.com` |
| `aguaflow-web` | `VITE_API_URL` | `https://aguaflow-api.onrender.com` (la URL de la **API**, no la del front) |
| `aguaflow-web` | `VITE_WALLETCONNECT_PROJECT_ID` | opcional, para el botón de Tangem |

## API (resumen)

| Método | Ruta | Para qué |
|---|---|---|
| `GET` | `/api/fleet` | pipas y su posición actual |
| `GET` | `/api/quotes?lat&lng&liters` | cotización de cada pipa |
| `POST` | `/api/orders/direct` | pedir a una pipa (con cita opcional) |
| `POST` | `/api/orders` | pedido en texto libre negociado por el agente |
| `POST` | `/api/orders/join` | unirse con el código de invitación |
| `POST` | `/api/orders/<id>/accept` · `/pay` | aceptar la versión y pagar mi parte |
| `GET` | `/api/orders/<id>/tracking` | rastreo en vivo |
| `POST` | `/api/orders/<id>/confirm` · `/rate` | confirmar entrega y calificar |
| `GET/POST` | `/api/provider/interview` | entrevista del agente al piparo |
| `POST` | `/api/provider/orders/<id>/accept` · `/deliveries` | lado de la pipa |

Detalle completo en [`Backend/API_PIPAS.md`](Backend/API_PIPAS.md).

## Seguridad

- Ningún secreto vive en el repo: `.env` está ignorado y Render guarda las claves.
- El backend solo acepta JWT de Clerk validados contra su JWKS público; `CLERK_SECRET_KEY` no se usa.
- Cada hogar solo puede aceptar, pagar y confirmar **su** parte. Los pagos son idempotentes.
- El dinero de un hogar que reporta un problema queda retenido, no se libera a la pipa.

## Equipo

Proyecto de hackathon. Backend: José · Frontend: Ernesto.
