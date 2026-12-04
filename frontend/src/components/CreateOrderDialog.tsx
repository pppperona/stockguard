import { useMemo, useState } from 'react'
import { AlertTriangleIcon, CheckCircle2Icon, Loader2Icon, PlusIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { executeOperation } from '@/api/operations'
import { ApiError, errorMessage, type Deficit, type ItemsBody, type Order } from '@/api'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { useIdempotentAction } from '@/hooks/useIdempotentAction'
import { formatMoney, shortId } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useStock } from '@/store/stock'

interface Line {
  uid: number
  sku: string | null
  quantity: string
}

let uidSeq = 0
const newLine = (): Line => ({ uid: ++uidSeq, sku: null, quantity: '1' })

const parseQty = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN)

export function CreateOrderDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated?: (order: Order) => void
}) {
  const { products, productBySku, refresh, recordDeficits } = useStock()
  const [lines, setLines] = useState<Line[]>(() => [newLine()])
  const [deficits, setDeficits] = useState<Deficit[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const { run, busy, retryKey } = useIdempotentAction((body: ItemsBody, key) =>
    executeOperation('reserve', undefined, body, key),
  )

  const reset = () => {
    setLines([newLine()])
    setDeficits(null)
    setError(null)
  }

  const items = useMemo(
    () =>
      lines
        .filter((l) => l.sku)
        .map((l) => ({ sku: l.sku as string, quantity: parseQty(l.quantity) })),
    [lines],
  )
  const invalidQty = items.some((i) => !Number.isInteger(i.quantity) || i.quantity <= 0)

  // Предпросмотр с агрегацией дублей — так же, как это сделает backend.
  const summary = useMemo(() => {
    const agg = new Map<string, number>()
    for (const i of items) if (i.quantity > 0) agg.set(i.sku, (agg.get(i.sku) ?? 0) + i.quantity)
    return [...agg.entries()].map(([sku, qty]) => {
      const p = productBySku(sku)
      const available = p?.available ?? 0
      return { sku, name: p?.name ?? sku, qty, available, price: p?.price ?? 0, short: Math.max(qty - available, 0) }
    })
  }, [items, productBySku])

  const total = summary.reduce((s, r) => s + r.qty * r.price, 0)
  const expectedShortage = summary.some((r) => r.short > 0)
  const hasDuplicates = new Set(items.map((i) => i.sku)).size < items.length

  const update = (uid: number, patch: Partial<Line>) => {
    setLines((ls) => ls.map((l) => (l.uid === uid ? { ...l, ...patch } : l)))
    setDeficits(null)
    setError(null)
  }

  const submit = async () => {
    setDeficits(null)
    setError(null)
    try {
      const order = await run({ items })
      toast.success(`Заказ №${shortId(order.id)} создан`, { description: `Зарезервировано на ${formatMoney(order.total)}` })
      onCreated?.(order)
      onOpenChange(false)
    } catch (err) {
      if (err instanceof ApiError && err.isInsufficientStock) {
        setDeficits(err.deficits)
        recordDeficits(err.deficits)
      } else {
        setError(errorMessage(err))
      }
    } finally {
      void refresh()
    }
  }

  const productItems = products.map((p) => ({ value: p.sku, label: `${p.sku} · ${p.name}` }))

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o)
      }}
      onOpenChangeComplete={(o) => {
        // Сбрасываем форму после завершения анимации закрытия — без мигания.
        if (!o) reset()
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Новый заказ</DialogTitle>
          <DialogDescription>
            Товары резервируются атомарно: либо весь заказ, либо ничего. Повторы одного SKU объединяются.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_7rem_6rem_2rem] gap-2 px-0.5 text-xs font-medium text-muted-foreground">
            <span>Товар</span>
            <span>Количество</span>
            <span className="text-right">Доступно</span>
            <span />
          </div>
          {lines.map((line) => {
            const p = line.sku ? productBySku(line.sku) : undefined
            const qty = parseQty(line.quantity)
            const badQty = (line.quantity !== '' || line.sku !== null) && (!Number.isInteger(qty) || qty <= 0)
            const lineNo = lines.indexOf(line) + 1
            return (
              <div key={line.uid} className="grid grid-cols-[1fr_7rem_6rem_2rem] items-center gap-x-2 gap-y-1">
                <Select items={productItems} value={line.sku} onValueChange={(v) => update(line.uid, { sku: v as string | null })}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Выберите товар" />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((prod) => (
                      <SelectItem key={prod.sku} value={prod.sku}>
                        <span className="font-mono text-xs text-muted-foreground">{prod.sku}</span>
                        {prod.name}
                        <span className="ml-auto pl-3 text-xs text-muted-foreground">дост. {prod.available}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  inputMode="numeric"
                  value={line.quantity}
                  aria-label={`Количество, строка ${lineNo}`}
                  aria-invalid={badQty || undefined}
                  onChange={(e) => update(line.uid, { quantity: e.target.value })}
                />
                <span
                  className={cn(
                    'text-right text-sm tabular-nums',
                    p && p.available === 0 ? 'text-destructive' : 'text-muted-foreground',
                  )}
                >
                  {p ? p.available : '—'}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Удалить строку"
                  disabled={lines.length === 1}
                  onClick={() => setLines((ls) => ls.filter((l) => l.uid !== line.uid))}
                >
                  <Trash2Icon />
                </Button>
                {badQty && (
                  <FieldHint className="col-start-2 col-span-3">
                    Строка {lineNo}, «Количество»: введите целое число больше 0
                  </FieldHint>
                )}
              </div>
            )
          })}
          <Button variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, newLine()])}>
            <PlusIcon /> Добавить позицию
          </Button>
        </div>

        {summary.length > 0 && (
          <>
            <Separator />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Итог к резервированию{hasDuplicates && ' (дубли объединены)'}</span>
                <span>Проверка остатков</span>
              </div>
              {summary.map((r) => (
                <div key={r.sku} className="flex items-center justify-between text-sm">
                  <span>
                    <span className="font-mono text-xs text-muted-foreground">{r.sku}</span> {r.name} ×{' '}
                    <span className="font-medium tabular-nums">{r.qty}</span>
                  </span>
                  {r.short > 0 ? (
                    <span className="flex items-center gap-1 text-xs font-medium text-destructive">
                      <AlertTriangleIcon className="size-3.5" /> не хватает {r.short}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-xs text-emerald-600">
                      <CheckCircle2Icon className="size-3.5" /> в наличии
                    </span>
                  )}
                </div>
              ))}
              <div className="flex justify-between pt-1 text-sm font-semibold">
                <span>Сумма</span>
                <span className="tabular-nums">{formatMoney(total)}</span>
              </div>
            </div>
          </>
        )}

        {deficits && <DeficitAlert deficits={deficits} />}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {retryKey && <RetryHint retryKey={retryKey} />}

        <DialogFooter>
          {expectedShortage && !deficits && (
            <span className="mr-auto self-center text-xs text-amber-600">
              По текущим данным товара может не хватить — сервер проверит атомарно.
            </span>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button onClick={submit} disabled={busy || items.length === 0 || invalidQty}>
            {busy && <Loader2Icon className="animate-spin" />}
            Зарезервировать
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
