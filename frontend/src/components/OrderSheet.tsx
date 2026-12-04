import { useState } from 'react'
import { BanIcon, PackageCheckIcon } from 'lucide-react'
import type { OrderId } from '@/api'
import { StatusBadge } from '@/components/common'
import { CancelDialog, IssueDialog } from '@/components/OrderActions'
import { OperationsList } from '@/components/OperationsList'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { formatDateTime, formatDelta, formatMoney, isActive, operationLabel, shortId } from '@/lib/format'
import { useStock } from '@/store/stock'

export function OrderSheet({ orderId, onClose }: { orderId: OrderId | null; onClose: () => void }) {
  const { orders, history, productBySku } = useStock()
  // Держим последний открытый заказ, чтобы содержимое не пропадало во время анимации закрытия.
  const [shownId, setShownId] = useState<OrderId | null>(orderId)
  if (orderId !== null && orderId !== shownId) setShownId(orderId)
  const order = orders.find((o) => String(o.id) === String(shownId))
  const [issueOpen, setIssueOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)

  const ops = order ? history.filter((h) => String(h.order_id) === String(order.id)).reverse() : []
  const totals = order?.items.reduce(
    (s, i) => ({ q: s.q + i.quantity, iss: s.iss + i.issued, res: s.res + i.reserved }),
    { q: 0, iss: 0, res: 0 },
  )

  return (
    <Sheet open={orderId !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 sm:max-w-xl">
        {order && totals && (
          <>
            <SheetHeader className="border-b">
              <div className="flex items-center gap-2">
                <SheetTitle className="text-lg">Заказ №{shortId(order.id)}</SheetTitle>
                <StatusBadge status={order.status} />
              </div>
              <SheetDescription>
                {totals.q} шт. на {formatMoney(order.total)} · выдано {totals.iss} · в резерве {totals.res}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-6 overflow-y-auto p-4">
              <section className="space-y-3">
                <h3 className="text-sm font-semibold">Позиции</h3>
                {order.items.map((i) => {
                  const pctIssued = (i.issued / i.quantity) * 100
                  const pctReserved = (i.reserved / i.quantity) * 100
                  return (
                    <div key={i.sku} className="space-y-1.5 rounded-lg border p-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="text-sm font-medium">
                          <span className="font-mono text-xs text-muted-foreground">{i.sku}</span>{' '}
                          {productBySku(i.sku)?.name ?? '—'}
                        </div>
                        <div className="text-sm tabular-nums">
                          {i.quantity} × {formatMoney(i.unit_price)}
                        </div>
                      </div>
                      <div className="flex h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="bg-emerald-500" style={{ width: `${pctIssued}%` }} />
                        <div className="bg-sky-500" style={{ width: `${pctReserved}%` }} />
                      </div>
                      <div className="flex gap-4 text-xs text-muted-foreground">
                        <span>
                          <span className="mr-1 inline-block size-2 rounded-full bg-emerald-500" />
                          выдано {i.issued}
                        </span>
                        <span>
                          <span className="mr-1 inline-block size-2 rounded-full bg-sky-500" />в резерве {i.reserved}
                        </span>
                        {i.quantity - i.issued - i.reserved > 0 && (
                          <span>освобождено {i.quantity - i.issued - i.reserved}</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </section>

              <Separator />

              <section className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold">Запросы по заказу</h3>
                  <p className="text-xs text-muted-foreground">
                    ID операции = ключ идемпотентности. «Повторить» отправляет тот же запрос — склад не меняется.
                  </p>
                </div>
                <OperationsList orderId={order.id} compact />
              </section>

              <Separator />

              <section className="space-y-3">
                <h3 className="text-sm font-semibold">История заказа</h3>
                {ops.length === 0 && <p className="text-sm text-muted-foreground">Операций нет</p>}
                <ol className="relative space-y-4 border-l pl-4">
                  {ops.map((h) => (
                    <li key={h.id} className="relative">
                      <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-background bg-foreground/60" />
                      <div className="flex items-baseline justify-between">
                        <span className="text-sm font-medium">{operationLabel(h.operation)}</span>
                        <span className="text-xs text-muted-foreground">{formatDateTime(h.created_at)}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        {h.items.map((it) => (
                          <span key={it.sku} className="tabular-nums">
                            <span className="font-mono">{it.sku}</span>: склад {formatDelta(it.physical_delta)}, резерв{' '}
                            {formatDelta(it.reserved_delta)}
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            {isActive(order.status) && (
              <SheetFooter className="flex-row justify-end border-t">
                <Button variant="destructive" onClick={() => setCancelOpen(true)}>
                  <BanIcon /> Отменить
                </Button>
                <Button onClick={() => setIssueOpen(true)}>
                  <PackageCheckIcon /> Выдать
                </Button>
              </SheetFooter>
            )}

            <IssueDialog key={`i-${order.id}`} order={order} open={issueOpen} onOpenChange={setIssueOpen} />
            <CancelDialog key={`c-${order.id}`} order={order} open={cancelOpen} onOpenChange={setCancelOpen} />
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
