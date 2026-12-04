import { httpApi } from './http'
import { mockApi } from './mock'
import type { StockGuardApi } from './types'

/**
 * VITE_API_MODE=mock (по умолчанию) — встроенный mock backend.
 * VITE_API_MODE=http — реальный backend по адресу VITE_API_BASE (по умолчанию /api, проксируется Vite).
 */
export const apiMode: 'mock' | 'http' = import.meta.env.VITE_API_MODE === 'http' ? 'http' : 'mock'

export const api: StockGuardApi = apiMode === 'http' ? httpApi : mockApi

export * from './types'
export * from './errors'
