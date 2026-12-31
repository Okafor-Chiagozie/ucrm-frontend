export interface User {
  id: string
  name: string
  username: string
  email: string | null
  /** Optional, so orders can reach the rep they are assigned to. */
  whatsapp_code?: string | null
  whatsapp?: string | null
  must_change_password: boolean
  is_active: boolean
  available_from: string | null
  available_to: string | null
  /** Auto-assignment cap per day. Null means no cap. */
  daily_order_limit?: number | null
  /**
   * Per-closer auto-assignment switch, sitting under the single global one.
   * Off takes this person out of the rota without stopping it for anyone else;
   * they can still be handed orders by hand.
   */
  auto_assign_enabled?: boolean
  role: string | null
  /** Businesses this user is staff on. Drives order auto-assignment. */
  business_ids?: string[]
  permissions: string[]
  features?: { coupons: boolean; delivery_fees: boolean }
  /**
   * The clock the business runs on, e.g. "Africa/Lagos". Reported by the API so
   * dates read the same wherever the viewer is, and so the zone is defined in
   * one place rather than copied into this codebase.
   */
  business_timezone?: string
  created_by: string | null
  created_at: string
  updated_at?: string
}

export interface Role {
  id: number
  name: string
  permissions_count: number
  permissions?: string[]
  all_permissions?: string[]
  created_at: string
}

export interface Setting {
  [key: string]: string
}

export interface PaginationMeta {
  current_page: number
  last_page: number
  per_page: number
  total: number
}

export interface PaginatedResponse<T> {
  data: {
    current_page: number
    data: T[]
    last_page: number
    per_page: number
    total: number
  }
  meta: PaginationMeta
}

export interface LoginResponse {
  message: string
  data: {
    user: User
    token: string
  }
}

export interface Business {
  id: string
  name: string
  description: string | null
  logo: string | null
  is_active: boolean
  categories_count: number
  products_count: number
  staff_count: number
  created_by: string | null
  created_at: string
  updated_at?: string
}

export interface Category {
  id: string
  name: string
  description: string | null
  business_id: string
  business_name: string | null
  products_count: number
  is_active: boolean
  created_at: string
}

export interface ProductVariation {
  id: string
  name: string
  description: string | null
  price: string
  quantity: number
  is_active: boolean
  sort_order: number
}

export type CustomFieldType = 'text' | 'textarea' | 'number' | 'select' | 'radio' | 'date' | 'month' | 'checkbox'

export interface CustomFormField {
  key: string
  label: string
  type: CustomFieldType
  required: boolean
  options?: string[]
}

export interface FormSettings {
  heading: string
  subheading: string
  button_text: string
  button_color: string
  success_message: string
  thank_you_url: string
  show_whatsapp: boolean
  show_email: boolean
  show_coupon: boolean
  custom_fields: CustomFormField[]
  /** Section layout for this form alone; other forms on the product are unaffected. */
  section_order?: string[]
  /** Subject for the order email from this form; blank uses the default. */
  email_subject?: string
}

/** The movable sections of the public order form, in their default order. */
export const FORM_SECTIONS = [
  'name', 'phone', 'whatsapp', 'address', 'state', 'email',
  'custom_fields', 'package', 'bumps', 'coupon',
] as const

export const FORM_SECTION_LABELS: Record<string, string> = {
  name: 'Full Name',
  phone: 'Phone Number',
  whatsapp: 'WhatsApp Number',
  address: 'Delivery Address',
  state: 'State',
  email: 'Email',
  custom_fields: 'Custom Questions',
  package: 'Package Selection',
  bumps: 'Bump Offers',
  coupon: 'Coupon Code',
}

/** One of a product's order forms. A product can serve several, each with its own fields and link. */
export interface ProductForm {
  id: string
  product_id?: string
  name: string
  created_by: string | null
  creator_name: string | null
  is_active: boolean
  sort_order: number
  orders_count?: number
  settings: FormSettings
  created_at?: string
  updated_at?: string
}

/** A row on the Form Performance report — what one order form brought in. */
export interface FormPerformance {
  id: string
  name: string
  is_active: boolean
  product_id: string
  product_name: string | null
  business_name: string | null
  created_by: string | null
  creator_name: string
  total_orders: number
  delivered: number
  cancelled: number
  pending: number
  abandoned: number
  revenue: number
  conversion_rate: number
  created_at: string
}

export interface FormPerformanceByCreator {
  created_by: string | null
  creator_name: string
  forms_count: number
  total_orders: number
  delivered: number
  abandoned: number
  revenue: number
  conversion_rate: number
}

export interface FormPerformanceTotals {
  forms: number
  total_orders: number
  delivered: number
  abandoned: number
  revenue: number
  conversion_rate: number
}

export interface Product {
  id: string
  name: string
  description: string | null
  image: string | null
  business_id: string
  business_name: string | null
  category_id: string | null
  category_name: string | null
  is_active: boolean
  stock: number
  low_stock_threshold: number
  low_stock: boolean
  forms: ProductForm[]
  variations: ProductVariation[]
  created_at: string
  updated_at?: string
}

export interface OrderItem {
  id: string
  product_name: string
  variation_name: string
  price: string
  quantity: number
  total: string
  is_bump: boolean
}

export interface Order {
  id: string
  order_number: string
  business_id: string
  business_name: string | null
  form_name: string | null
  /** Where a hand-keyed order came from. Null means the public order form. */
  source?: string | null
  /** Who in Sales Follow Up picked it up after it was forwarded. */
  followup_agent?: { id: string; name: string } | null
  /** True once the order has been forwarded to the follow-up team. */
  is_forwarded?: boolean
  customer_name: string
  customer_phone: string
  customer_whatsapp: string | null
  customer_address: string
  customer_state: string
  customer_email: string | null
  ip_address: string | null
  source_url: string | null
  subtotal: string
  delivery_fee: string
  discount: string
  total: string
  coupon_code: string | null
  status: string
  scheduled_at: string | null
  /** When the goods went out with a rider. Cleared if the trip is reversed. */
  posted_at?: string | null
  delivered_at: string | null
  notes: string | null
  custom_fields: { label: string; value: string }[]
  assigned_agent: { id: string; name: string } | null
  /** The rider a posted order went out with. */
  delivery_agent?: { id: string; name: string } | null
  /**
   * Order numbers that look like this same order placed again: same customer,
   * same business, inside a day. Raised only — nothing is marked Duplicate
   * without a supervisor saying so.
   */
  possible_duplicates?: string[]
  items: OrderItem[]
  items_count: number
  allowed_statuses: string[]
  /** Set only while the order sits in the deleted bin. */
  status_before_delete?: string | null
  status_deleted_at?: string | null
  requires_agent: boolean
  created_at: string
  updated_at?: string
}

export interface FlaggedIp {
  id: string
  ip_address: string
  reason: string | null
  flagged_by: string | null
  is_active: boolean
  created_at: string
}

export interface DeliveryFee {
  id: string
  business_id: string
  business_name: string | null
  state: string
  fee: string
  is_active: boolean
}

export interface Coupon {
  id: string
  business_id: string
  business_name: string | null
  code: string
  type: 'fixed' | 'percentage'
  value: string
  max_uses: number | null
  times_used: number
  expires_at: string | null
  is_active: boolean
  is_valid: boolean
  created_at: string
}

export interface PartialOrderData {
  id: string
  business_id: string
  business_name: string | null
  phone: string
  name: string | null
  ip_address: string | null
  source_url: string | null
  converted: boolean
  created_at: string
}

export interface BumpOffer {
  id: string
  product_id: string
  product_name: string | null
  bump_product_id: string
  bump_product_name: string | null
  bump_product_image: string | null
  bump_variation_id: string
  bump_variation_name: string | null
  bump_variation_price: string | null
  headline: string
  description: string | null
  special_price: string
  original_price: string
  is_active: boolean
  created_at: string
}

export interface ApiError {
  message: string
  errors?: Record<string, string[]>
}
