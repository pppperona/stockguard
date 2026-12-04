import type { OrderStatus } from '@/api'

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
