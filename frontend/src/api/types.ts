// Типы строго по docs/api-contract.md (v1).
// Количества — целые положительные числа, деньги — целые KZT.

export type Sku = string
/** Контракт не фиксирует тип id — поддерживаем и число, и строку. */
export type OrderId = number | string

export interface Product {
  sku: Sku
  name: string
  physical: number
  reserved: number
  available: number
  price: number
}

export type OrderStatus = 'reserved' | 'partially_issued' | 'issued' | 'cancelled'

export interface OrderItem {
  sku: Sku
  quantity: number
  issued: number
  reserved: number
  unit_price: number
}

export interface Order {
  /** Полный id (на backend — UUID). Всегда используется в запросах целиком. */
  id: OrderId
  status: OrderStatus
  total: number
  items: OrderItem[]
  /** ISO-время создания; backend добавляет поле, старые ответы могут его не содержать. */
  created_at?: string
}

export interface ItemRequest {
  sku: Sku
  quantity: number
}

/** Тело POST /orders и POST /orders/{id}/issue */
export interface ItemsBody {
  items: ItemRequest[]
}

export interface HistoryItem {
  sku: Sku
  physical_delta: number
  reserved_delta: number
}

export interface HistoryEntry {
  id: number | string
  order_id: OrderId
  operation: string
  created_at: string
  items: HistoryItem[]
}

export interface Deficit {
  sku: Sku
  requested: number
  available: number
  shortage: number
}

/** Описание ошибочного поля (формат FastAPI/Pydantic). */
export interface ValidationIssue {
  loc?: (string | number)[]
  msg?: string
  type?: string
}

/** Тело ошибки 409 / 422 */
export interface ApiErrorBody {
  code: string
  message: string
  deficits?: Deficit[]
  /** Для 422: список ошибочных полей (или строка в старом формате FastAPI). */
  detail?: ValidationIssue[] | string
}

/** Единый интерфейс для mock и реального backend. */
export interface StockGuardApi {
  getProducts(): Promise<Product[]>
  getOrders(): Promise<Order[]>
  getOrder(id: OrderId): Promise<Order>
  createOrder(body: ItemsBody, idempotencyKey: string): Promise<Order>
  issueOrder(id: OrderId, body: ItemsBody, idempotencyKey: string): Promise<Order>
  cancelOrder(id: OrderId, idempotencyKey: string): Promise<Order>
  getHistory(): Promise<HistoryEntry[]>
  resetDemo(): Promise<void>
}
