import type { HistoryEntry, Order, OrderId, OrderStatus } from '@/api'

/**
 * Короткий номер заказа ТОЛЬКО для отображения (первые 8 символов UUID).
 * В API-запросах всегда используется полный id.
 */
export const shortId = (id: OrderId): string => {
  const s = String(id)
  return s.length > 8 ? s.slice(0, 8) : s
}

/** Время создания: created_at из заказа, иначе — время первой операции по нему в истории. */
export function orderCreatedAt(order: Order, history: HistoryEntry[]): string | undefined {
  if (order.created_at) return order.created_at
  return history.find((h) => String(h.order_id) === String(order.id))?.created_at
}

/** Заказы от новых к старым. Без времени — сохраняем порядок сервера (сортировка стабильна). */
export function sortOrdersNewestFirst(orders: Order[], history: HistoryEntry[]): Order[] {
  const time = (o: Order) => {
    const t = Date.parse(orderCreatedAt(o, history) ?? '')
    return Number.isNaN(t) ? -Infinity : t
  }
  return [...orders].sort((a, b) => time(b) - time(a))
}

const money = new Intl.NumberFormat('ru-KZ', {
  style: 'currency',
  currency: 'KZT',
  maximumFractionDigits: 0,
})

export const formatMoney = (v: number) => money.format(v)

const dateTime = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

export const formatDateTime = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : dateTime.format(d)
}

export const formatDelta = (v: number) => (v > 0 ? `+${v}` : String(v))

export const STATUS_LABEL: Record<OrderStatus, string> = {
  reserved: 'Зарезервирован',
  partially_issued: 'Частично выдан',
  issued: 'Выдан',
  cancelled: 'Отменён',
}

const OPERATION_LABEL: Record<string, string> = {
  reserve: 'Резервирование',
  create: 'Резервирование',
  issue: 'Выдача',
  cancel: 'Отмена',
}

export const operationLabel = (op: string) => OPERATION_LABEL[op] ?? op

export const isActive = (s: OrderStatus) => s === 'reserved' || s === 'partially_issued'
