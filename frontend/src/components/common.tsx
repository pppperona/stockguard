import { AlertTriangleIcon, RotateCwIcon } from 'lucide-react'
import type { Deficit, OrderStatus } from '@/api'
import { useOperations } from '@/api/operations'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { STATUS_LABEL } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useStock } from '@/store/stock'

const STATUS_STYLE: Record<OrderStatus, string> = {
  reserved: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300',
  partially_issued: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  issued: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  cancelled: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-500/15 dark:text-zinc-400',
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge variant="secondary" className={cn('font-medium', STATUS_STYLE[status])}>
      {STATUS_LABEL[status]}
    </Badge>
  )
}

/** Полоса: доступно (зелёный) + в резерве (синий) из физического остатка. */
export function StockBar({ physical, reserved }: { physical: number; reserved: number }) {
  const available = Math.max(physical - reserved, 0)
  const pct = (v: number) => (physical > 0 ? (v / physical) * 100 : 0)
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      <div className="bg-emerald-500" style={{ width: `${pct(available)}%` }} />
      <div className="bg-sky-500" style={{ width: `${pct(reserved)}%` }} />
    </div>
  )
}

export function DeficitTable({
  deficits,
  availableLabel = 'Доступно',
}: {
  deficits: Deficit[]
  availableLabel?: string
}) {
  const { productBySku } = useStock()
  return (
    <div className="mt-2 overflow-hidden rounded-md border border-destructive/20">
      <table className="w-full text-xs">
        <thead className="bg-destructive/5 text-left text-muted-foreground">
          <tr>
            <th className="px-2 py-1.5 font-medium">Товар</th>
            <th className="px-2 py-1.5 text-right font-medium">Запрошено</th>
            <th className="px-2 py-1.5 text-right font-medium">{availableLabel}</th>
            <th className="px-2 py-1.5 text-right font-medium">Не хватает</th>
          </tr>
        </thead>
        <tbody>
          {deficits.map((d) => (
            <tr key={d.sku} className="border-t border-destructive/10">
              <td className="px-2 py-1.5">
                <span className="font-mono text-muted-foreground">{d.sku}</span>{' '}
                <span className="text-foreground">{productBySku(d.sku)?.name}</span>
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">{d.requested}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{d.available}</td>
              <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-destructive">
                −{d.shortage}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function DeficitAlert({
  deficits,
  title = 'Недостаточно товара — заказ не создан',
  description = 'Резерв не выполнен целиком: остатки не изменились. Уменьшите количество или уберите позиции.',
  availableLabel,
}: {
  deficits: Deficit[]
  title?: string
  description?: string
  availableLabel?: string
}) {
  return (
    <Alert variant="destructive">
      <AlertTriangleIcon />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {description}
        <DeficitTable deficits={deficits} availableLabel={availableLabel} />
      </AlertDescription>
    </Alert>
  )
}

/** Текст под полем: что именно исправить. */
export function FieldHint({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn('text-xs text-destructive', className)}>{children}</p>
}

/** Подсказка после неопределённого исхода (сеть / потерянный ответ): повтор уйдёт с тем же ключом. */
export function RetryHint({ retryKey }: { retryKey: string }) {
  const label = useOperations().find((r) => r.key === retryKey)?.label
  return (
    <Alert className="border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
      <RotateCwIcon />
      <AlertTitle>Ответ не получен — исход неизвестен</AlertTitle>
      <AlertDescription className="text-amber-900/80 dark:text-amber-200/80">
        Нажмите кнопку ещё раз: запрос уйдёт с тем же ключом{' '}
        <span className="font-mono font-semibold">{label ?? retryKey.slice(0, 8)}</span>. Сервер вернёт прежний
        результат и не изменит склад повторно. Если изменить состав — сервер сообщит о конфликте ключа.
      </AlertDescription>
    </Alert>
  )
}

export function Empty({ icon, title, hint }: { icon: React.ReactNode; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        {icon}
      </div>
      <div className="text-sm font-medium">{title}</div>
      {hint && <div className="max-w-sm text-xs text-muted-foreground">{hint}</div>}
    </div>
  )
}
