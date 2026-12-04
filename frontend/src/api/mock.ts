// In-memory mock backend, повторяющий семантику docs/api-contract.md:
//  - агрегация дублирующихся SKU;
//  - атомарность: при любой ошибке состояние не меняется;
//  - 409 с deficits при нехватке, 409 при конфликте состояния/ключа, 422 при неверном вводе;
//  - Idempotency-Key: тот же ключ + та же операция/тело -> исходный ответ, иначе 409.
// Состояние хранится в localStorage, чтобы демо переживало перезагрузку страницы.

import seedProducts from '../../../data/products.json'
import { ApiError } from './errors'
import type {
  Deficit,
  HistoryEntry,
  ItemRequest,
  ItemsBody,
  Order,
  OrderId,
  Product,
  StockGuardApi,
} from './types'

interface SeedProduct {
  sku: string
  name: string
  physical: number
  price: number
}

interface StoredProduct {
  sku: string
  name: string
  physical: number
  reserved: number
  price: number
}

interface IdempotencyRecord {
  fingerprint: string
  response: Order
}

interface MockState {
  products: StoredProduct[]
  orders: Order[]
  history: HistoryEntry[]
  idempotency: Record<string, IdempotencyRecord>
  nextOrderId: number
  nextHistoryId: number
}

const STORAGE_KEY = 'stockguard.mock.v1'
const LATENCY_MS = 250

function initialState(): MockState {
  return {
    products: (seedProducts as SeedProduct[]).map((p) => ({ ...p, reserved: 0 })),
    orders: [],
    history: [],
    idempotency: {},
    nextOrderId: 1,
    nextHistoryId: 1,
  }
}

function load(): MockState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as MockState
  } catch {
    /* повреждённое состояние — начинаем заново */
  }
  return initialState()
}

let state: MockState = load()

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

const clone = <T>(v: T): T => structuredClone(v)
const delay = () => new Promise((r) => setTimeout(r, LATENCY_MS))

const invalid = (message: string) => new ApiError(422, { code: 'VALIDATION_ERROR', message })
const conflict = (code: string, message: string) => new ApiError(409, { code, message })

function toProduct(p: StoredProduct): Product {
  return { ...p, available: p.physical - p.reserved }
}

/** Валидация + агрегация дублирующихся SKU. Порядок — по SKU (детерминированно, как блокировки). */
function aggregate(body: unknown, s: MockState): Map<string, number> {
  const items = (body as Partial<ItemsBody> | null)?.items
  if (!Array.isArray(items) || items.length === 0) throw invalid('Список позиций пуст')
  const result = new Map<string, number>()
  for (const raw of items as Partial<ItemRequest>[]) {
    const sku = raw?.sku
    const qty = raw?.quantity
    if (typeof sku !== 'string' || !sku) throw invalid('Не указан SKU')
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty <= 0)
      throw invalid(`Количество для ${sku} должно быть целым положительным числом`)
    if (!s.products.some((p) => p.sku === sku)) throw invalid(`Неизвестный SKU: ${sku}`)
    result.set(sku, (result.get(sku) ?? 0) + qty)
  }
  return new Map([...result.entries()].sort(([a], [b]) => a.localeCompare(b)))
}

function findOrder(s: MockState, id: OrderId): Order {
  const order = s.orders.find((o) => String(o.id) === String(id))
  if (!order) throw new ApiError(404, { code: 'NOT_FOUND', message: `Заказ ${id} не найден` })
  return order
}

/**
 * Выполняет мутацию атомарно и идемпотентно: работаем на копии состояния,
 * фиксируем её вместе с ключом только при успехе.
 */
async function mutate(
  key: string,
  operation: string,
  payload: unknown,
  fn: (draft: MockState) => Order,
): Promise<Order> {
  await delay()
  if (!key) throw invalid('Отсутствует заголовок Idempotency-Key')
  const fingerprint = JSON.stringify([operation, payload])
  const existing = state.idempotency[key]
  if (existing) {
    if (existing.fingerprint !== fingerprint)
      throw conflict('IDEMPOTENCY_CONFLICT', 'Ключ идемпотентности уже использован для другой операции')
    return clone(existing.response)
  }
  const draft = clone(state)
  const result = fn(draft)
  draft.idempotency[key] = { fingerprint, response: clone(result) }
  state = draft
  save()
  return clone(result)
}

function pushHistory(s: MockState, orderId: OrderId, operation: string, items: HistoryEntry['items']) {
  s.history.push({
    id: s.nextHistoryId++,
    order_id: orderId,
    operation,
    created_at: new Date().toISOString(),
    items,
  })
}

export const mockApi: StockGuardApi = {
  async getProducts() {
    await delay()
    return state.products.map(toProduct)
  },

  async getOrders() {
    await delay()
    return clone(state.orders)
  },

  async getOrder(id) {
    await delay()
    return clone(findOrder(state, id))
  },

  createOrder(body, key) {
    return mutate(key, 'create', body, (s) => {
      const requested = aggregate(body, s)
      const deficits: Deficit[] = []
      for (const [sku, qty] of requested) {
        const p = s.products.find((x) => x.sku === sku)!
        const available = p.physical - p.reserved
        if (qty > available) deficits.push({ sku, requested: qty, available, shortage: qty - available })
      }
      if (deficits.length > 0) {
        throw new ApiError(409, {
          code: 'INSUFFICIENT_STOCK',
          message: 'Недостаточно товара для резервирования',
          deficits,
        })
      }
      const order: Order = { id: s.nextOrderId++, status: 'reserved', total: 0, items: [] }
      for (const [sku, qty] of requested) {
        const p = s.products.find((x) => x.sku === sku)!
        p.reserved += qty
        order.items.push({ sku, quantity: qty, issued: 0, reserved: qty, unit_price: p.price })
        order.total += qty * p.price
      }
      s.orders.push(order)
      pushHistory(
        s,
        order.id,
        'reserve',
        order.items.map((i) => ({ sku: i.sku, physical_delta: 0, reserved_delta: i.quantity })),
      )
      return order
    })
  },

  issueOrder(id, body, key) {
    return mutate(key, `issue:${id}`, body, (s) => {
      const order = findOrder(s, id)
      if (order.status !== 'reserved' && order.status !== 'partially_issued')
        throw conflict('INVALID_STATE', `Нельзя выдать заказ в статусе «${order.status}»`)
      const requested = aggregate(body, s)
      for (const [sku, qty] of requested) {
        const item = order.items.find((i) => i.sku === sku)
        if (!item) throw invalid(`Позиции ${sku} нет в заказе`)
        if (qty > item.reserved)
          throw invalid(`К выдаче ${sku}: ${qty}, а в резерве только ${item.reserved}`)
      }
      const historyItems: HistoryEntry['items'] = []
      for (const [sku, qty] of requested) {
        const item = order.items.find((i) => i.sku === sku)!
        const p = s.products.find((x) => x.sku === sku)!
        item.issued += qty
        item.reserved -= qty
        p.physical -= qty
        p.reserved -= qty
        historyItems.push({ sku, physical_delta: -qty, reserved_delta: -qty })
      }
      order.status = order.items.every((i) => i.reserved === 0) ? 'issued' : 'partially_issued'
      pushHistory(s, order.id, 'issue', historyItems)
      return order
    })
  },

  cancelOrder(id, key) {
    return mutate(key, `cancel:${id}`, {}, (s) => {
      const order = findOrder(s, id)
      if (order.status !== 'reserved' && order.status !== 'partially_issued')
        throw conflict('INVALID_STATE', `Нельзя отменить заказ в статусе «${order.status}»`)
      const historyItems: HistoryEntry['items'] = []
      for (const item of [...order.items].sort((a, b) => a.sku.localeCompare(b.sku))) {
        if (item.reserved === 0) continue
        const p = s.products.find((x) => x.sku === item.sku)!
        p.reserved -= item.reserved
        historyItems.push({ sku: item.sku, physical_delta: 0, reserved_delta: -item.reserved })
        item.reserved = 0
      }
      order.status = 'cancelled' // выданные количества сохраняются
      pushHistory(s, order.id, 'cancel', historyItems)
      return order
    })
  },

  async getHistory() {
    await delay()
    return clone(state.history)
  },

  async resetDemo() {
    await delay()
    state = initialState()
    save()
  },
}
