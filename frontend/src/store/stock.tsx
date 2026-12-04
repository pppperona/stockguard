import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, type Deficit, type HistoryEntry, type Order, type Product } from '@/api'

export interface DeficitEvent {
  at: string
  deficits: Deficit[]
}

interface StockContextValue {
  products: Product[]
  orders: Order[]
  history: HistoryEntry[]
  loading: boolean
  loadError: string | null
  /** Последние отказы в резервировании из-за нехватки (видны на обзоре). */
  deficitEvents: DeficitEvent[]
  recordDeficits: (deficits: Deficit[]) => void
  clearDeficits: () => void
  refresh: () => Promise<void>
  productBySku: (sku: string) => Product | undefined
}

/** Период автообновления данных, мс. */
const POLL_MS = 3000

const StockContext = createContext<StockContextValue | null>(null)

export function StockProvider({ children }: { children: ReactNode }) {
  const [products, setProducts] = useState<Product[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [deficitEvents, setDeficitEvents] = useState<DeficitEvent[]>([])

  const refresh = useCallback(async () => {
    try {
      const [p, o, h] = await Promise.all([api.getProducts(), api.getOrders(), api.getHistory()])
      setProducts(p)
      setOrders(o)
      setHistory(h)
      setLoadError(null)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Не удалось загрузить данные')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Несколько менеджеров (вкладок/сеансов) работают с одним складом:
  // подтягиваем чужие изменения периодически, при возврате на вкладку и при записи mock в другой вкладке.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const id = window.setInterval(tick, POLL_MS)
    const onStorage = (e: StorageEvent) => {
      if (e.key?.startsWith('stockguard.mock')) void refresh()
    }
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('storage', onStorage)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('storage', onStorage)
    }
  }, [refresh])

  const recordDeficits = useCallback((deficits: Deficit[]) => {
    setDeficitEvents((prev) => [{ at: new Date().toISOString(), deficits }, ...prev].slice(0, 5))
  }, [])

  const clearDeficits = useCallback(() => setDeficitEvents([]), [])

  const value = useMemo<StockContextValue>(() => {
    const bySku = new Map(products.map((p) => [p.sku, p]))
    return {
      products,
      orders,
      history,
      loading,
      loadError,
      deficitEvents,
      recordDeficits,
      clearDeficits,
      refresh,
      productBySku: (sku) => bySku.get(sku),
    }
  }, [products, orders, history, loading, loadError, deficitEvents, recordDeficits, clearDeficits, refresh])

  return <StockContext.Provider value={value}>{children}</StockContext.Provider>
}

export function useStock() {
  const ctx = useContext(StockContext)
  if (!ctx) throw new Error('useStock must be used inside StockProvider')
  return ctx
}
