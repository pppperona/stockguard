import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { NetworkError } from '@/api'

/**
 * Управляет Idempotency-Key по правилам контракта:
 *  - повтор того же действия с тем же телом после сетевого сбоя — тот же ключ;
 *  - новое действие или изменённое тело — новый ключ;
 *  - после успеха или окончательного ответа сервера ключ сбрасывается.
 */
export function useIdempotentAction<P, R>(action: (payload: P, key: string) => Promise<R>) {
  const actionRef = useRef(action)
  useLayoutEffect(() => {
    actionRef.current = action
  })
  const pending = useRef<{ key: string; fingerprint: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const run = useCallback(async (payload: P): Promise<R> => {
    const fingerprint = JSON.stringify(payload)
    if (!pending.current || pending.current.fingerprint !== fingerprint) {
      pending.current = { key: crypto.randomUUID(), fingerprint }
    }
    setBusy(true)
    try {
      const result = await actionRef.current(payload, pending.current.key)
      pending.current = null
      return result
    } catch (err) {
      // Ключ сохраняем только при неопределённом исходе (сеть), чтобы повтор был безопасным.
      if (!(err instanceof NetworkError)) pending.current = null
      throw err
    } finally {
      setBusy(false)
    }
  }, [])

  return { run, busy }
}
