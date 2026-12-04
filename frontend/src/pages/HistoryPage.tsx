import { useMemo, useState } from 'react'
import { HistoryIcon } from 'lucide-react'
import type { HistoryEntry, OrderId, Product } from '@/api'
import { Empty } from '@/components/common'
import { OperationsList } from '@/components/OperationsList'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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

interface Balance {
  physical: number
  reserved: number
}

/**
 * Остатки после каждой операции. Считаем назад от текущего состояния склада:
 * история содержит все изменения с начального (чистого) склада.
 */
function computeBalances(history: HistoryEntry[], products: Product[]) {
  const cur = new Map(products.map((p) => [p.sku, { physical: p.physical, reserved: p.reserved }]))
  const after = new Map<string, Balance>()
  for (let i = history.length - 1; i >= 0; i--) {
    const h = history[i]
    for (const it of h.items) {
      const c = cur.get(it.sku) ?? { physical: 0, reserved: 0 }
      after.set(`${h.id}|${it.sku}`, { ...c })
      cur.set(it.sku, { physical: c.physical - it.physical_delta, reserved: c.reserved - it.reserved_delta })
    }
  }
  return { after, initial: cur }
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

function BalanceCells({ b }: { b?: Balance }) {
  if (!b) return <TableCell colSpan={3} />
  return (
    <>
      <TableCell className="border-l text-right font-medium tabular-nums">{b.physical}</TableCell>
      <TableCell className="text-right tabular-nums text-sky-700 dark:text-sky-400">{b.reserved}</TableCell>
      <TableCell className="pr-4 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
        {b.physical - b.reserved}
      </TableCell>
    </>
  )
}

export function HistoryPage({ onOpenOrder }: { onOpenOrder: (id: OrderId) => void }) {
  const { history, products, productBySku } = useStock()
  const [op, setOp] = useState('all')
  const [sku, setSku] = useState('all')

  const { after, initial } = useMemo(() => computeBalances(history, products), [history, products])
  const ops = ['all', ...new Set(history.map((h) => h.operation))]

  const rows = [...history]
    .reverse()
    .filter((h) => op === 'all' || h.operation === op)
    .map((h) => ({ h, items: sku === 'all' ? h.items : h.items.filter((it) => it.sku === sku) }))
    .filter((r) => sku === 'all' || r.items.length > 0)

  const selected = sku === 'all' ? undefined : productBySku(sku)
  const start = sku === 'all' ? undefined : initial.get(sku)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={sku} onValueChange={(v) => setSku(v as string)}>
          <TabsList>
            <TabsTrigger value="all" className="px-3">
              Все SKU
            </TabsTrigger>
            {products.map((p) => (
              <TabsTrigger key={p.sku} value={p.sku} className="px-3">
                <span className="font-mono text-xs">{p.sku}</span> {p.name}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Tabs value={op} onValueChange={(v) => setOp(v as string)}>
          <TabsList>
            {ops.map((o) => (
              <TabsTrigger key={o} value={o} className="px-3">
                {o === 'all' ? 'Все операции' : operationLabel(o)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {selected && start && (
        <Card size="sm">
          <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
            <span className="font-medium">
              <span className="font-mono text-muted-foreground">{selected.sku}</span> {selected.name}
            </span>
            <span>
              Начало: склад <b className="tabular-nums">{start.physical}</b>, резерв{' '}
              <b className="tabular-nums">{start.reserved}</b>
            </span>
            <span>→</span>
            <span>
              Сейчас: склад <b className="tabular-nums">{selected.physical}</b>, резерв{' '}
              <b className="tabular-nums">{selected.reserved}</b>, доступно{' '}
              <b className="tabular-nums text-emerald-700">{selected.available}</b>
            </span>
            <span className="text-xs text-muted-foreground">Каждая строка ниже объясняет одно изменение.</span>
          </CardContent>
        </Card>
      )}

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
                  <TableHead className="text-right">Δ резерв</TableHead>
                  <TableHead className="border-l text-right">Склад после</TableHead>
                  <TableHead className="text-right">Резерв после</TableHead>
                  <TableHead className="pr-4 text-right">Доступно после</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.flatMap(({ h, items }) =>
                  (items.length ? items : [null]).map((it, idx) => (
                    <TableRow key={`${h.id}-${idx}`}>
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
                            className="font-mono text-xs font-medium underline-offset-4 hover:underline"
                            title={String(h.order_id)}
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
                      <TableCell className="text-right">{it && <Delta v={it.reserved_delta} />}</TableCell>
                      <BalanceCells b={it ? after.get(`${h.id}|${it.sku}`) : undefined} />
                    </TableRow>
                  )),
                )}
                {start && (
                  <TableRow className="bg-muted/40">
                    <TableCell colSpan={6} className="pl-4 text-xs text-muted-foreground">
                      Начальный остаток (чистый склад)
                    </TableCell>
                    <BalanceCells b={start} />
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Запросы этого браузера</CardTitle>
          <CardDescription>
            ID операции (E1, E2…) — ключ идемпотентности запроса. «Повторить» отправляет тот же запрос с тем же
            ключом: сервер возвращает сохранённый ответ, склад не меняется.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OperationsList />
        </CardContent>
      </Card>
    </div>
  )
}
