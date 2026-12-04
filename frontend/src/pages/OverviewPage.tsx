import { AlertTriangleIcon, BoxesIcon, ClipboardListIcon, LockIcon, PackageIcon, XIcon } from 'lucide-react'
import { DeficitTable, StockBar } from '@/components/common'
import { ReserveReconciliation } from '@/components/ReserveReconciliation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDateTime, formatMoney, isActive } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useStock } from '@/store/stock'

function Kpi({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string
  value: React.ReactNode
  hint?: string
  icon: React.ReactNode
  tone?: 'warn'
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <div className={cn('text-2xl font-semibold tracking-tight tabular-nums', tone === 'warn' && 'text-destructive')}>{value}</div>
        <CardAction className="text-muted-foreground [&_svg]:size-4">{icon}</CardAction>
      </CardHeader>
      {hint && <CardContent className="text-xs text-muted-foreground">{hint}</CardContent>}
    </Card>
  )
}

export function OverviewPage() {
  const { products, orders, loading, deficitEvents, clearDeficits } = useStock()

  const physical = products.reduce((s, p) => s + p.physical, 0)
  const reserved = products.reduce((s, p) => s + p.reserved, 0)
  const available = products.reduce((s, p) => s + p.available, 0)
  const active = orders.filter((o) => isActive(o.status))
  const outOfStock = products.filter((p) => p.available <= 0)
  const reservedValue = products.reduce((s, p) => s + p.reserved * p.price, 0)

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="На складе" value={loading ? '…' : physical} hint={`${products.length} SKU`} icon={<BoxesIcon />} />
        <Kpi label="В резерве" value={loading ? '…' : reserved} hint={formatMoney(reservedValue)} icon={<LockIcon />} />
        <Kpi
          label="Доступно к заказу"
          value={loading ? '…' : available}
          hint={outOfStock.length ? `${outOfStock.length} SKU закончились` : 'Все позиции в наличии'}
          icon={<PackageIcon />}
          tone={outOfStock.length ? 'warn' : undefined}
        />
        <Kpi
          label="Активные заказы"
          value={loading ? '…' : active.length}
          hint={`всего ${orders.length}`}
          icon={<ClipboardListIcon />}
        />
      </div>

      {deficitEvents.length > 0 && (
        <Card className="ring-destructive/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangleIcon className="size-4" /> Дефицит: отклонённые резервирования
            </CardTitle>
            <CardDescription>Заказы, которые не удалось создать из-за нехватки товара (эта сессия)</CardDescription>
            <CardAction>
              <Button variant="ghost" size="icon-sm" aria-label="Скрыть" onClick={clearDeficits}>
                <XIcon />
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-3">
            {deficitEvents.map((e) => (
              <div key={e.at}>
                <div className="text-xs text-muted-foreground">{formatDateTime(e.at)}</div>
                <DeficitTable deficits={e.deficits} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Остатки товаров</CardTitle>
          <CardDescription>Доступно = физический остаток − резерв</CardDescription>
          <CardAction className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-emerald-500" /> доступно
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-sky-500" /> в резерве
            </span>
          </CardAction>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">SKU</TableHead>
                <TableHead>Товар</TableHead>
                <TableHead className="text-right">Цена</TableHead>
                <TableHead className="text-right">Склад</TableHead>
                <TableHead className="text-right">Резерв</TableHead>
                <TableHead className="text-right">Доступно</TableHead>
                <TableHead className="w-48 pr-4">Загрузка</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading &&
                Array.from({ length: 3 }, (_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={7} className="px-4">
                      <Skeleton className="h-5 w-full" />
                    </TableCell>
                  </TableRow>
                ))}
              {products.map((p) => (
                <TableRow key={p.sku}>
                  <TableCell className="pl-4 font-mono text-xs text-muted-foreground">{p.sku}</TableCell>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(p.price)}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.physical}</TableCell>
                  <TableCell className="text-right tabular-nums text-sky-700 dark:text-sky-400">{p.reserved}</TableCell>
                  <TableCell className="text-right">
                    {p.available <= 0 ? (
                      <Badge variant="destructive">нет в наличии</Badge>
                    ) : (
                      <span
                        className={cn(
                          'font-semibold tabular-nums',
                          p.available <= 1 ? 'text-amber-600' : 'text-emerald-700 dark:text-emerald-400',
                        )}
                      >
                        {p.available}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="pr-4">
                    <StockBar physical={p.physical} reserved={p.reserved} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <ReserveReconciliation />
    </div>
  )
}
