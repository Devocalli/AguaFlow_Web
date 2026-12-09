# AguaFlow — Contexto del Proyecto

> **AguaFlow: vecinos que cooperan, un agente que negocia.**

---

## 1. Rol y Alcance en este Repositorio

- **Responsabilidad actual:** Desarrollo exclusivamente del **Frontend** (carpeta `Frontend/`).
- **Regla de trabajo:** No modificar archivos ni realizar cambios fuera del alcance del Frontend (por ejemplo, `Backend/` u otras carpetas ajenas al desarrollo frontend), salvo indicación explícita.

---

## 2. Problema y Propuesta de Valor

### El problema
Cuando falta agua, conseguir una pipa implica comparar precios, coordinar vecinos, reunir dinero y confiar en la entrega.

### ¿Qué proponemos?
Una app con un **agente de IA** al que le escribes lo que necesitas. El agente busca proveedores y negocia según tus condiciones:
- Litros
- Ubicación
- Horario
- Presupuesto máximo

El agente te presenta una oferta que cumpla tus condiciones para que tú la aceptes y autorices el pago.

Si varios vecinos comparten la pipa, **AguaFlow calcula cuánto aporta cada hogar** según los litros solicitados y los gastos acordados.

### Ejemplo de referencia (flujo base)
**Lupita** y **Ariana** necesitan **5,000 litros** para dos casas contiguas, **hoy**, con un presupuesto máximo de **$1,000 entre ambas**.
- El agente negocia sin involucrarlas en cada contraoferta.
- Si nadie acepta esas condiciones, lo informa sin comprometer su dinero.

### Confianza y evidencia
- Proveedor y compradores aceptan la **misma versión del pedido**: precio, litros, horario y reparto.
- **Cualquier cambio requiere nueva aceptación.**
- Desde la app pueden **subir evidencia de entrega** y **reportar faltantes o desacuerdos**.

### Objetivo y límites del alcance (Hackathon)
- **Objetivo:** Facilitar compras individuales o colectivas de agua, comparar precios y conservar acuerdos verificables.
- **Alcance realista:** No prometemos el precio más bajo del mercado ni protección absoluta; buscamos demostrar un **flujo completo en el hackathon**.

---

## 3. Tecnología Propuesta

| Tecnología | Rol propuesto | Estado |
| :--- | :--- | :--- |
| **Tangem** | Solicitudes de pago con autorización humana | Pendiente de validación |
| **Stellar y Soroban** | Fondos sujetos a reglas de entrega y devolución | Pendiente de validación |
| **Devin (Cognition)** | Apoyo para desarrollar la solución | Pendiente de validación |

> **Nota:** Todas las integraciones están pendientes de validación técnica.

---

## 4. Reglas Clave de Negocio y UX para el Frontend

Estas invariantes se desprenden de los mapas de historias de usuario y deben reflejarse claramente en estados, vistas y flujos de la interfaz:

1. **Autonomía por hogar:** Quien organiza coordina el grupo, pero **cada hogar declara su propia parte, acepta personalmente, paga solo su aporte, confirma solo su entrega y reclama solo su partida**.
2. **Versión única e inmutable de acuerdos:** Proveedor y compradores aceptan exactamente la misma versión del pedido. Lo aceptado **nunca se sobrescribe**; cualquier enmienda genera una nueva versión comparable que exige nuevo consentimiento de los afectados.
3. **Transparencia de costos y mandato:** No se ocultan cargos de traslado o parada, no se asignan sobrecostos en silencio y no se inventan precios ni disponibilidad. Una contraoferta fuera del mandato no crea una compra.
4. **Estados claros de pago y fondeo:** La UI debe distinguir explícitamente entre **pago solicitado** y **pago confirmado/fondeado**, además de manejar consulta e idempotencia ante fallos de conexión o doble toque.
5. **Entrega y liquidación por parada:** Confirmar una casa **no** da por entregada toda la ruta. Las devoluciones y liquidaciones corresponden exclusivamente a la partida de cada hogar.
6. **Disputas trazables:** Lo controvertido no se libera sin regla; la falta de confirmación o el silencio **no** prueban incumplimiento ni disparan un reembolso ciego. Toda aclaración requiere responsable, plazo y seguimiento trazable.
7. **Separación de roles en proveedor:** Dueño/representante y repartidor pueden ser la misma persona, pero **solo el dueño/autorizado acepta lo comercial**; el repartidor documenta la entrega y no cambia el precio por su cuenta.

---

## 5. Mapas de Historias de Usuario (User Story Maps)

Cada rol se organiza en **7 etapas del flujo** y **3 niveles de prioridad**:
- **MVP esencial** *(Camino principal)*
- **MVP · excepciones** *(También obligatorio)*
- **Después del MVP** *(Propuesta, por validar)*

---

### 01 · Persona solicitante / organizadora

> *Lupita inicia con el agente. Coordina el grupo, pero solo acepta, paga y confirma por su propia casa.*

**Etapas:** `Expresar necesidad` → `Reunir vecinos` → `Comparar y negociar` → `Aceptar condiciones` → `Fondear la compra` → `Recibir por hogar` → `Cerrar y reclamar`

#### MVP esencial (Camino principal)

| ID | Etapa | Título | Historia de usuario | Criterio de aceptación |
| :--- | :--- | :--- | :--- | :--- |
| **S01** | Expresar necesidad | Pedir al agente | Quiero explicar litros, espacio libre, uso y cuándo necesito agua para recibir opciones compatibles. | Confirmo los datos interpretados. |
| **S02** | Reunir vecinos | Formar grupo | Quiero invitar vecinos cercanos y ver sus reservas para reunir una compra que quepa en cada casa. | Cada hogar declara su propia parte. |
| **S03** | Comparar y negociar | Negociar límites | Quiero fijar fecha, litros y máximo total para que el agente busque una oferta que sí me sirva. | No reduce litros ni oculta cargos. |
| **S04** | Aceptar condiciones | Aceptar acuerdo | Quiero revisar proveedor, ruta, total y reparto para aceptar una versión clara del pedido. | Proveedor y compradores aceptan la misma versión. |
| **S05** | Fondear la compra | Autorizar aporte | Quiero autorizar solo mi pago y ver si el grupo completó el fondeo para saber si saldrá la pipa. | Se distingue pago solicitado de confirmado. |
| **S06** | Recibir por hogar | Recibir mi agua | Quiero revisar litros recibidos en mi casa y subir evidencia para registrar la entrega real. | Mi confirmación no confirma otras casas. |
| **S07** | Cerrar y reclamar | Cerrar mi parte | Quiero ver cobrado, retenido y devuelto para saber cómo se liquidó mi aporte. | Historial y expediente descargables. |

#### MVP · excepciones (También obligatorio)

| ID | Etapa | Título | Historia de usuario | Criterio de aceptación |
| :--- | :--- | :--- | :--- | :--- |
| **S08** | Expresar necesidad | Aclarar necesidad | Si el agente interpreta mal mi mensaje, quiero corregirlo antes de buscar para no contratar algo distinto. | No presupone capacidad ni dirección. |
| **S09** | Reunir vecinos | Cambiar grupo | Si un vecino sale o cambia litros, quiero conocer el efecto en ruta y reparto antes de continuar. | No se carga su parte a otros sin permiso. |
| **S10** | Comparar y negociar | Sin oferta válida | Si nadie cumple hoy y máximo total, quiero saberlo sin quedar comprometida con otra oferta. | No inventa precio ni disponibilidad. |
| **S11** | Aceptar condiciones | Ver enmienda | Si cambian precio, ruta o condiciones, quiero comparar versiones y aceptar de nuevo si me afecta. | Lo aceptado no se sobrescribe. |
| **S12** | Fondear la compra | No se fondea | Si vence el plazo sin reunir aportes, quiero cancelar y recuperar lo recibido bajo reglas conocidas. | Cargos no recuperables se informan antes. |
| **S13** | Recibir por hogar | Entrega parcial | Si recibo menos o discrepo, quiero registrar litros y evidencias para resolver solo mi partida. | Lo controvertido no se libera sin regla. |
| **S14** | Cerrar y reclamar | Resolver reclamo | Si hay desacuerdo, quiero un responsable, plazo y seguimiento para obtener una resolución trazable. | Silencio no dispara un reembolso ciego. |

#### Después del MVP (Propuesta, por validar)

| ID | Etapa | Título | Historia de usuario | Nota (Después) |
| :--- | :--- | :--- | :--- | :--- |
| **S15** | Expresar necesidad | Repetir necesidad | Quiero reutilizar una solicitud anterior para ahorrar captura cuando vuelva a necesitar agua. | Revalidar fecha, litros y capacidad. |
| **S16** | Reunir vecinos | Grupo frecuente | Quiero mantener un grupo habitual para organizar compras recurrentes con menos esfuerzo. | Cada compra exige aceptación propia. |
| **S17** | Comparar y negociar | Comparar historial | Quiero comparar costos equivalentes anteriores para evaluar si conviene la oferta actual. | Fecha, zona y cargos comparables. |
| **S18** | Aceptar condiciones | Más opciones | Quiero comparar varias rutas y ventanas para elegir entre costo y rapidez. | Nunca cambiar mi mandato por defecto. |
| **S19** | Fondear la compra | Más medios | Quiero elegir otros medios de pago para participar con menos barreras. | Viabilidad y costos por validar. |
| **S20** | Recibir por hogar | Recordatorios | Quiero avisos de llegada y preparación de la cisterna para facilitar la descarga. | Canal y permisos por validar. |
| **S21** | Cerrar y reclamar | Evaluar servicio | Quiero valorar un pedido completado para aportar referencias útiles a otros hogares. | Solo experiencias verificables. |

---

### 02 · Vecino que coopera

> *Ariana se suma por decisión propia. Conserva el control de sus litros, su aceptación, su aporte y su reclamación.*

**Etapas:** `Conocer el grupo` → `Definir mi parte` → `Revisar reparto` → `Aceptar mi compra` → `Aportar y seguir` → `Recibir mi entrega` → `Conciliar mi aporte`

#### MVP esencial (Camino principal)

| ID | Etapa | Título | Historia de usuario | Criterio de aceptación |
| :--- | :--- | :--- | :--- | :--- |
| **V01** | Conocer el grupo | Revisar invitación | Quiero identificar el grupo, la zona y el propósito para decidir si me conviene cooperar. | No quedo inscrita ni obligada por recibir el enlace. |
| **V02** | Definir mi parte | Reservar litros | Quiero indicar mi necesidad y espacio disponible para recibir solo el agua que puedo almacenar. | Mi reserva tiene litros y ventana claros. |
| **V03** | Revisar reparto | Entender mi costo | Quiero ver mi aporte, cargos fijos y regla de reparto para saber exactamente cuánto pagaré. | Suma de partidas coincide con el total. |
| **V04** | Aceptar mi compra | Dar consentimiento | Quiero revisar y aceptar personalmente la oferta común para controlar mi compromiso. | El organizador no acepta por mí. |
| **V05** | Aportar y seguir | Pagar mi parte | Quiero autorizar mi aporte y consultar su confirmación para participar sin entregar dinero al vecino. | Destino, importe y condiciones visibles. |
| **V06** | Recibir mi entrega | Recibir en mi casa | Quiero conocer la ventana y registrar litros recibidos para confirmar solo mi entrega. | Puedo subir fotos o documentos privados. |
| **V07** | Conciliar mi aporte | Ver liquidación | Quiero ver lo pagado, liberado y devuelto de mi parte para comprobar que se respetó el acuerdo. | Tengo acceso a mi expediente. |

#### MVP · excepciones (También obligatorio)

| ID | Etapa | Título | Historia de usuario | Criterio de aceptación |
| :--- | :--- | :--- | :--- | :--- |
| **V08** | Conocer el grupo | Invitación errónea | Si el grupo no es de mi zona o no puedo recibir, quiero rechazarlo sin generar una deuda. | Dirección y pertenencia protegidas. |
| **V09** | Definir mi parte | Cambiar reserva | Si cambia mi capacidad, quiero ajustar o retirar mi reserva según el estado del pedido. | Efecto en cotización y grupo queda visible. |
| **V10** | Revisar reparto | Costo incompatible | Si el precio supera lo permitido, quiero rechazarlo sin aceptar cargos compartidos adicionales. | Ningún sobrecosto se asigna en silencio. |
| **V11** | Aceptar mi compra | Detectar cambios | Si modifican términos, quiero ver diferencias y aceptar la nueva versión solo si estoy de acuerdo. | Quedan ambas versiones y sus consentimientos. |
| **V12** | Aportar y seguir | Pago incierto | Si mi conexión falla o toco dos veces, quiero recuperar el estado sin volver a pagar. | Consulta e idempotencia evitan duplicados. |
| **V13** | Recibir mi entrega | Discrepar o faltar | Si recibo menos o no puedo confirmar, quiero aclarar con evidencia y seguimiento de mi caso. | Falta de confirmación no prueba incumplimiento. |
| **V14** | Conciliar mi aporte | Solicitar devolución | Si no se fondea o se resuelve un faltante, quiero conocer el monto y estado de mi devolución. | No recibo ni pago devoluciones de otro hogar. |

#### Después del MVP (Propuesta, por validar)

| ID | Etapa | Título | Historia de usuario | Nota (Después) |
| :--- | :--- | :--- | :--- | :--- |
| **V15** | Conocer el grupo | Descubrir grupos | Quiero encontrar compras cercanas compatibles para cooperar aunque no conozca al organizador. | Privacidad y confianza por validar. |
| **V16** | Definir mi parte | Preferencias | Quiero guardar condiciones de acceso y almacenamiento para evitar capturarlas otra vez. | Revalidar espacio libre en cada compra. |
| **V17** | Revisar reparto | Comparar ahorro | Quiero contrastar compra individual y colectiva equivalentes para decidir con evidencia. | Ahorro no garantizado. |
| **V18** | Aceptar mi compra | Acceso asistido | Quiero ayuda accesible para comprender y aceptar sin que otra persona controle mis claves. | Validar apoyo y representación. |
| **V19** | Aportar y seguir | Alternativas de pago | Quiero participar con un medio que conozca para reducir barreras de adopción. | No ampliar la demo sin decisión. |
| **V20** | Recibir mi entrega | Avisos preferidos | Quiero elegir cómo recibir recordatorios para estar disponible al llegar la pipa. | Consentimiento por canal. |
| **V21** | Conciliar mi aporte | Recomprar en grupo | Quiero repetir una compra satisfactoria para coordinarme más fácilmente la próxima vez. | Nuevo precio y aceptación por pedido. |

---

### 03 · Proveedor de agua: dueño y repartidor

> *Pueden ser la misma persona. El dueño o representante acepta lo comercial; el repartidor documenta la entrega y no cambia el precio por su cuenta.*

**Etapas:** `Habilitar oferta` → `Evaluar solicitud` → `Cotizar y negociar` → `Aceptar compromiso` → `Preparar entrega` → `Ejecutar la ruta` → `Liquidar y resolver`

#### MVP esencial (Camino principal)

| ID | Etapa | Título | Historia de usuario | Criterio de aceptación |
| :--- | :--- | :--- | :--- | :--- |
| **P01** | Habilitar oferta | Ofrecer servicio | Como dueño, quiero declarar zona, capacidad, agua y horarios para recibir solicitudes que pueda cumplir. | Identidad y facultades de quien cotiza quedan claras. |
| **P02** | Evaluar solicitud | Revisar ruta | Quiero conocer litros por casa, accesos y paradas para evaluar si la entrega es viable. | Confirmo capacidad y condiciones de descarga. |
| **P03** | Cotizar y negociar | Cotizar completo | Quiero proponer precio total, cargos y ventana para negociar una oferta rentable y clara. | No oculto traslado ni cargos por parada. |
| **P04** | Aceptar compromiso | Aceptar pedido | Como dueño o autorizado, quiero aceptar una versión final para fijar lo que debo entregar y cobrar. | Misma versión que los compradores. |
| **P05** | Preparar entrega | Preparar salida | Quiero comprobar fondeo y ruta confirmados para despachar bajo condiciones aceptadas. | Pago solicitado no equivale a fondeado. |
| **P06** | Ejecutar la ruta | Entregar por casa | Como repartidor, quiero registrar litros, incidencias y evidencia por parada para documentar lo realizado. | Una casa no da por entregada toda la ruta. |
| **P07** | Liquidar y resolver | Consultar cobro | Como dueño, quiero ver importes liberados, retenidos y pendientes para conciliar el servicio. | Liquidación vinculada a partidas y evidencias. |

#### MVP · excepciones (También obligatorio)

| ID | Etapa | Título | Historia de usuario | Criterio de aceptación |
| :--- | :--- | :--- | :--- | :--- |
| **P08** | Habilitar oferta | Sin disponibilidad | Si no tengo capacidad u horario, quiero rechazar la solicitud para no prometer una entrega imposible. | Rechazo visible, sin disponibilidad inventada. |
| **P09** | Evaluar solicitud | Acceso inviable | Si una casa no permite descarga, quiero proponer cambios antes de aceptar la ruta. | Afectados revisan costos y condiciones nuevas. |
| **P10** | Cotizar y negociar | Negociación no viable | Si el máximo no cubre el servicio, quiero rechazar o contraofertar sin asumir que el agente acepta. | Contraoferta fuera de mandato no crea compra. |
| **P11** | Aceptar compromiso | Enmendar condiciones | Si necesito cambiar precio o ventana, quiero una nueva versión aceptada por afectados. | No altero unilateralmente lo firmado. |
| **P12** | Preparar entrega | Fondeo insuficiente | Si el grupo no reúne fondos a tiempo, quiero conocer la cancelación antes de despachar. | No cobro aportes de una orden no habilitada. |
| **P13** | Ejecutar la ruta | Falta o discrepancia | Si hay entrega parcial o el vecino discrepa, quiero adjuntar evidencia y registrar el volumen discutido. | No resuelvo la controversia unilateralmente. |
| **P14** | Liquidar y resolver | Comprador no confirma | Si sostengo que entregué y no responde, quiero activar aclaración para evitar una devolución ciega. | Responsable, plazo y decisión trazables. |

#### Después del MVP (Propuesta, por validar)

| ID | Etapa | Título | Historia de usuario | Nota (Después) |
| :--- | :--- | :--- | :--- | :--- |
| **P15** | Habilitar oferta | Gestionar equipo | Como dueño, quiero asignar repartidores con permisos limitados para operar sin compartir mi cuenta. | Firma comercial y ejecución física diferenciadas. |
| **P16** | Evaluar solicitud | Planificar capacidad | Quiero coordinar varias unidades y rutas para aprovechar capacidad sin sobreventa. | Optimización fuera de demo. |
| **P17** | Cotizar y negociar | Tarifas transparentes | Quiero mantener reglas de cotización por zona, litros y paradas para responder con consistencia. | Cada oferta conserva su versión. |
| **P18** | Aceptar compromiso | Clientes recurrentes | Quiero acordar nuevas compras frecuentes para planificar demanda con anticipación. | No convertirlas en cobros automáticos ocultos. |
| **P19** | Preparar entrega | Mejorar operación | Quiero avisos de próximas rutas para preparar unidad y personal a tiempo. | Canales y disponibilidad por validar. |
| **P20** | Ejecutar la ruta | Captura sin conexión | Quiero conservar evidencia temporalmente si no hay señal para sincronizarla sin duplicados. | Fecha declarada y subida diferenciadas. |
| **P21** | Liquidar y resolver | Analizar resultados | Quiero medir ingresos, costos, disputas y tiempos para evaluar si el servicio conviene. | Datos reales, no proyecciones inventadas. |
