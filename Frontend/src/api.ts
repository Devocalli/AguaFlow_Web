import { useCallback } from 'react'
import { useAppAuth } from './context/authState'
import type {
  FundingSummary,
  LogEntry,
  Member,
  Offer,
  Order,
  OrderStatus,
  PaymentState,
  ProviderOrderItem,
  Settlement,
  UserProfile,
} from './types'

export const API_URL =
  ((import.meta.env.VITE_API_URL as string | undefined) ?? '').trim().replace(/\/$/, '')

export const USE_MOCKS =
  ((import.meta.env.VITE_USE_MOCKS as string | undefined) ?? 'true').toLowerCase() !== 'false' ||
  API_URL.length === 0

const LAST_ORDER_KEY = 'aguaflow_last_order_id_v2'

export function getLastOrderId(): string | null {
  try {
    return localStorage.getItem(LAST_ORDER_KEY)
  } catch {
    return null
  }
}

export function setLastOrderId(orderId: string): void {
  try {
    localStorage.setItem(LAST_ORDER_KEY, orderId)
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  status: number
  detail: string

  constructor(status: number, detail: string) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  token?: string | null
  user?: UserProfile | null
}

// ---------- NORMALIZADORES DEFENSIVOS PARA INTEGRACIÓN CON BACKEND REAL ----------

function asNumber(value: unknown, fallback = 0): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function normalizePaymentState(raw: unknown): PaymentState {
  if (
    raw === 'pending' ||
    raw === 'requested' ||
    raw === 'confirmed' ||
    raw === 'refunded'
  ) {
    return raw
  }
  if (raw === 'paid' || raw === 'fondeado' || raw === 'confirmado') return 'confirmed'
  if (raw === 'solicitado' || raw === 'processing') return 'requested'
  if (raw === 'devuelto') return 'refunded'
  return 'pending'
}

function normalizeOrderStatus(raw: unknown): OrderStatus {
  const valid: OrderStatus[] = [
    'draft',
    'confirmed',
    'negotiating',
    'no_offer',
    'offer_ready',
    'funding',
    'funded',
    'delivering',
    'completed',
    'disputed',
  ]
  if (typeof raw === 'string' && valid.includes(raw as OrderStatus)) {
    return raw as OrderStatus
  }
  return 'confirmed'
}

function normalizeMember(raw: unknown, index: number): Member {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    id: asString(obj.id, `member-${index}`),
    user_id: asString(obj.user_id ?? obj.clerk_user_id ?? obj.id, `user-${index}`),
    name: asString(obj.name ?? obj.display_name, `Hogar ${index + 1}`),
    role: obj.role === 'solicitante' || obj.is_organizer ? 'solicitante' : 'vecino',
    address: asString(obj.address ?? obj.address_label, 'Dirección confirmada'),
    liters: asNumber(obj.liters ?? obj.requested_liters, 0),
    amount_mxn: asNumber(obj.amount_mxn ?? obj.share_mxn ?? obj.amount, 0),
    accepted: Boolean(obj.accepted ?? obj.has_accepted),
    accepted_version:
      obj.accepted_version !== undefined && obj.accepted_version !== null
        ? asNumber(obj.accepted_version)
        : null,
    payment_status: normalizePaymentState(obj.payment_status ?? obj.paid_status),
    idempotency_key: typeof obj.idempotency_key === 'string' ? obj.idempotency_key : null,
    tx_hash: typeof obj.tx_hash === 'string' ? obj.tx_hash : null,
    driver_delivered_liters:
      obj.driver_delivered_liters !== undefined && obj.driver_delivered_liters !== null
        ? asNumber(obj.driver_delivered_liters)
        : obj.delivered_liters !== undefined && obj.delivered_liters !== null
          ? asNumber(obj.delivered_liters)
          : null,
    driver_photo_url:
      typeof obj.driver_photo_url === 'string'
        ? obj.driver_photo_url
        : typeof obj.photo_data_url === 'string'
          ? obj.photo_data_url
          : null,
    driver_notes: typeof obj.driver_notes === 'string' ? obj.driver_notes : null,
    buyer_confirmed:
      typeof obj.buyer_confirmed === 'boolean'
        ? obj.buyer_confirmed
        : typeof obj.delivery_confirmed === 'boolean'
          ? obj.delivery_confirmed
          : null,
    buyer_received_liters:
      obj.buyer_received_liters !== undefined && obj.buyer_received_liters !== null
        ? asNumber(obj.buyer_received_liters)
        : null,
    buyer_issue_note:
      typeof obj.buyer_issue_note === 'string'
        ? obj.buyer_issue_note
        : typeof obj.issue_note === 'string'
          ? obj.issue_note
          : null,
  }
}

function normalizeOffer(raw: unknown): Offer | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const providerObj = (
    obj.provider && typeof obj.provider === 'object' ? obj.provider : {}
  ) as Record<string, unknown>

  return {
    version: asNumber(obj.version, 1),
    provider: {
      id: asString(providerObj.id ?? obj.provider_id, 'prov-1'),
      name: asString(providerObj.name ?? obj.provider_name, 'Proveedor asignado'),
      owner_name: asString(providerObj.owner_name, 'Representante autorizado'),
      wallet_address: asString(
        providerObj.wallet_address ?? obj.wallet_address,
        '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
      ),
    },
    total_mxn: asNumber(obj.total_mxn ?? obj.total ?? obj.price_mxn, 0),
    water_mxn: asNumber(obj.water_mxn, Math.max(asNumber(obj.total_mxn ?? obj.total, 0) - 150, 0)),
    delivery_fee_mxn: asNumber(obj.delivery_fee_mxn, 150),
    liters_total: asNumber(obj.liters_total ?? obj.liters, 0),
    schedule: asString(obj.schedule, 'Hoy · 15:00 – 18:00'),
    provider_accepted: Boolean(obj.provider_accepted),
    created_at: asString(obj.created_at, new Date().toISOString()),
  }
}

function normalizeLogEntry(raw: unknown, index: number): LogEntry {
  if (typeof raw === 'string') {
    return {
      id: `log-${index}`,
      message: raw,
      timestamp: '',
    }
  }
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    id: asString(obj.id, `log-${index}`),
    round: obj.round !== undefined ? asNumber(obj.round) : undefined,
    provider_name: typeof obj.provider_name === 'string' ? obj.provider_name : undefined,
    message: asString(obj.message ?? obj.text, 'Actualización de negociación'),
    price_mxn: obj.price_mxn !== undefined ? asNumber(obj.price_mxn) : undefined,
    status:
      obj.status === 'counteroffer' ||
      obj.status === 'accepted' ||
      obj.status === 'rejected' ||
      obj.status === 'info'
        ? obj.status
        : undefined,
    timestamp: asString(obj.timestamp ?? obj.created_at, ''),
  }
}

export function normalizeOrder(raw: unknown): Order | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (!obj.id && !obj.order_id) return null

  const membersRaw = Array.isArray(obj.members) ? obj.members : []
  const members = membersRaw.map((m, idx) => normalizeMember(m, idx))
  const offer = normalizeOffer(obj.offer)
  const logRaw = Array.isArray(obj.negotiation_log) ? obj.negotiation_log : []
  const fundingObj = (
    obj.funding && typeof obj.funding === 'object' ? obj.funding : {}
  ) as Record<string, unknown>

  const confirmedCalc = members
    .filter((m) => m.payment_status === 'confirmed')
    .reduce((sum, m) => sum + m.amount_mxn, 0)
  const requestedCalc = members
    .filter((m) => m.payment_status === 'requested')
    .reduce((sum, m) => sum + m.amount_mxn, 0)

  const funding: FundingSummary = {
    confirmed: asNumber(fundingObj.confirmed, confirmedCalc),
    requested: asNumber(fundingObj.requested, requestedCalc),
    total: asNumber(fundingObj.total, offer?.total_mxn ?? 0),
  }

  return {
    id: asString(obj.id ?? obj.order_id),
    invite_code: asString(obj.invite_code ?? obj.code, 'AGUAFLOW'),
    organizer_id: asString(obj.organizer_id, members[0]?.user_id ?? 'organizer'),
    organizer_name: asString(obj.organizer_name, members[0]?.name ?? 'Organizadora'),
    raw_text: asString(obj.raw_text ?? obj.text, ''),
    liters: asNumber(
      obj.liters,
      members.reduce((sum, m) => sum + m.liters, 0),
    ),
    zone: asString(obj.zone, 'Col. Del Valle'),
    schedule: asString(obj.schedule, 'Hoy · 15:00 – 18:00'),
    max_budget: asNumber(obj.max_budget, 1000),
    status: normalizeOrderStatus(obj.status),
    members,
    offer,
    negotiation_log: logRaw.map((entry, idx) => normalizeLogEntry(entry, idx)),
    funding,
    created_at: asString(obj.created_at, new Date().toISOString()),
  }
}

export function isOrderLike(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false
  const obj = raw as Record<string, unknown>
  return Boolean((obj.id || obj.order_id) && Array.isArray(obj.members))
}

// ---------- MOCK STORE PERSISTENTE EN LOCALSTORAGE ----------

const MOCK_DB_KEY = 'aguaflow_mock_orders_v2'

function nowStamp(): string {
  return new Date().toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function recalculateOrder(order: Order): Order {
  const totalLiters = order.members.reduce((sum, m) => sum + m.liters, 0)
  const offerTotal = order.offer?.total_mxn ?? 0

  let running = 0
  const members: Member[] = order.members.map((m, idx) => {
    let amount = 0
    if (offerTotal > 0 && totalLiters > 0) {
      amount =
        idx === order.members.length - 1
          ? offerTotal - running
          : Math.round((m.liters / totalLiters) * offerTotal)
      running += amount
    }
    return {
      ...m,
      amount_mxn: amount,
    }
  })

  const confirmed = members
    .filter((m) => m.payment_status === 'confirmed')
    .reduce((sum, m) => sum + m.amount_mxn, 0)
  const requested = members
    .filter((m) => m.payment_status === 'requested')
    .reduce((sum, m) => sum + m.amount_mxn, 0)

  let status = order.status
  if (offerTotal > 0 && confirmed >= offerTotal && status === 'funding') {
    status = 'funded'
  } else if (
    offerTotal > 0 &&
    order.offer?.provider_accepted &&
    members.length > 0 &&
    members.every((m) => m.accepted && m.accepted_version === order.offer?.version) &&
    status === 'offer_ready'
  ) {
    status = 'funding'
  }

  return {
    ...order,
    liters: totalLiters > 0 ? totalLiters : order.liters,
    members,
    status,
    funding: {
      confirmed,
      requested,
      total: offerTotal,
    },
  }
}

function createSeedOrders(): Record<string, Order> {
  const seed: Order = recalculateOrder({
    id: 'ord-demo-1',
    invite_code: 'SAUCES5000',
    organizer_id: 'user-lupita',
    organizer_name: 'Lupita Morales',
    raw_text:
      'Necesitamos 5,000 litros para hoy en dos casas contiguas en Col. Del Valle, máximo $1,000 entre ambas.',
    liters: 2500,
    zone: 'Col. Del Valle, Calle Sauces',
    schedule: 'Hoy · 15:00 – 18:00',
    max_budget: 1000,
    status: 'confirmed',
    members: [
      {
        id: 'mem-lupita',
        user_id: 'user-lupita',
        name: 'Lupita Morales',
        role: 'solicitante',
        address: 'Calle Sauces #42, Col. Del Valle',
        liters: 2500,
        amount_mxn: 0,
        accepted: false,
        accepted_version: null,
        payment_status: 'pending',
        idempotency_key: null,
        tx_hash: null,
        driver_delivered_liters: null,
        driver_photo_url: null,
        driver_notes: null,
        buyer_confirmed: null,
        buyer_received_liters: null,
        buyer_issue_note: null,
      },
    ],
    offer: null,
    negotiation_log: [],
    funding: { confirmed: 0, requested: 0, total: 0 },
    created_at: new Date().toISOString(),
  })

  return { [seed.id]: seed }
}

function readMockDb(): Record<string, Order> {
  try {
    const raw = localStorage.getItem(MOCK_DB_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, Order>
      if (Object.keys(parsed).length > 0) return parsed
    }
  } catch {
    // fallback to seed
  }
  const seeded = createSeedOrders()
  writeMockDb(seeded)
  return seeded
}

function writeMockDb(db: Record<string, Order>): void {
  try {
    localStorage.setItem(MOCK_DB_KEY, JSON.stringify(db))
  } catch {
    // ignore quota error
  }
}

export function resetMockDb(): void {
  writeMockDb(createSeedOrders())
  setLastOrderId('ord-demo-1')
}

function parsePromptToFields(text: string): {
  liters: number
  zone: string
  schedule: string
  max_budget: number
} {
  const litersMatch = text.match(/(\d[\d,.]*)\s*(?:l|litros?)/i)
  const budgetMatch = text.match(
    /\$\s*(\d[\d,.]*)|(?:m[aá]ximo|presupuesto|tope)\s*(?:de\s*)?\$?\s*(\d[\d,.]*)/i,
  )
  const zoneMatch = text.match(/col(?:onia)?\.?\s+([a-záéíóúñ\s]{3,30})/i)

  const liters = litersMatch ? Number(litersMatch[1].replace(/[,.]/g, '')) : 5000
  const rawBudget = budgetMatch?.[1] ?? budgetMatch?.[2]
  const max_budget = rawBudget ? Number(rawBudget.replace(/[,.]/g, '')) : 1000
  const zone = zoneMatch ? `Col. ${zoneMatch[1].trim()}` : 'Col. Del Valle'
  const lower = text.toLowerCase()
  const schedule = lower.includes('mañana')
    ? 'Mañana · 09:00 – 12:00'
    : 'Hoy · 15:00 – 18:00'

  return {
    liters: Number.isFinite(liters) && liters > 0 ? liters : 5000,
    zone,
    schedule,
    max_budget: Number.isFinite(max_budget) && max_budget > 0 ? max_budget : 1000,
  }
}

function findCurrentMember(order: Order, user: UserProfile | null): Member | undefined {
  if (!user) return order.members[0]
  return (
    order.members.find((m) => m.user_id === user.id) ??
    order.members.find((m) => m.role === user.role)
  )
}

async function mockApi<T>(path: string, opts: ApiRequestOptions): Promise<T> {
  const method = opts.method ?? 'GET'
  const body = (opts.body ?? {}) as Record<string, unknown>
  const user = opts.user ?? null
  const db = readMockDb()

  // GET /api/orders -> lista de pedidos para navegación inteligente
  if (method === 'GET' && path === '/api/orders') {
    const list = Object.values(db).sort((a, b) => b.created_at.localeCompare(a.created_at))
    return list as T
  }

  // POST /api/orders -> crear pedido desde chat del agente (S01)
  if (method === 'POST' && path === '/api/orders') {
    const text = String(body.text ?? '')
    const parsed = parsePromptToFields(text)
    const id = `ord-${Date.now().toString(36)}`
    const code = `AGUA${Math.floor(1000 + Math.random() * 9000)}`
    const organizerId = user?.id ?? 'user-lupita'
    const organizerName = user?.name ?? 'Lupita Morales'
    const initialMemberLiters = parsed.liters >= 4000 ? Math.round(parsed.liters / 2) : parsed.liters

    const created: Order = recalculateOrder({
      id,
      invite_code: code,
      organizer_id: organizerId,
      organizer_name: organizerName,
      raw_text: text,
      liters: parsed.liters,
      zone: parsed.zone,
      schedule: parsed.schedule,
      max_budget: parsed.max_budget,
      status: 'draft',
      members: [
        {
          id: `mem-${Date.now().toString(36)}`,
          user_id: organizerId,
          name: organizerName,
          role: 'solicitante',
          address: `Calle Sauces #42, ${parsed.zone}`,
          liters: initialMemberLiters,
          amount_mxn: 0,
          accepted: false,
          accepted_version: null,
          payment_status: 'pending',
          idempotency_key: null,
          tx_hash: null,
          driver_delivered_liters: null,
          driver_photo_url: null,
          driver_notes: null,
          buyer_confirmed: null,
          buyer_received_liters: null,
          buyer_issue_note: null,
        },
      ],
      offer: null,
      negotiation_log: [],
      funding: { confirmed: 0, requested: 0, total: 0 },
      created_at: new Date().toISOString(),
    })

    db[id] = created
    writeMockDb(db)
    setLastOrderId(id)
    return created as T
  }

  // GET /api/orders/invite/:code o /api/orders/join/:code
  const invitePreviewMatch = path.match(/^\/api\/orders\/(?:invite|join)\/([^/]+)$/)
  if (method === 'GET' && invitePreviewMatch) {
    const code = decodeURIComponent(invitePreviewMatch[1]).toUpperCase()
    const order = Object.values(db).find((o) => o.invite_code.toUpperCase() === code)
    if (!order) throw new ApiError(404, 'Invitación no encontrada o expirada.')
    return order as T
  }

  // POST /api/orders/join (V02: vecina se une indicando sus litros)
  if (method === 'POST' && path === '/api/orders/join') {
    const code = String(body.invite_code ?? body.code ?? '').toUpperCase()
    const liters = Math.max(500, Number(body.liters ?? 2500))
    const address = String(body.address ?? 'Casa contigua #44, Col. Del Valle')
    const order = Object.values(db).find((o) => o.invite_code.toUpperCase() === code)
    if (!order) throw new ApiError(404, 'No existe un grupo con ese código de invitación.')

    const joinUserId = user?.id ?? 'user-ariana'
    const joinName = user?.name ?? 'Ariana Gómez'

    const existing = order.members.find((m) => m.user_id === joinUserId)
    let nextMembers: Member[]
    if (existing) {
      nextMembers = order.members.map((m) =>
        m.user_id === joinUserId ? { ...m, liters, address, accepted: false } : m,
      )
    } else {
      nextMembers = [
        ...order.members,
        {
          id: `mem-${Date.now().toString(36)}`,
          user_id: joinUserId,
          name: joinName,
          role: 'vecino',
          address,
          liters,
          amount_mxn: 0,
          accepted: false,
          accepted_version: null,
          payment_status: 'pending',
          idempotency_key: null,
          tx_hash: null,
          driver_delivered_liters: null,
          driver_photo_url: null,
          driver_notes: null,
          buyer_confirmed: null,
          buyer_received_liters: null,
          buyer_issue_note: null,
        },
      ]
    }

    const nextOffer = order.offer
      ? {
          ...order.offer,
          version: order.offer.version + 1,
          liters_total: nextMembers.reduce((s, m) => s + m.liters, 0),
          provider_accepted: false,
        }
      : null

    const updated = recalculateOrder({
      ...order,
      members: nextMembers.map((m) => ({
        ...m,
        accepted: false,
        accepted_version: null,
      })),
      offer: nextOffer,
    })

    db[order.id] = updated
    writeMockDb(db)
    setLastOrderId(order.id)
    return updated as T
  }

  // GET /api/provider/orders
  if (method === 'GET' && path === '/api/provider/orders') {
    const list: ProviderOrderItem[] = Object.values(db)
      .filter((o) => o.offer !== null)
      .map((o) => ({
        id: o.id,
        zone: o.zone,
        organizer_name: o.organizer_name,
        liters: o.liters,
        schedule: o.schedule,
        total_mxn: o.offer!.total_mxn,
        version: o.offer!.version,
        status: o.status,
        provider_accepted: o.offer!.provider_accepted,
        funding: o.funding,
        members_count: o.members.length,
      }))
    return list as T
  }

  // POST /api/provider/orders/:id/accept
  const provAcceptMatch = path.match(/^\/api\/provider\/orders\/([^/]+)\/accept$/)
  if (method === 'POST' && provAcceptMatch) {
    const id = provAcceptMatch[1]
    const order = db[id]
    if (!order || !order.offer) throw new ApiError(404, 'Pedido u oferta no encontrada.')
    const version = Number(body.version)
    if (version !== order.offer.version) {
      throw new ApiError(409, 'La oferta cambió de versión.')
    }
    const updated = recalculateOrder({
      ...order,
      offer: { ...order.offer, provider_accepted: true },
    })
    db[id] = updated
    writeMockDb(db)
    return updated as T
  }

  // POST /api/provider/orders/:id/deliver
  const provDeliverMatch = path.match(/^\/api\/provider\/orders\/([^/]+)\/deliver$/)
  if (method === 'POST' && provDeliverMatch) {
    const id = provDeliverMatch[1]
    const order = db[id]
    if (!order) throw new ApiError(404, 'Pedido no encontrado.')
    const memberId = String(body.member_id ?? '')
    const liters = Number(body.liters ?? 0)
    const photoUrl = body.photo_data_url ? String(body.photo_data_url) : null
    const notes = body.notes ? String(body.notes) : 'Entrega registrada por repartidor.'

    const updated = recalculateOrder({
      ...order,
      status: 'delivering',
      members: order.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              driver_delivered_liters: liters,
              driver_photo_url: photoUrl ?? m.driver_photo_url,
              driver_notes: notes,
            }
          : m,
      ),
    })
    db[id] = updated
    writeMockDb(db)
    return updated as T
  }

  // GET /api/orders/:id
  const getOrderMatch = path.match(/^\/api\/orders\/([^/]+)$/)
  if (method === 'GET' && getOrderMatch) {
    const id = getOrderMatch[1]
    const order = db[id]
    if (!order) throw new ApiError(404, 'Pedido no encontrado.')
    return order as T
  }

  // PATCH /api/orders/:id (confirmar o editar ficha interpretada S01/S08)
  if (method === 'PATCH' && getOrderMatch) {
    const id = getOrderMatch[1]
    const order = db[id]
    if (!order) throw new ApiError(404, 'Pedido no encontrado.')

    const nextLiters = body.liters !== undefined ? Number(body.liters) : order.liters
    const nextMyLiters = body.my_liters !== undefined ? Number(body.my_liters) : null
    const nextZone = body.zone !== undefined ? String(body.zone) : order.zone
    const nextSchedule = body.schedule !== undefined ? String(body.schedule) : order.schedule
    const nextMaxBudget =
      body.max_budget !== undefined ? Number(body.max_budget) : order.max_budget

    const members =
      order.members.length === 1
        ? order.members.map((m) => ({
            ...m,
            liters:
              nextMyLiters && nextMyLiters > 0
                ? nextMyLiters
                : nextLiters >= 4000
                  ? Math.round(nextLiters / 2)
                  : nextLiters,
            address: `Calle Sauces #42, ${nextZone}`,
          }))
        : order.members

    const updated = recalculateOrder({
      ...order,
      liters: nextLiters,
      zone: nextZone,
      schedule: nextSchedule,
      max_budget: nextMaxBudget,
      status: 'confirmed',
      members,
    })
    db[id] = updated
    writeMockDb(db)
    setLastOrderId(id)
    return updated as T
  }

  // POST /api/orders/:id/negotiate (S03 / S10)
  const negMatch = path.match(/^\/api\/orders\/([^/]+)\/negotiate$/)
  if (method === 'POST' && negMatch) {
    const id = negMatch[1]
    const order = db[id]
    if (!order) throw new ApiError(404, 'Pedido no encontrado.')

    const totalLiters = order.members.reduce((sum, m) => sum + m.liters, 0) || order.liters
    const minViable = Math.round((totalLiters / 1000) * 190) // 5,000L => $950 ($475 c/u)

    if (order.max_budget < minViable) {
      const log: LogEntry[] = [
        {
          id: `log-1-${Date.now()}`,
          round: 1,
          provider_name: 'Pipas Don Beto',
          price_mxn: minViable + 150,
          status: 'counteroffer',
          message: `Ronda 1: Don Beto ofrece $${(minViable + 150).toLocaleString('es-MX')} MXN por ${totalLiters.toLocaleString('es-MX')} L (fuera de tu tope de $${order.max_budget.toLocaleString('es-MX')}).`,
          timestamp: nowStamp(),
        },
        {
          id: `log-2-${Date.now()}`,
          round: 2,
          provider_name: 'Pipas del Valle',
          price_mxn: minViable,
          status: 'rejected',
          message: `Ronda 2: Pipas del Valle baja a $${minViable.toLocaleString('es-MX')} MXN, pero sigue arriba de tu máximo ($${order.max_budget.toLocaleString('es-MX')}). Se cerró sin compromiso.`,
          timestamp: nowStamp(),
        },
      ]

      const updated: Order = {
        ...order,
        status: 'no_offer',
        offer: null,
        negotiation_log: log,
        funding: { confirmed: 0, requested: 0, total: 0 },
      }
      db[id] = updated
      writeMockDb(db)
      return updated as T
    }

    const agreedTotal = Math.min(order.max_budget, minViable)
    const nextVersion = (order.offer?.version ?? 0) + 1
    const log: LogEntry[] = [
      {
        id: `log-1-${Date.now()}`,
        round: 1,
        provider_name: 'Pipas Don Beto',
        price_mxn: agreedTotal + 150,
        status: 'counteroffer',
        message: `Ronda 1: Don Beto ofrece $${(agreedTotal + 150).toLocaleString('es-MX')} MXN por ${totalLiters.toLocaleString('es-MX')} L. El agente contraoferta respetando tu tope de $${order.max_budget.toLocaleString('es-MX')}.`,
        timestamp: nowStamp(),
      },
      {
        id: `log-2-${Date.now()}`,
        round: 2,
        provider_name: 'Pipas del Valle',
        price_mxn: agreedTotal,
        status: 'accepted',
        message: `Ronda 2: Pipas del Valle acepta entregar ${totalLiters.toLocaleString('es-MX')} L (${order.schedule}) por $${agreedTotal.toLocaleString('es-MX')} MXN totales (incluye traslado y paradas).`,
        timestamp: nowStamp(),
      },
    ]

    const updated = recalculateOrder({
      ...order,
      status: 'offer_ready',
      negotiation_log: log,
      offer: {
        version: nextVersion,
        provider: {
          id: 'prov-pipas-del-valle',
          name: 'Pipas del Valle',
          owner_name: 'Don Carlos Méndez',
          wallet_address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
        },
        total_mxn: agreedTotal,
        water_mxn: Math.max(agreedTotal - 150, 100),
        delivery_fee_mxn: 150,
        liters_total: totalLiters,
        schedule: order.schedule,
        provider_accepted: false,
        created_at: new Date().toISOString(),
      },
      members: order.members.map((m) => ({
        ...m,
        accepted: false,
        accepted_version: null,
        payment_status: 'pending',
        idempotency_key: null,
        tx_hash: null,
      })),
    })

    db[id] = updated
    writeMockDb(db)
    return updated as T
  }

  // POST /api/orders/:id/accept (S04 / V04 + manejo 409)
  const acceptMatch = path.match(/^\/api\/orders\/([^/]+)\/accept$/)
  if (method === 'POST' && acceptMatch) {
    const id = acceptMatch[1]
    const order = db[id]
    if (!order || !order.offer) throw new ApiError(404, 'Oferta no encontrada.')
    const version = Number(body.version)
    if (version !== order.offer.version) {
      throw new ApiError(409, 'La oferta cambió. Recarga para revisar la versión vigente.')
    }
    const member = findCurrentMember(order, user)
    if (!member) throw new ApiError(403, 'No perteneces a este grupo.')

    const updated = recalculateOrder({
      ...order,
      members: order.members.map((m) =>
        m.id === member.id
          ? { ...m, accepted: true, accepted_version: order.offer!.version }
          : m,
      ),
    })
    db[id] = updated
    writeMockDb(db)
    return updated as T
  }

  // POST /api/orders/:id/pay (S05 / V05 / V12 idempotente)
  const payMatch = path.match(/^\/api\/orders\/([^/]+)\/pay$/)
  if (method === 'POST' && payMatch) {
    const id = payMatch[1]
    const order = db[id]
    if (!order || !order.offer) throw new ApiError(404, 'Pedido no encontrado.')
    const member = findCurrentMember(order, user)
    if (!member) throw new ApiError(403, 'No perteneces a este grupo.')

    const idempotencyKey = String(body.idempotency_key ?? '')
    const txHash =
      (body.tx_hash ? String(body.tx_hash) : null) ??
      `0xsim_${idempotencyKey.replace(/-/g, '').slice(0, 16)}`

    if (member.payment_status === 'confirmed') {
      return order as T
    }

    await new Promise((r) => setTimeout(r, 550))

    const updated = recalculateOrder({
      ...order,
      members: order.members.map((m) =>
        m.id === member.id
          ? {
              ...m,
              payment_status: 'confirmed',
              idempotency_key: idempotencyKey || m.idempotency_key,
              tx_hash: txHash,
            }
          : m,
      ),
    })
    db[id] = updated
    writeMockDb(db)
    return updated as T
  }

  // POST /api/orders/:id/confirm (S06 / V06 / S13 / S14)
  const confirmMatch = path.match(/^\/api\/orders\/([^/]+)\/confirm$/)
  if (method === 'POST' && confirmMatch) {
    const id = confirmMatch[1]
    const order = db[id]
    if (!order) throw new ApiError(404, 'Pedido no encontrado.')
    const member = findCurrentMember(order, user)
    if (!member) throw new ApiError(403, 'No perteneces a este grupo.')

    const ok = Boolean(body.ok)
    const litersReceived = Number(body.liters_received ?? member.liters)
    const note = body.note ? String(body.note) : null

    const nextMembers = order.members.map((m) =>
      m.id === member.id
        ? {
            ...m,
            buyer_confirmed: ok,
            buyer_received_liters: litersReceived,
            buyer_issue_note: ok ? null : note || 'Faltante o discrepancia reportada.',
          }
        : m,
    )

    const anyIssue = nextMembers.some((m) => m.buyer_confirmed === false)
    const allDone = nextMembers.every((m) => m.buyer_confirmed === true)

    const updated = recalculateOrder({
      ...order,
      status: anyIssue ? 'disputed' : allDone ? 'completed' : 'delivering',
      members: nextMembers,
    })
    db[id] = updated
    writeMockDb(db)
    return updated as T
  }

  // GET /api/orders/:id/settlement (S07 / V07)
  const settleMatch = path.match(/^\/api\/orders\/([^/]+)\/settlement$/)
  if (method === 'GET' && settleMatch) {
    const id = settleMatch[1]
    const order = db[id]
    if (!order) throw new ApiError(404, 'Pedido no encontrado.')
    const member = findCurrentMember(order, user) ?? order.members[0]
    if (!member) throw new ApiError(404, 'Hogar no encontrado.')

    const paid = member.payment_status === 'confirmed' ? member.amount_mxn : 0
    let released = 0
    let held = 0
    let refunded = 0
    let statusLabel = 'Pendiente de aporte'

    if (member.payment_status === 'refunded') {
      refunded = member.amount_mxn
      statusLabel = 'Devuelto'
    } else if (paid > 0) {
      if (member.buyer_confirmed === true) {
        released = paid
        statusLabel = 'Liquidado y liberado al proveedor'
      } else if (member.buyer_confirmed === false) {
        const missingRatio = Math.max(
          0,
          Math.min(1, (member.liters - (member.buyer_received_liters ?? 0)) / member.liters),
        )
        held = missingRatio > 0 ? Math.round(paid * missingRatio) : Math.round(paid * 0.5)
        released = paid - held
        statusLabel = 'Retenido parcialmente por reclamo abierto'
      } else {
        held = paid
        statusLabel = 'En resguardo (esperando entrega y confirmación)'
      }
    }

    const settlement: Settlement = {
      order_id: order.id,
      member_id: member.id,
      member_name: member.name,
      paid,
      released,
      held,
      refunded,
      status_label: statusLabel,
    }
    return settlement as T
  }

  throw new ApiError(404, `Ruta mock no implementada: ${method} ${path}`)
}

/**
 * Cliente HTTP unificado.
 * - VITE_USE_MOCKS=true -> usa mocks locales persistentes.
 * - VITE_USE_MOCKS=false -> conecta a VITE_API_URL con Authorization: Bearer <Clerk token>.
 */
export async function api<T>(path: string, opts: ApiRequestOptions = {}): Promise<T> {
  if (USE_MOCKS) {
    return mockApi<T>(path, opts)
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (opts.token) {
    headers.Authorization = `Bearer ${opts.token}`
  }
  if (opts.user?.role) {
    headers['X-User-Role'] = opts.user.role
  }
  if (opts.user?.name) {
    headers['X-User-Name'] = opts.user.name
  }

  const response = await fetch(`${API_URL}${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })

  if (!response.ok) {
    let detail = `Error ${response.status}`
    try {
      const errJson = (await response.json()) as { detail?: string; message?: string; error?: string }
      detail = errJson.detail ?? errJson.message ?? errJson.error ?? detail
    } catch {
      // ignore json parse errors
    }
    throw new ApiError(response.status, detail)
  }

  const data = (await response.json()) as unknown

  // Si la respuesta parece un Order, normalizar defensivamente para tolerar diferencias menores del backend
  if (isOrderLike(data)) {
    const normalized = normalizeOrder(data)
    if (normalized) {
      setLastOrderId(normalized.id)
      return normalized as T
    }
  }

  return data as T
}

/**
 * Hook que inyecta automáticamente useAuth().getToken() de Clerk
 * en cada llamada a api(path, opts).
 */
export function useApi() {
  const { getToken, user } = useAppAuth()

  const request = useCallback(
    async <T,>(path: string, opts: Omit<ApiRequestOptions, 'token' | 'user'> = {}) => {
      const token = await getToken()
      return api<T>(path, { ...opts, token, user })
    },
    [getToken, user],
  )

  return { request }
}
