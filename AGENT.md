# AGENT.md — Reglas de Trabajo para el Agente (Frontend AguaFlow)

Este archivo define las instrucciones obligatorias para cualquier agente de IA que colabore en este repositorio.

---

## 1. Autorización y Límites de Alcance (Regla Estricta)

- **Única área autorizada para desarrollo:** `Frontend/`.
- **Prohibido trabajar en el Backend:** NO crear, editar, eliminar, refactorizar ni ejecutar comandos de desarrollo/migración dentro de `Backend/` ni en ninguna otra carpeta ajena al Frontend.
- **Archivos en la raíz del proyecto:** Solo se pueden modificar si el usuario lo solicita explícitamente (por ejemplo, `CONTEXT.md` o `AGENT.md`).
- **Dependencias con Backend:** Si una vista o flujo del Frontend necesita un endpoint, contrato de API, webhook o integración con Tangem / Agente IA que aún no existe en el Backend:
  1. **No** tocar `Backend/`.
  2. Definir interfaces/tipos TypeScript y adaptadores/mocks desacoplados dentro de `Frontend/src/` para avanzar sin bloqueo (en coordinación con José).
  3. Informar explícitamente al usuario el contrato esperado para coordinarlo con el equipo de Backend.

---

## 2. Fuente de Verdad del Producto

Antes de diseñar vistas, flujos, estados o textos de interfaz, leer siempre [`CONTEXT.md`](./CONTEXT.md).

### Prioridad de implementación (Hackathon)
1. **MVP esencial** *(Camino principal)* — Obligatorio: `S01–S07`, `V01–V07`, `P01–P07`.
2. **MVP · excepciones** *(También obligatorio)* — Obligatorio: `S08–S14`, `V08–V14`, `P08–P14`.
3. **Después del MVP** *(Propuesta, por validar)* — **NO implementar** (`S15–S21`, `V15–V21`, `P15–P21`) salvo indicación explícita del usuario.

---

## 3. Stack, Decisiones Confirmadas y Comandos (`Frontend/`)

- **Gestor de paquetes (OBLIGATORIO):** **SIEMPRE usar `pnpm`** para instalar dependencias, agregar paquetes y correr scripts (`pnpm install`, `pnpm add`, `pnpm dev`, `pnpm lint`, `pnpm build`). **Nunca usar `npm`, `npx` ni `yarn`** para evitar lockfiles duplicados o inconsistencias.
- **Framework:** React 19 + TypeScript (`~6.0`) + Vite 8.
- **Estilos:** Tailwind CSS v4 (`@tailwindcss/vite`).
- **Autenticación y roles:** **Clerk** (login + onboarding con selección de rol: `solicitante`, `vecino`, `proveedor` + rutas por rol).
- **Pagos / Firma:** **Tangem** (decisión confirmada; descartado Stellar/Soroban porque Tangem no conecta con Stellar).
- **Deploy:** React + TypeScript desplegado en **Render**.
- **Linter:** ESLint 10 (flat config con `typescript-eslint`, `react-hooks` y `react-refresh`).

### Comandos principales (ejecutar dentro de `Frontend/`)
```bash
pnpm install      # Instalar dependencias
pnpm add <pkg>    # Agregar dependencias (siempre con pnpm)
pnpm dev          # Servidor de desarrollo local
pnpm lint         # Verificar reglas de ESLint
pnpm build        # Validación de tipos (tsc -b) + build de producción
pnpm preview      # Previsualizar build de producción
```

---

## 4. Convenciones Técnicas de Frontend

### TypeScript estricto (`tsconfig.app.json`)
Respetar las opciones activas del compilador para evitar errores en `pnpm build`:
- `verbatimModuleSyntax: true` → usar siempre `import type { ... }` para importar tipos e interfaces.
- `erasableSyntaxOnly: true` → **no usar `enum` de TypeScript ni parameter properties** en constructores; usar uniones de literales (`type Role = 'organizer' | 'neighbor' | 'supplier'`) u objetos `as const`.
- `noUnusedLocals: true` y `noUnusedParameters: true` → mantener el código libre de imports, variables y parámetros sin usar.
- `noFallthroughCasesInSwitch: true` → cerrar explícitamente todos los casos en `switch`.

### Arquitectura y UI/UX
- **Mobile-first y responsivo:** Vecinos y repartidores operan principalmente desde teléfono móvil; diseñar primero para pantallas pequeñas y escalar a escritorio.
- **Estilos con Tailwind CSS v4:** Priorizar utilidades de Tailwind y tokens consistentes en `src/index.css`; evitar estilos inline innecesarios.
- **Idioma de la interfaz:** Todo el texto visible al usuario debe estar en **español claro, natural y sin tecnicismos innecesarios**, manteniendo la terminología de `CONTEXT.md` (pipa, litros, reserva, reparto, aporte, fondeo, enmienda, entrega por casa, aclaración, liquidación).
- **Integraciones (Clerk, Tangem, Agente IA, API):** Encapsularlas detrás de servicios/adaptadores en `Frontend/src/` para poder avanzar con mocks y cambiar a integración real con el backend de José sin reescribir la UI.
- **Nuevas dependencias:** Antes de instalar librerías nuevas (siempre con `pnpm add`), confirmar que aportan valor real al MVP y mantener el bundle ligero.

---

## 5. Invariantes de Producto Obligatorias en la UI

Toda pantalla y estado del Frontend debe respetar sin excepción estas reglas de `CONTEXT.md`:

1. **Autonomía por hogar:**
   - La persona organizadora coordina, pero **no acepta, no paga, no confirma entrega ni reclama en nombre de otros vecinos**.
   - Recibir una invitación no inscribe ni genera obligación o deuda al vecino.
2. **Versionado inmutable de acuerdos:**
   - Proveedor y compradores aceptan exactamente la **misma versión** del pedido (precio, litros, horario, cargos y reparto).
   - Lo aceptado nunca se sobrescribe; si hay cambios (enmienda), mostrar diferencias entre versiones y requerir nueva aceptación de los afectados.
3. **Transparencia de costos y mandato:**
   - Mostrar siempre desglose claro: litros por hogar, cargos fijos/traslado, regla de reparto y total verificable (suma de partidas = total).
   - Nunca ocultar cargos, nunca asignar sobrecostos en silencio y nunca inventar precios o disponibilidad cuando no hay oferta válida.
4. **Fondeo e idempotencia de pagos:**
   - Distinguir visualmente entre **pago solicitado** y **pago confirmado/fondeado**.
   - Manejar estados de carga, fallos de red y doble toque de forma segura (consulta de estado e idempotencia para evitar pagos duplicados).
   - Mostrar claramente al proveedor si la orden ya está habilitada/fondeada antes de despachar.
5. **Entrega y liquidación por parada:**
   - Registrar litros recibidos, incidencias y evidencias **por casa/parada**.
   - La confirmación de un hogar no da por entregada toda la ruta.
   - Las devoluciones y liquidaciones se calculan y muestran por partida individual.
6. **Disputas y aclaraciones trazables:**
   - Ante entrega parcial, discrepancia o falta de confirmación, retener lo controvertido bajo reglas claras y mostrar responsable, plazo y seguimiento.
   - El silencio o falta de confirmación **no** equivale a incumplimiento ni dispara reembolsos ciegos.
7. **Roles del proveedor diferenciados:**
   - Dueño/representante autorizado gestiona oferta, cotización, aceptación comercial y cobro.
   - Repartidor documenta la entrega por parada y evidencias, y **no puede alterar precios por su cuenta**.

---

## 6. Plan de Trabajo del Hackathon (Entrega: 5:30 PM · React + TypeScript en Render)

> **Regla:** Marca cada paso con `[x]` al terminarlo. `👥` = en conjunto con José.
> **Regla de oro:** El pago **simulado** debe funcionar de punta a punta antes de conectar Tangem.

### ✅ Ya hecho
- [x] 👥 Red de pagos decidida: **Tangem** (EVM vía WalletConnect).
- [x] Proyecto Vite + React + TS, Clerk (login y onboarding con rol) y deploy en Render.

### Recortes para llegar a tiempo
- Una sola app con 3 vistas según rol; componentes simples y limpios.
- Sin pantalla de diff de versiones: si el backend responde `409`, mostrar `"La oferta cambió"` y recargar.
- Reclamo = botón `"Reportar problema"` en la entrega con nota.

### Paso 1 · 2:55–3:30 PM · Mocks y estructura
- [x] 👥 Copiar el "Contrato de API" a `src/types.ts` (`Order`, `Member`, `Offer`, `LogEntry`). *(Pendiente alinear campos exactos con el backend final de José si cambia algún nombre).*
- [x] `src/api.ts`: función `api(path, opts)` que usa `useAuth().getToken()` de Clerk y manda `Authorization: Bearer`. Variable `VITE_API_URL`. Flag `VITE_USE_MOCKS=true` que devuelve JSON fijos mientras José termina.
- [x] Rutas (react-router): `/` (según rol), `/pedido/nuevo`, `/pedido/:id`, `/unirse/:code`, `/proveedor`, `/proveedor/pedido/:id`.
- [x] Hook `useOrder(id)` que hace `GET /api/orders/:id` cada 3 s (polling) para ver cambios de los demás sin websockets.
- [ ] 👥 Lanzar Devin para algo acotado si José no lo hizo (por ejemplo el componente de tabla de reparto). Guardar el link.

### Paso 2 · 3:30–4:15 PM · Chat, grupo y oferta
- [x] `/pedido/nuevo` (S01, S08): caja de chat. Al enviar, `POST /api/orders {text}`. Mostrar burbuja del agente con la ficha interpretada (litros, zona, horario, presupuesto) en campos editables y botón **Confirmar** → `PATCH /api/orders/:id`.
- [x] En `/pedido/:id`, tarjeta "Invita a tus vecinos" con el link `/unirse/<invite_code>` y botón copiar.
- [x] `/unirse/:code` (V01, V02, V08): muestra zona y organizadora, input de **mis litros**, botones **Unirme** (`POST /api/orders/join`) y **No me interesa** (no crea nada).
- [x] Componente `TablaReparto`: hogar, litros, aporte, aceptó, pagó. Fila propia resaltada. Total abajo.
- [x] Botón **Buscar pipa** (solo organizadora) → `POST /api/orders/:id/negotiate`. Mostrar el `negotiation_log` como mensajes del agente ("Ronda 1: Don Beto ofrece $1,100…"). Si `no_offer`: mensaje claro "Nadie aceptó tus condiciones, no se cobró nada".
- [x] `OfertaCard`: proveedor, total, versión y tu parte.

### Paso 3 · 4:15–4:45 PM · Aceptar, pagar y vista proveedor
- [x] Botón **Aceptar mi parte** → `POST /api/orders/:id/accept {version}`. Si `409`, toast `"La oferta cambió"` y recargar.
- [x] Botón **Pagar mi parte ($475)**: genera `idempotency_key` con `crypto.randomUUID()` una sola vez, deshabilita el botón al click y llama `POST /api/orders/:id/pay`. Estados visibles: "Solicitado" → "Confirmado".
- [x] Barra de fondeo del grupo (`funding.confirmed / funding.total`) y aviso "La pipa sale cuando el grupo complete el fondeo".
- [x] `/proveedor`: lista `GET /api/provider/orders` con litros, zona y total. Botón **Aceptar pedido** → `POST /api/provider/orders/:id/accept {version}`.

### Paso 4 · 4:45–5:05 PM · Entrega y liquidación
- [x] `/proveedor/pedido/:id` (P06): una fila por casa con input de litros, foto (`<input type="file" accept="image/*" capture>` convertida a data URL pequeña) y botón **Registrar entrega**.
- [x] En `/pedido/:id`, para mi hogar: **Recibí bien** o **Reportar problema** (litros recibidos + nota) → `POST /api/orders/:id/confirm`.
- [x] Sección **Liquidación** con `GET /api/orders/:id/settlement`: pagado, liberado, retenido y devuelto de mi parte.
- [ ] Cambiar `VITE_USE_MOCKS=false` y probar contra la API real de José.

### Paso 5 · 5:05–5:30 PM · Cerrar y entregar
- [ ] Redeploy en Render con `VITE_API_URL` de producción y revisar la consola sin errores.
- [ ] 👥 Ensayar demo de 3 min con 3 cuentas de Clerk (Lupita, Ariana y proveedor) en 3 ventanas o navegadores.
- [ ] 👥 Entregar antes de las 5:30 PM.

### Opcional (solo si a las 4:45 todo lo simulado funciona)
- [ ] Botón **Pagar con Tangem**: conectar la wallet por WalletConnect (Reown AppKit + ethers), enviar el monto en testnet a `offer.provider.wallet_address` y mandar el `tx_hash` a `/pay`. Verificar primero que la app Tangem acepte la red de prueba elegida. Si no da tiempo, en el pitch se explica y se muestra el modo simulado.

---

## 7. Checklist antes de Finalizar Cualquier Tarea

Antes de reportar una tarea como completada:
1. Verificar que **no existen cambios fuera de `Frontend/`** (salvo marcar tareas en `AGENT.md` u otros archivos raíz pedidos expresamente por el usuario).
2. Ejecutar `pnpm lint` dentro de `Frontend/` y corregir cualquier error o advertencia introducida.
3. Ejecutar `pnpm build` dentro de `Frontend/` para asegurar compilación limpia de TypeScript y Vite.
4. Revisar que los estados felices (**MVP esencial**) y los estados de error/borde (**MVP · excepciones**) aplicables a la pantalla estén cubiertos.
5. Marcar la tarea correspondiente como `[x]` en la sección **6. Plan de Trabajo del Hackathon** de este archivo.
