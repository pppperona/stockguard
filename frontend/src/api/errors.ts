import type { ApiErrorBody, Deficit } from './types'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly deficits: Deficit[]

  constructor(status: number, body: ApiErrorBody) {
    super(body.message)
    this.name = 'ApiError'
    this.status = status
    this.code = body.code
    this.deficits = body.deficits ?? []
  }

  get isInsufficientStock(): boolean {
    return this.status === 409 && this.deficits.length > 0
  }
}

/** Сеть недоступна / нет ответа — запрос можно безопасно повторить с тем же Idempotency-Key. */
export class NetworkError extends Error {
  constructor(message = 'Сервер недоступен') {
    super(message)
    this.name = 'NetworkError'
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof NetworkError) return `${err.message}. Повторите — операция не выполнится дважды.`
  if (err instanceof Error) return err.message
  return 'Неизвестная ошибка'
}
