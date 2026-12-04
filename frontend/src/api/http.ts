import { ApiError, NetworkError } from './errors'
import type { ApiErrorBody, HistoryEntry, ItemsBody, Order, OrderId, Product, StockGuardApi } from './types'

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api'

/** Сколько раз автоматически повторять мутацию при сетевом сбое (с ТЕМ ЖЕ ключом). */
const NETWORK_RETRIES = 2

interface RequestOptions {
  method?: 'GET' | 'POST'
  body?: unknown
  idempotencyKey?: string
}

async function once<T>(path: string, { method = 'GET', body, idempotencyKey }: RequestOptions): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey

  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new NetworkError()
  }

  if (res.status >= 500) throw new NetworkError(`Ошибка сервера (${res.status})`)

  const text = await res.text()
  const data: unknown = text ? JSON.parse(text) : undefined

  if (!res.ok) {
    const errBody = (data ?? {}) as Partial<ApiErrorBody>
    throw new ApiError(res.status, {
      code: errBody.code ?? `HTTP_${res.status}`,
      message: errBody.message ?? `Ошибка запроса (${res.status})`,
      deficits: errBody.deficits,
    })
  }
  return data as T
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  // Повторяем только сетевые сбои. Ключ идемпотентности не меняется между попытками,
  // поэтому backend вернёт исходный ответ, если первая попытка всё же дошла.
  let attempt = 0
  for (;;) {
    try {
      return await once<T>(path, opts)
    } catch (err) {
      const retryable = err instanceof NetworkError && (opts.method === 'GET' || opts.idempotencyKey)
      if (!retryable || attempt >= NETWORK_RETRIES) throw err
      attempt++
      await new Promise((r) => setTimeout(r, 300 * attempt))
    }
  }
}

const id = (v: OrderId) => encodeURIComponent(String(v))

export const httpApi: StockGuardApi = {
  getProducts: () => request<Product[]>('/products'),
  getOrders: () => request<Order[]>('/orders'),
  getOrder: (orderId) => request<Order>(`/orders/${id(orderId)}`),
  createOrder: (body: ItemsBody, key) =>
    request<Order>('/orders', { method: 'POST', body, idempotencyKey: key }),
  issueOrder: (orderId, body, key) =>
    request<Order>(`/orders/${id(orderId)}/issue`, { method: 'POST', body, idempotencyKey: key }),
  cancelOrder: (orderId, key) =>
    request<Order>(`/orders/${id(orderId)}/cancel`, { method: 'POST', body: {}, idempotencyKey: key }),
  getHistory: () => request<HistoryEntry[]>('/history'),
  resetDemo: async () => {
    await request<unknown>('/demo/reset', { method: 'POST', body: {} })
  },
}
