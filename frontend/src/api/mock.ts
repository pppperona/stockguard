// In-memory mock backend. Повторяет поведение backend/app/main.py (ветка feature/backend)
// и docs/api-contract.md, чтобы демо без backend вело себя так же, как с ним:
//  - id заказов — UUID, у заказа есть created_at, GET /orders — от новых к старым;
//  - агрегация дублей SKU, детерминированный порядок по SKU;
//  - атомарность: при любой ошибке состояние не меняется;
//  - коды ошибок как у backend: 409 insufficient_stock / insufficient_reserve (с deficits),
//    409 state_conflict / key_conflict, 404 not_found, 422 unknown_sku / validation_error (с detail);
//  - Idempotency-Key: тот же ключ + та же операция/тело -> исходный ответ, иначе 409 key_conflict.
// Сообщения намеренно на английском, как у backend: UI переводит их по коду.
// Состояние хранится в localStorage (переживает перезагрузку) и общее для всех вкладок:
// каждый запрос читает свежее состояние, а запись идёт под межвкладочной блокировкой
// (Web Locks API) — два «менеджера» в двух вкладках не затирают изменения друг друга.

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
  ValidationIssue,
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
}

const STORAGE_KEY = 'stockguard.mock.v2'
const LATENCY_MS = 250
const MAX_INT = 2147483647

function initialState(): MockState {
  return {
    products: (seedProducts as SeedProduct[]).map((p) => ({ ...p, reserved: 0 })),
    orders: [],
    history: [],
    idempotency: {},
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

/** Свежее состояние из общего хранилища (его могла изменить другая вкладка). */
function fresh(): MockState {
  state = load()
  return state
}

/** Критическая секция для всех вкладок: чтение → проверка → запись выполняются атомарно. */
function withLock<T>(fn: () => T | Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request('stockguard-mock-warehouse', async () => fn())
  }
  return Promise.resolve().then(fn)
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

const clone = <T>(v: T): T => structuredClone(v)
const delay = () => new Promise((r) => setTimeout(r, LATENCY_MS))
const now = () => new Date().toISOString()

const problem = (status: number, code: string, message: string, deficits: Deficit[] = []) =>
  new ApiError(status, { code, message, deficits })

const validationError = (detail: ValidationIssue[]) =>
  new ApiError(422, { code: 'validation_error', message: 'Request validation failed', detail })

function toProduct(p: StoredProduct): Product {
  return { ...p, available: p.physical - p.reserved }
}

/** Валидация тела как у Pydantic-модели Items + агрегация дублей, отсортированная по SKU. */
function aggregate(body: unknown): Map<string, number> {
  const items = (body as Partial<ItemsBody> | null)?.items
  if (!Array.isArray(items)) {
    throw validationError([{ loc: ['body', 'items'], msg: 'Field required', type: 'missing' }])
  }
  if (items.length === 0) {
    throw validationError([{ loc: ['body', 'items'], msg: 'List should have at least 1 item', type: 'too_short' }])
  }
  const issues: ValidationIssue[] = []
  const result = new Map<string, number>()
  ;(items as Partial<ItemRequest>[]).forEach((raw, i) => {
    const sku = raw?.sku
    const qty = raw?.quantity
    if (typeof sku !== 'string') issues.push({ loc: ['body', 'items', i, 'sku'], msg: 'Field required', type: 'missing' })
    else if (!sku) issues.push({ loc: ['body', 'items', i, 'sku'], msg: 'String too short', type: 'string_too_short' })
    if (typeof qty !== 'number' || !Number.isInteger(qty))
      issues.push({ loc: ['body', 'items', i, 'quantity'], msg: 'Input should be a valid integer', type: 'int_type' })
    else if (qty <= 0)
      issues.push({ loc: ['body', 'items', i, 'quantity'], msg: 'Input should be greater than 0', type: 'greater_than' })
    else if (qty > MAX_INT)
      issues.push({ loc: ['body', 'items', i, 'quantity'], msg: 'Input too large', type: 'less_than_equal' })
    if (typeof sku === 'string' && sku && typeof qty === 'number') result.set(sku, (result.get(sku) ?? 0) + qty)
  })
  if (issues.length) throw validationError(issues)
  return new Map([...result.entries()].sort(([a], [b]) => a.localeCompare(b)))
}

function findOrder(s: MockState, id: OrderId): Order {
  const order = s.orders.find((o) => String(o.id) === String(id))
  if (!order) throw problem(404, 'not_found', 'Order not found')
  return order
}

/**
 * Выполняет мутацию атомарно и идемпотентно: работаем на копии состояния,
 * фиксируем её вместе с ключом только при успехе. Отпечаток — операция + агрегированное тело.
 */
async function mutate(
  key: string,
  operation: string,
  payload: unknown,
  fn: (draft: MockState) => Order,
): Promise<Order> {
  await delay()
  return withLock(() => mutateLocked(key, operation, payload, fn))
}

function mutateLocked(
  key: string,
  operation: string,
  payload: unknown,
  fn: (draft: MockState) => Order,
): Order {
  fresh()
  if (!key) {
    throw validationError([{ loc: ['header', 'Idempotency-Key'], msg: 'Field required', type: 'missing' }])
  }
  const fingerprint = JSON.stringify([operation, payload])
  const existing = state.idempotency[key]
  if (existing) {
    if (existing.fingerprint !== fingerprint)
      throw problem(409, 'key_conflict', 'Idempotency key already used for another request')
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
  s.history.push({ id: crypto.randomUUID(), order_id: orderId, operation, created_at: now(), items })
}

const assertActive = (order: Order) => {
  if (order.status !== 'reserved' && order.status !== 'partially_issued')
    throw problem(409, 'state_conflict', 'Order has no active reserve')
}

export const mockApi: StockGuardApi = {
  async getProducts() {
    await delay()
    return [...fresh().products].sort((a, b) => a.sku.localeCompare(b.sku)).map(toProduct)
  },

  async getOrders() {
    await delay()
    // Как у backend после правки: от новых к старым.
    return clone(fresh().orders).sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
  },

  async getOrder(id) {
    await delay()
    return clone(findOrder(fresh(), id))
  },

  async createOrder(body, key) {
    const quantities = aggregate(body)
    return mutate(key, 'reserve', Object.fromEntries(quantities), (s) => {
      const deficits: Deficit[] = []
      for (const [sku, qty] of quantities) {
        const p = s.products.find((x) => x.sku === sku)
        if (!p) throw problem(422, 'unknown_sku', `Unknown SKU: ${sku}`)
        const available = p.physical - p.reserved
        if (qty > available) deficits.push({ sku, requested: qty, available, shortage: qty - available })
      }
      if (deficits.length) throw problem(409, 'insufficient_stock', 'Not enough available stock', deficits)

      const order: Order = { id: crypto.randomUUID(), status: 'reserved', total: 0, items: [], created_at: now() }
      for (const [sku, qty] of quantities) {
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

  async issueOrder(id, body, key) {
    const quantities = aggregate(body)
    return mutate(key, `issue:${id}`, Object.fromEntries(quantities), (s) => {
      const order = findOrder(s, id)
      assertActive(order)
      const deficits: Deficit[] = []
      for (const [sku, qty] of quantities) {
        const reserved = order.items.find((i) => i.sku === sku)?.reserved ?? 0
        if (qty > reserved) deficits.push({ sku, requested: qty, available: reserved, shortage: qty - reserved })
      }
      if (deficits.length)
        throw problem(409, 'insufficient_reserve', 'Requested quantity exceeds order reserve', deficits)

      const historyItems: HistoryEntry['items'] = []
      for (const [sku, qty] of quantities) {
        const item = order.items.find((i) => i.sku === sku)!
        const p = s.products.find((x) => x.sku === sku)!
        item.issued += qty
        item.reserved -= qty
        p.physical -= qty
        p.reserved -= qty
        historyItems.push({ sku, physical_delta: -qty, reserved_delta: -qty })
      }
      order.status = order.items.some((i) => i.reserved > 0) ? 'partially_issued' : 'issued'
      pushHistory(s, order.id, 'issue', historyItems)
      return order
    })
  },

  cancelOrder(id, key) {
    return mutate(key, `cancel:${id}`, {}, (s) => {
      const order = findOrder(s, id)
      assertActive(order)
      const historyItems: HistoryEntry['items'] = []
      for (const item of order.items) {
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
    return clone(fresh().history)
  },

  async resetDemo() {
    await delay()
    await withLock(() => {
      state = initialState()
      save()
    })
  },
}
