import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { NetworkError } from '@/api'

/**
 * Управляет Idempotency-Key по правилам контракта и кейса:
 *  - новое действие — новый ключ;
 *  - после сетевого сбоя / потери ответа исход неизвестен, поэтому ключ УДЕРЖИВАЕТСЯ
 *    до определённого ответа сервера — даже если менеджер изменил состав.
 *    Тогда сервер вернёт либо исходный результат (то же тело), либо 409 key_conflict
 *    (другое тело) — и не создаст дубль заказа;
 *  - после успеха или окончательного ответа сервера ключ сбрасывается.
 */
export function useIdempotentAction<P, R>(action: (payload: P, key: string) => Promise<R>) {
  const actionRef = useRef(action)
  useLayoutEffect(() => {
    actionRef.current = action
  })
  const pending = useRef<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** Ключ, ожидающий повтора после неопределённого исхода (для отображения в UI). */
  const [retryKey, setRetryKey] = useState<string | null>(null)

  const run = useCallback(async (payload: P): Promise<R> => {
    if (!pending.current) pending.current = crypto.randomUUID()
    const key = pending.current
    setBusy(true)
    try {
      const result = await actionRef.current(payload, key)
      pending.current = null
      setRetryKey(null)
      return result
    } catch (err) {
      if (err instanceof NetworkError) {
        setRetryKey(key)
      } else {
        pending.current = null
        setRetryKey(null)
      }
      throw err
    } finally {
      setBusy(false)
    }
  }, [])

  return { run, busy, retryKey }
}
