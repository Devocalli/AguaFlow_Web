export type UserRole = 'solicitante' | 'vecino' | 'proveedor'

export type OrderStatus =
  | 'draft'
  | 'confirmed'
  | 'negotiating'
  | 'no_offer'
  | 'offer_ready'
  | 'funding'
  | 'funded'
  | 'delivering'
  | 'completed'
  | 'disputed'
  | 'cancelled'

export type PaymentState = 'pending' | 'requested' | 'confirmed' | 'refunded'

export interface UserProfile {
  id: string
  name: string
  email: string
  role: UserRole
}

export interface LogEntry {
  id: string
  round?: number
  provider_name?: string
  message: string
  price_mxn?: number
  status?: 'counteroffer' | 'accepted' | 'rejected' | 'info'
  timestamp: string
}

export interface Member {
  id: string
  user_id: string
  name: string
  role: 'solicitante' | 'vecino'
  address: string
  liters: number
  amount_mxn: number
  accepted: boolean
  accepted_version: number | null
  payment_status: PaymentState
  idempotency_key: string | null
  tx_hash: string | null
  driver_delivered_liters: number | null
  driver_photo_url: string | null
  driver_notes: string | null
  buyer_confirmed: boolean | null
  buyer_received_liters: number | null
  buyer_issue_note: string | null
}

export interface Offer {
  version: number
  provider: {
    id: string
    name: string
    owner_name: string
    wallet_address: string
  }
  total_mxn: number
  water_mxn: number
  delivery_fee_mxn: number
  liters_total: number
  schedule: string
  provider_accepted: boolean
  created_at: string
}

export interface FundingSummary {
  confirmed: number
  requested: number
  total: number
}

export interface Order {
  id: string
  invite_code: string
  organizer_id: string
  organizer_name: string
  raw_text: string
  liters: number
  zone: string
  schedule: string
  max_budget: number
  status: OrderStatus
  members: Member[]
  offer: Offer | null
  negotiation_log: LogEntry[]
  funding: FundingSummary
  created_at: string
}

export interface Settlement {
  order_id: string
  member_id: string
  member_name: string
  paid: number
  released: number
  held: number
  refunded: number
  status_label: string
}

export interface ProviderOrderItem {
  id: string
  zone: string
  organizer_name: string
  liters: number
  schedule: string
  total_mxn: number
  version: number
  status: OrderStatus
  provider_accepted: boolean
  funding: FundingSummary
  members_count: number
}
