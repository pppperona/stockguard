// Журнал изменяющих запросов этого браузера (ID операции = Idempotency-Key).
// Нужен для проверок жюри: «повторите операцию E1», «потеря ответа и повтор с тем же ключом».
// Все мутации интерфейса идут через executeOperation().

import { useSyncExternalStore } from 'react'
import { api } from './index'
import { ApiError, NetworkError, errorMessage } from './errors'
import type { ItemsBody, Order, OrderId } from './types'

export type OperationKind = 'reserve' | 'issue' | 'cancel'
export type OperationStatus = 'pending' | 'ok' | 'lost' | 'error'

export interface OperationRecord {
  /** Idempotency-Key, отправляемый на сервер */
  key: string
  /** Короткий ID для людей: E1, E2, ... (один ключ — один ID) */
  label: string
  kind: OperationKind
  /** Заказ, к которому относится операция (для reserve — известен после ответа) */
  orderId?: OrderId
  body: ItemsBody | null
  status: OperationStatus
  message?: string
  createdAt: string
  /** Сколько раз запрос отправлялся с этим ключом */
  attempts: number
}

interface OpsState {
  seq: number
  records: OperationRecord[]
  lostArmed: boolean
}

const STORAGE_KEY = 'stockguard.operations.v1'

function load(): OpsState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...(JSON.parse(raw) as OpsState), lostArmed: false }
  } catch {
    /* ignore */
  }
  return { seq: 0, records: [], lostArmed: false }
}

let ops: OpsState = load()
const listeners = new Set<() => void>()

function commit(next: OpsState) {
  ops = next
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ seq: ops.seq, records: ops.records }))
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Журнал общий для вкладок: перед изменением перечитываем его, а чужие записи подхватываем по событию storage. */
function latest(): OpsState {
  return { ...load(), lostArmed: ops.lostArmed }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY) return
    ops = latest()
    listeners.forEach((l) => l())
  })
}

export function useOperations(): OperationRecord[] {
  return useSyncExternalStore(subscribe, () => ops.records)
}

export function useLostResponseArmed(): boolean {
  return useSyncExternalStore(subscribe, () => ops.lostArmed)
}

/** Включает имитацию: следующий успешный ответ сервера будет «потерян» клиентом. */
export function setLostResponseArmed(armed: boolean) {
  commit({ ...ops, lostArmed: armed })
}

export function operationLabel(key: string | null | undefined): string | undefined {
  return key ? ops.records.find((r) => r.key === key)?.label : undefined
}

export function clearOperations() {
  commit({ seq: 0, records: [], lostArmed: ops.lostArmed })
}

function upsert(key: string, patch: Partial<OperationRecord>, init?: Omit<OperationRecord, 'label' | 'attempts'>) {
  ops = latest()
  const existing = ops.records.find((r) => r.key === key)
  if (existing) {
    commit({ ...ops, records: ops.records.map((r) => (r.key === key ? { ...r, ...patch } : r)) })
  } else if (init) {
    const seq = ops.seq + 1
    commit({ ...ops, seq, records: [{ ...init, ...patch, label: `E${seq}`, attempts: 0 }, ...ops.records] })
  }
}

async function send(kind: OperationKind, orderId: OrderId | undefined, body: ItemsBody | null, key: string) {
  switch (kind) {
    case 'reserve':
      return api.createOrder(body!, key)
    case 'issue':
      return api.issueOrder(orderId!, body!, key)
    case 'cancel':
      return api.cancelOrder(orderId!, key)
  }
}

/**
 * Выполняет изменяющий запрос и записывает его в журнал операций.
 * Если включена имитация, запрос доходит до сервера, но клиент «теряет» ответ
 * и получает NetworkError — повтор с тем же ключом должен вернуть тот же результат.
 */
export async function executeOperation(
  kind: OperationKind,
  orderId: OrderId | undefined,
  body: ItemsBody | null,
  key: string,
): Promise<Order> {
  upsert(key, {}, { key, kind, orderId, body, status: 'pending', createdAt: new Date().toISOString() })
  const attempts = (latest().records.find((r) => r.key === key)?.attempts ?? 0) + 1
  upsert(key, { attempts, status: 'pending', body })
  try {
    const order = await send(kind, orderId, body, key)
    if (ops.lostArmed) {
      commit({ ...ops, lostArmed: false })
      // orderId намеренно не сохраняем: клиент ответа «не видел» и узнает id только при повторе.
      upsert(key, { status: 'lost', message: 'Сервер выполнил запрос, но ответ «потерян» (имитация)' })
      throw new NetworkError('Ответ сервера потерян (имитация)')
    }
    upsert(key, { status: 'ok', orderId: order.id, message: undefined })
    return order
  } catch (err) {
    if (err instanceof NetworkError) {
      if (ops.records.find((r) => r.key === key)?.status !== 'lost')
        upsert(key, { status: 'lost', message: err.message })
    } else {
      upsert(key, { status: 'error', message: err instanceof ApiError ? errorMessage(err) : String(err) })
    }
    throw err
  }
}

/** Повторяет ранее отправленную операцию с ТЕМ ЖЕ ключом и телом. */
export function repeatOperation(rec: OperationRecord): Promise<Order> {
  return executeOperation(rec.kind, rec.kind === 'reserve' ? undefined : rec.orderId, rec.body, rec.key)
}
