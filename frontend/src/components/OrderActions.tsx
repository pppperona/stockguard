import { useState } from 'react'
import { Loader2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError, errorMessage, type Deficit, type ItemsBody, type Order } from '@/api'
import { executeOperation } from '@/api/operations'
import { DeficitAlert, FieldHint, RetryHint } from '@/components/common'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useIdempotentAction } from '@/hooks/useIdempotentAction'
import { shortId, STATUS_LABEL } from '@/lib/format'
import { useStock } from '@/store/stock'

const parseQty = (v: string) => (v.trim() === '' ? 0 : /^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN)

export function IssueDialog({
  order,
  open,
  onOpenChange,
}: {
  order: Order
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const { productBySku, refresh } = useStock()
  const issuable = order.items.filter((i) => i.reserved > 0)
  const [qty, setQty] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [deficits, setDeficits] = useState<Deficit[] | null>(null)
  const { run, busy, retryKey } = useIdempotentAction((body: ItemsBody, key) =>
    executeOperation('issue', order.id, body, key),
  )

  const items = issuable
    .map((i) => ({ sku: i.sku, quantity: parseQty(qty[i.sku] ?? '') }))
    .filter((i) => i.quantity !== 0)
  const invalid = issuable.some((i) => {
    const q = parseQty(qty[i.sku] ?? '')
    return Number.isNaN(q) || q < 0 || q > i.reserved
  })
  const isFull = issuable.every((i) => parseQty(qty[i.sku] ?? '') === i.reserved)

  const close = (o: boolean) => onOpenChange(o)
  const resetForm = (o: boolean) => {
    if (!o) {
      setQty({})
      setError(null)
      setDeficits(null)
    }
  }

  const submit = async () => {
    setError(null)
    setDeficits(null)
    try {
      const updated = await run({ items })
      toast.success(`Заказ №${shortId(updated.id)}: выдача проведена`, { description: `Статус: ${STATUS_LABEL[updated.status]}` })
      close(false)
    } catch (err) {
      // Резерв мог измениться (выдача из другой вкладки) — сервер вернёт 409 insufficient_reserve.
      if (err instanceof ApiError && err.isInsufficientReserve) setDeficits(err.deficits)
      else setError(errorMessage(err))
    } finally {
      void refresh()
    }
  }

  return (
    <Dialog open={open} onOpenChange={close} onOpenChangeComplete={resetForm}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Выдача по заказу №{shortId(order.id)}</DialogTitle>
          <DialogDescription>
            Укажите, сколько выдать сейчас. Можно выдать частично — остаток останется в резерве.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_5rem_6rem] gap-2 text-xs font-medium text-muted-foreground">
            <span>Товар</span>
            <span className="text-right">В резерве</span>
            <span>Выдать</span>
          </div>
          {issuable.map((i) => {
            const q = parseQty(qty[i.sku] ?? '')
            const bad = Number.isNaN(q) || q > i.reserved
            return (
              <div key={i.sku} className="grid grid-cols-[1fr_5rem_6rem] items-center gap-x-2 gap-y-1">
                <span className="text-sm">
                  <span className="font-mono text-xs text-muted-foreground">{i.sku}</span> {productBySku(i.sku)?.name}
                </span>
                <span className="text-right text-sm tabular-nums">{i.reserved}</span>
                <Input
                  inputMode="numeric"
                  placeholder="0"
                  value={qty[i.sku] ?? ''}
                  aria-invalid={bad || undefined}
                  onChange={(e) => {
                    setQty((s) => ({ ...s, [i.sku]: e.target.value }))
                    setDeficits(null)
                  }}
                  aria-label={`Выдать ${i.sku}`}
                />
                {bad && (
                  <FieldHint className="col-span-3 text-right">
                    «Выдать» для {i.sku}: целое число от 0 до {i.reserved}
                  </FieldHint>
                )}
              </div>
            )
          })}
          <Button
            variant="link"
            size="sm"
            className="px-0"
            onClick={() => setQty(Object.fromEntries(issuable.map((i) => [i.sku, String(i.reserved)])))}
          >
            Заполнить весь резерв
          </Button>
        </div>
        {deficits && (
          <DeficitAlert
            deficits={deficits}
            title="Недостаточно резерва — выдача не проведена"
            description="Резерв заказа изменился. Остатки не изменились; уменьшите количество к выдаче."
            availableLabel="В резерве"
          />
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {retryKey && <RetryHint retryKey={retryKey} />}
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>
            Отмена
          </Button>
          <Button onClick={submit} disabled={busy || invalid || items.length === 0}>
            {busy && <Loader2Icon className="animate-spin" />}
            {isFull ? 'Выдать полностью' : 'Выдать частично'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CancelDialog({
  order,
  open,
  onOpenChange,
}: {
  order: Order
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const { refresh } = useStock()
  const [error, setError] = useState<string | null>(null)
  const { run, busy, retryKey } = useIdempotentAction((_: null, key: string) =>
    executeOperation('cancel', order.id, null, key),
  )
  const toRelease = order.items.reduce((s, i) => s + i.reserved, 0)
  const issued = order.items.reduce((s, i) => s + i.issued, 0)

  const submit = async () => {
    setError(null)
    try {
      await run(null)
      toast.success(`Заказ №${shortId(order.id)} отменён`, { description: `Освобождено из резерва: ${toRelease} шт.` })
      onOpenChange(false)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      void refresh()
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Отменить заказ №{shortId(order.id)}?</DialogTitle>
          <DialogDescription>
            Будет освобождён оставшийся резерв: <b>{toRelease} шт.</b>
            {issued > 0 && <> Уже выданные товары ({issued} шт.) останутся выданными.</>}
          </DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {retryKey && <RetryHint retryKey={retryKey} />}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Не отменять
          </Button>
          <Button variant="destructive" onClick={submit} disabled={busy}>
            {busy && <Loader2Icon className="animate-spin" />}
            Отменить заказ
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
