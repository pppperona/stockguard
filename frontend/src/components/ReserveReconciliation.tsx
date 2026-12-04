import { CheckCircle2Icon, XCircleIcon } from 'lucide-react'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { isActive } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useStock } from '@/store/stock'

/**
 * Сверка из обязательного испытания кейса: резерв каждого SKU на складе
 * должен равняться сумме активных резервов по всем заказам.
 */
export function ReserveReconciliation() {
  const { products, orders } = useStock()
  const active = orders.filter((o) => isActive(o.status))

  const rows = products.map((p) => {
    const byOrders = active.reduce(
      (s, o) => s + o.items.filter((i) => i.sku === p.sku).reduce((a, i) => a + i.reserved, 0),
      0,
    )
    const orderCount = active.filter((o) => o.items.some((i) => i.sku === p.sku && i.reserved > 0)).length
    return { sku: p.sku, name: p.name, stock: p.reserved, byOrders, orderCount, ok: p.reserved === byOrders }
  })
  const allOk = rows.every((r) => r.ok)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Сверка резервов</CardTitle>
        <CardDescription>Резерв SKU на складе = сумма активных резервов по заказам</CardDescription>
        <CardAction>
          <span
            className={cn(
              'flex items-center gap-1.5 text-sm font-medium',
              allOk ? 'text-emerald-700' : 'text-destructive',
            )}
          >
            {allOk ? <CheckCircle2Icon className="size-4" /> : <XCircleIcon className="size-4" />}
            {allOk ? 'Всё сходится' : 'Есть расхождение'}
          </span>
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">SKU</TableHead>
              <TableHead>Товар</TableHead>
              <TableHead className="text-right">Резерв на складе</TableHead>
              <TableHead className="text-right">Сумма по заказам</TableHead>
              <TableHead className="text-right">Активных заказов</TableHead>
              <TableHead className="pr-4 text-right">Итог</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.sku}>
                <TableCell className="pl-4 font-mono text-xs text-muted-foreground">{r.sku}</TableCell>
                <TableCell>{r.name}</TableCell>
                <TableCell className="text-right tabular-nums">{r.stock}</TableCell>
                <TableCell className="text-right tabular-nums">{r.byOrders}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{r.orderCount}</TableCell>
                <TableCell className="pr-4 text-right">
                  {r.ok ? (
                    <span className="text-emerald-700">✓ сходится</span>
                  ) : (
                    <span className="font-medium text-destructive">✗ разница {r.stock - r.byOrders}</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
