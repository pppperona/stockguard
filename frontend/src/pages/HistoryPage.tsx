import { useState } from 'react'
import { HistoryIcon } from 'lucide-react'
import type { OrderId } from '@/api'
import { Empty } from '@/components/common'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatDateTime, formatDelta, operationLabel, shortId } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useStock } from '@/store/stock'

const OP_STYLE: Record<string, string> = {
  reserve: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300',
  issue: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  cancel: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-500/15 dark:text-zinc-300',
}

function Delta({ v }: { v: number }) {
  return (
    <span
      className={cn(
        'tabular-nums',
        v > 0 && 'text-sky-700 dark:text-sky-400',
        v < 0 && 'text-rose-700 dark:text-rose-400',
        v === 0 && 'text-muted-foreground',
      )}
    >
      {formatDelta(v)}
    </span>
  )
}

export function HistoryPage({ onOpenOrder }: { onOpenOrder: (id: OrderId) => void }) {
  const { history, productBySku } = useStock()
  const [op, setOp] = useState('all')
  const ops = ['all', ...new Set(history.map((h) => h.operation))]
  const rows = [...history].reverse().filter((h) => op === 'all' || h.operation === op)

  return (
    <div className="space-y-4">
      <Tabs value={op} onValueChange={(v) => setOp(v as string)}>
        <TabsList>
          {ops.map((o) => (
            <TabsTrigger key={o} value={o} className="px-3">
              {o === 'all' ? 'Все операции' : operationLabel(o)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card className="py-0">
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <Empty
              icon={<HistoryIcon className="size-5" />}
              title="История пуста"
              hint="Здесь появятся резервирования, выдачи и отмены с изменениями остатков."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Время</TableHead>
                  <TableHead>Операция</TableHead>
                  <TableHead>Заказ</TableHead>
                  <TableHead>Товар</TableHead>
                  <TableHead className="text-right">Δ склад</TableHead>
                  <TableHead className="pr-4 text-right">Δ резерв</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.flatMap((h) =>
                  (h.items.length ? h.items : [null]).map((it, idx) => (
                    <TableRow key={`${h.id}-${idx}`} className={cn(idx > 0 && 'border-t-0')}>
                      <TableCell className="pl-4 text-xs text-muted-foreground">
                        {idx === 0 && formatDateTime(h.created_at)}
                      </TableCell>
                      <TableCell>
                        {idx === 0 && (
                          <Badge variant="secondary" className={OP_STYLE[h.operation]}>
                            {operationLabel(h.operation)}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {idx === 0 && (
                          <button
                            className="font-medium tabular-nums underline-offset-4 hover:underline"
                            onClick={() => onOpenOrder(h.order_id)}
                          >
                            №{shortId(h.order_id)}
                          </button>
                        )}
                      </TableCell>
                      <TableCell>
                        {it ? (
                          <>
                            <span className="font-mono text-xs text-muted-foreground">{it.sku}</span>{' '}
                            {productBySku(it.sku)?.name}
                          </>
                        ) : (
                          <span className="text-muted-foreground">без изменений остатков</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">{it && <Delta v={it.physical_delta} />}</TableCell>
                      <TableCell className="pr-4 text-right">{it && <Delta v={it.reserved_delta} />}</TableCell>
                    </TableRow>
                  )),
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
