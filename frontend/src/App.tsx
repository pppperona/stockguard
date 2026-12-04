import { useEffect, useState } from 'react'
import {
  ClipboardListIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  TriangleAlertIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { api, ApiError, apiMode, errorMessage, type OrderId } from '@/api'
import { clearOperations, setLostResponseArmed, useLostResponseArmed } from '@/api/operations'
import { CreateOrderDialog } from '@/components/CreateOrderDialog'
import { OrderSheet } from '@/components/OrderSheet'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { isActive } from '@/lib/format'
import { cn } from '@/lib/utils'
import { HistoryPage } from '@/pages/HistoryPage'
import { OrdersPage } from '@/pages/OrdersPage'
import { OverviewPage } from '@/pages/OverviewPage'
import { useStock } from '@/store/stock'

type Page = 'overview' | 'orders' | 'history'

const NAV: { id: Page; label: string; title: string; subtitle: string; icon: React.ReactNode }[] = [
  {
    id: 'overview',
    label: 'Склад',
    title: 'Склад',
    subtitle: 'Остатки, резервы и дефицит в реальном времени',
    icon: <LayoutDashboardIcon />,
  },
  {
    id: 'orders',
    label: 'Заказы',
    title: 'Заказы',
    subtitle: 'Резервирование, частичная выдача и отмена',
    icon: <ClipboardListIcon />,
  },
  {
    id: 'history',
    label: 'История',
    title: 'История операций',
    subtitle: 'Журнал изменений физического остатка и резерва',
    icon: <HistoryIcon />,
  },
]

const pageFromHash = (): Page => {
  const h = window.location.hash.replace('#/', '')
  return NAV.some((n) => n.id === h) ? (h as Page) : 'overview'
}

export default function App() {
  const { orders, products, loadError, refresh } = useStock()
  const [page, setPage] = useState<Page>(pageFromHash)
  const [createOpen, setCreateOpen] = useState(false)
  const [openOrder, setOpenOrder] = useState<OrderId | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  // В mock-режиме сброс доступен всегда; с backend — только если включён VITE_DEMO_RESET=1.
  const [resetAvailable, setResetAvailable] = useState(
    apiMode === 'mock' || import.meta.env.VITE_DEMO_RESET === '1',
  )

  useEffect(() => {
    const onHash = () => setPage(pageFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const go = (p: Page) => {
    window.location.hash = `/${p}`
    setPage(p)
  }

  const doRefresh = async () => {
    setRefreshing(true)
    await refresh()
    setRefreshing(false)
  }

  const resetDemo = async () => {
    try {
      await api.resetDemo()
      clearOperations()
      setOpenOrder(null)
      await refresh()
      toast.success('Демо-данные сброшены')
    } catch (err) {
      // Backend без DEMO_MODE=1 отвечает 403 disabled — прячем кнопку до перезагрузки.
      if (err instanceof ApiError && err.status === 403) setResetAvailable(false)
      toast.error(errorMessage(err))
    }
  }

  const lostArmed = useLostResponseArmed()

  const activeCount = orders.filter((o) => isActive(o.status)).length
  const outCount = products.filter((p) => p.available <= 0).length
  const current = NAV.find((n) => n.id === page)!

  return (
    <div className="flex min-h-svh bg-muted/40">
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r bg-background md:flex">
        <div className="flex items-center gap-2 px-5 py-5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <ShieldCheckIcon className="size-4" />
          </div>
          <div>
            <div className="text-sm leading-tight font-semibold">StockGuard</div>
            <div className="text-xs text-muted-foreground">Менеджер склада</div>
          </div>
        </div>
        <nav className="flex flex-col gap-0.5 px-3">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => go(n.id)}
              className={cn(
                'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors [&_svg]:size-4',
                page === n.id
                  ? 'bg-muted font-medium text-foreground'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              {n.icon}
              {n.label}
              {n.id === 'orders' && activeCount > 0 && (
                <Badge variant="secondary" className="ml-auto tabular-nums">
                  {activeCount}
                </Badge>
              )}
              {n.id === 'overview' && outCount > 0 && (
                <Badge variant="destructive" className="ml-auto tabular-nums">
                  {outCount}
                </Badge>
              )}
            </button>
          ))}
        </nav>
        <div className="mt-auto space-y-2 p-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span className={cn('size-2 rounded-full', apiMode === 'mock' ? 'bg-amber-500' : 'bg-emerald-500')} />
            {apiMode === 'mock' ? 'Mock API (backend не подключён)' : 'Backend API'}
          </div>
          <label className="flex cursor-pointer items-start gap-2 rounded-md border p-2 leading-snug hover:bg-muted/50">
            <input
              type="checkbox"
              className="mt-0.5 accent-amber-600"
              checked={lostArmed}
              onChange={(e) => setLostResponseArmed(e.target.checked)}
            />
            <span>
              <span className="font-medium text-foreground">Потерять следующий ответ</span>
              <br />
              Запрос выполнится на сервере, но клиент не получит ответ (проверка повтора с тем же ключом)
            </span>
          </label>
          {resetAvailable && (
            <Button variant="outline" size="sm" className="w-full" onClick={resetDemo}>
              <RotateCcwIcon /> Сбросить демо-данные
            </Button>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3 md:px-8">
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg font-semibold">{current.title}</h1>
              <p className="truncate text-xs text-muted-foreground">{current.subtitle}</p>
            </div>
            <Button variant="outline" size="icon" aria-label="Обновить" onClick={doRefresh} disabled={refreshing}>
              <RefreshCwIcon className={cn(refreshing && 'animate-spin')} />
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <PlusIcon /> Новый заказ
            </Button>
          </div>
          <nav className="flex gap-1 px-4 pb-2 md:hidden">
            {NAV.map((n) => (
              <Button key={n.id} size="sm" variant={page === n.id ? 'secondary' : 'ghost'} onClick={() => go(n.id)}>
                {n.icon}
                {n.label}
              </Button>
            ))}
          </nav>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 space-y-4 px-4 py-6 md:px-8">
          {loadError && (
            <Alert variant="destructive">
              <TriangleAlertIcon />
              <AlertTitle>Не удалось загрузить данные</AlertTitle>
              <AlertDescription>{loadError}</AlertDescription>
            </Alert>
          )}
          {page === 'overview' && <OverviewPage />}
          {page === 'orders' && <OrdersPage onOpenOrder={setOpenOrder} />}
          {page === 'history' && <HistoryPage onOpenOrder={setOpenOrder} />}
        </main>
      </div>

      <CreateOrderDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(o) => {
          go('orders')
          setOpenOrder(o.id)
        }}
      />
      {/* Карточка закрывается, если заказа больше нет (например, после сброса склада в другой вкладке). */}
      <OrderSheet
        orderId={openOrder !== null && orders.some((o) => String(o.id) === String(openOrder)) ? openOrder : null}
        onClose={() => setOpenOrder(null)}
      />
    </div>
  )
}
