import { useState } from 'react'
import { Loader2Icon, RotateCwIcon } from 'lucide-react'
import { toast } from 'sonner'
import { api, errorMessage, type OrderId, type Product } from '@/api'
import { repeatOperation, useOperations, type OperationKind, type OperationRecord, type OperationStatus } from '@/api/operations'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { shortId } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useStock } from '@/store/stock'

const KIND_LABEL: Record<OperationKind, string> = {
  reserve: 'Резервирование',
  issue: 'Выдача',
  cancel: 'Отмена',
}

const STATUS: Record<OperationStatus, { label: string; cls: string }> = {
  pending: { label: 'отправка…', cls: 'bg-zinc-100 text-zinc-700' },
  ok: { label: 'выполнена', cls: 'bg-emerald-100 text-emerald-800' },
  lost: { label: 'ответ потерян', cls: 'bg-amber-100 text-amber-800' },
  error: { label: 'отклонена', cls: 'bg-rose-100 text-rose-800' },
}

const snapshot = (ps: Product[]) =>
  JSON.stringify(ps.map((p) => [p.sku, p.physical, p.reserved]).sort())

function useRepeat() {
  const { refresh } = useStock()
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const repeat = async (rec: OperationRecord) => {
    setBusyKey(rec.key)
    const prevOrderId = rec.orderId
    const wasLost = rec.status === 'lost'
    try {
      const before = snapshot(await api.getProducts())
      const order = await repeatOperation(rec)
      const after = snapshot(await api.getProducts())
      const sameOrder = prevOrderId === undefined || String(prevOrderId) === String(order.id)
      if (before === after && sameOrder) {
        toast.success(`${rec.label}: повтор с тем же ключом`, {
          description: wasLost
            ? `Сервер вернул сохранённый результат: заказ №${shortId(order.id)}. Склад не изменился.`
            : `Сервер вернул тот же ответ (заказ №${shortId(order.id)}). Склад не изменился.`,
        })
      } else {
        toast.warning(`${rec.label}: повтор изменил данные`, {
          description: 'Склад изменился между проверками (возможно, действия другого менеджера). Сверьте историю.',
        })
      }
    } catch (err) {
      toast.error(`${rec.label}: ${errorMessage(err)}`)
    } finally {
      setBusyKey(null)
      void refresh()
    }
  }

  return { repeat, busyKey }
}

/** Журнал изменяющих запросов этого браузера. ID операции (E1, E2…) = ключ идемпотентности. */
export function OperationsList({ orderId, compact }: { orderId?: OrderId; compact?: boolean }) {
  const all = useOperations()
  const { productBySku } = useStock()
  const { repeat, busyKey } = useRepeat()
  const records = orderId === undefined ? all : all.filter((r) => String(r.orderId) === String(orderId))

  if (records.length === 0) {
    return <p className="text-sm text-muted-foreground">Запросов пока нет.</p>
  }

  return (
    <div className="divide-y rounded-lg border">
      {records.map((r) => {
        const st = STATUS[r.status]
        const lines = r.body?.items.map((i) => `${productBySku(i.sku)?.name ?? i.sku} ×${i.quantity}`).join(', ')
        return (
          <div key={r.key} className={cn('flex items-center gap-3 px-3', compact ? 'py-2' : 'py-2.5')}>
            <Tooltip>
              <TooltipTrigger
                render={<span className="w-9 shrink-0 font-mono text-sm font-semibold" />}
              >
                {r.label}
              </TooltipTrigger>
              <TooltipContent>Idempotency-Key: {r.key}</TooltipContent>
            </Tooltip>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                <span className="font-medium">{KIND_LABEL[r.kind]}</span>
                {r.orderId !== undefined && !compact && (
                  <span className="font-mono text-xs text-muted-foreground">№{shortId(r.orderId)}</span>
                )}
                <Badge variant="secondary" className={st.cls}>
                  {st.label}
                </Badge>
                {r.attempts > 1 && <span className="text-xs text-muted-foreground">отправок: {r.attempts}</span>}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {lines ?? 'освободить оставшийся резерв'}
                {r.status === 'error' && r.message && <span className="text-rose-700"> · {r.message}</span>}
              </div>
            </div>
            <Button
              size="sm"
              variant={r.status === 'lost' ? 'default' : 'outline'}
              disabled={busyKey !== null}
              onClick={() => repeat(r)}
            >
              {busyKey === r.key ? <Loader2Icon className="animate-spin" /> : <RotateCwIcon />}
              Повторить {r.label}
            </Button>
          </div>
        )
      })}
    </div>
  )
}
