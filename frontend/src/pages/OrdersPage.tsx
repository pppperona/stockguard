import { useState } from 'react'
import { ChevronRightIcon, ClipboardListIcon } from 'lucide-react'
import type { Order, OrderId, OrderStatus } from '@/api'
import { Empty, StatusBadge } from '@/components/common'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatMoney, shortId, sortOrdersNewestFirst, STATUS_LABEL } from '@/lib/format'
import { useStock } from '@/store/stock'

type Filter = 'all' | OrderStatus

const FILTERS: Filter[] = ['all', 'reserved', 'partially_issued', 'issued', 'cancelled']

const sum = (o: Order, k: 'quantity' | 'issued' | 'reserved') => o.items.reduce((s, i) => s + i[k], 0)

export function OrdersPage({ onOpenOrder }: { onOpenOrder: (id: OrderId) => void }) {
  const { orders, history, productBySku } = useStock()
  const [filter, setFilter] = useState<Filter>('all')

  const count = (f: Filter) => (f === 'all' ? orders.length : orders.filter((o) => o.status === f).length)
  const visible = sortOrdersNewestFirst(orders, history).filter((o) => filter === 'all' || o.status === filter)

  return (
    <div className="space-y-4">
      <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
        <TabsList>
          {FILTERS.map((f) => (
            <TabsTrigger key={f} value={f} className="px-3">
              {f === 'all' ? 'Все' : STATUS_LABEL[f]}
              <span className="ml-1 text-xs text-muted-foreground tabular-nums">{count(f)}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card className="py-0">
        <CardContent className="px-0">
          {visible.length === 0 ? (
            <Empty
              icon={<ClipboardListIcon className="size-5" />}
              title="Заказов нет"
              hint="Создайте заказ кнопкой «Новый заказ» — товары будут зарезервированы."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">№</TableHead>
                  <TableHead>Статус</TableHead>
                  <TableHead>Состав</TableHead>
                  <TableHead className="w-44">Выдача</TableHead>
                  <TableHead className="text-right">Сумма</TableHead>
                  <TableHead className="w-8 pr-4" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((o) => {
                  const q = sum(o, 'quantity')
                  const iss = sum(o, 'issued')
                  const res = sum(o, 'reserved')
                  return (
                    <TableRow key={o.id} className="cursor-pointer" onClick={() => onOpenOrder(o.id)}>
                      <TableCell className="pl-4 font-mono text-xs font-medium" title={String(o.id)}>
                        {shortId(o.id)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={o.status} />
                      </TableCell>
                      <TableCell className="max-w-72 truncate text-muted-foreground">
                        {o.items.map((i) => `${productBySku(i.sku)?.name ?? i.sku} ×${i.quantity}`).join(', ')}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                            <div className="bg-emerald-500" style={{ width: `${(iss / q) * 100}%` }} />
                            <div className="bg-sky-500" style={{ width: `${(res / q) * 100}%` }} />
                          </div>
                          <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">
                            {iss}/{q}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatMoney(o.total)}</TableCell>
                      <TableCell className="pr-4 text-muted-foreground">
                        <ChevronRightIcon className="size-4" />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
