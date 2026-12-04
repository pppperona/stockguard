import type { ApiErrorBody, Deficit, ValidationIssue } from './types'

/** Коды ошибок backend (см. backend/app/main.py) и их русские описания. */
const CODE_MESSAGES: Record<string, string> = {
  insufficient_stock: 'Недостаточно товара на складе — заказ не создан',
  insufficient_reserve: 'Нельзя выдать больше, чем осталось в резерве заказа',
  state_conflict: 'Заказ уже выдан или отменён — действие недоступно',
  key_conflict: 'Конфликт ключа идемпотентности: повторите действие заново',
  not_found: 'Заказ не найден',
  unknown_sku: 'Неизвестный товар (SKU)',
  validation_error: 'Неверные данные запроса',
  disabled: 'Сброс демо-данных отключён на сервере (нужен DEMO_MODE=1)',
}

const FIELD_LABELS: Record<string, string> = {
  items: 'позиции',
  sku: 'SKU',
  quantity: 'количество',
  'Idempotency-Key': 'заголовок Idempotency-Key',
  'idempotency-key': 'заголовок Idempotency-Key',
}

/** Типы ошибок Pydantic v2 → русский текст (неизвестные показываем как прислал сервер). */
const ISSUE_TYPES: Record<string, string> = {
  missing: 'обязательное поле',
  greater_than: 'должно быть больше 0',
  less_than_equal: 'слишком большое значение',
  int_type: 'должно быть целым числом',
  int_parsing: 'должно быть целым числом',
  string_too_short: 'не может быть пустым',
  string_type: 'должно быть строкой',
  too_short: 'список не может быть пустым',
  list_type: 'должно быть списком',
}

/** Путь поля из FastAPI, например ["body","items",0,"quantity"] → «позиция 1: количество». */
function describeIssue(issue: ValidationIssue): string {
  const loc = (issue.loc ?? []).filter((p) => p !== 'body' && p !== 'header')
  // ["items", 0, "quantity"] → «позиция 1, количество» (слово «позиции» перед индексом лишнее)
  const parts = loc
    .filter((p, i) => !(p === 'items' && typeof loc[i + 1] === 'number'))
    .map((p) => (typeof p === 'number' ? `позиция ${p + 1}` : (FIELD_LABELS[p] ?? p)))
  const where = parts.length ? parts.join(', ') : 'запрос'
  const msg = (issue.type && ISSUE_TYPES[issue.type]) ?? issue.msg ?? 'неверное значение'
  return `${where}: ${msg}`
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly deficits: Deficit[]
  readonly fieldErrors: string[]

  constructor(status: number, body: ApiErrorBody) {
    const fieldErrors = Array.isArray(body.detail)
      ? body.detail.map(describeIssue)
      : typeof body.detail === 'string'
        ? [body.detail]
        : []
    super(CODE_MESSAGES[body.code] ?? body.message)
    this.name = 'ApiError'
    this.status = status
    this.code = body.code
    this.deficits = body.deficits ?? []
    this.fieldErrors = fieldErrors
  }

  /** 409 с deficits: нехватка на складе (создание) или в резерве (выдача). */
  get hasDeficits(): boolean {
    return this.status === 409 && this.deficits.length > 0
  }

  get isInsufficientStock(): boolean {
    return this.hasDeficits && this.code !== 'insufficient_reserve'
  }

  get isInsufficientReserve(): boolean {
    return this.hasDeficits && this.code === 'insufficient_reserve'
  }
}

/**
 * Приводит тело ошибки к {code, message, deficits, detail}.
 * Поддерживает новый формат backend ({code, message, detail}) и стандартный FastAPI ({detail}).
 */
export function normalizeErrorBody(status: number, data: unknown): ApiErrorBody {
  const raw = (data && typeof data === 'object' ? data : {}) as Partial<ApiErrorBody> & { detail?: unknown }
  const detail = Array.isArray(raw.detail)
    ? (raw.detail as ValidationIssue[])
    : typeof raw.detail === 'string'
      ? raw.detail
      : undefined
  const code = raw.code ?? (status === 422 ? 'validation_error' : `http_${status}`)
  return {
    code,
    message: raw.message ?? (typeof detail === 'string' ? detail : `Ошибка запроса (${status})`),
    deficits: Array.isArray(raw.deficits) ? raw.deficits : [],
    detail,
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
  if (err instanceof ApiError) {
    return err.fieldErrors.length ? `${err.message}: ${err.fieldErrors.join('; ')}` : err.message
  }
  if (err instanceof NetworkError) return `${err.message}. Повторите — операция не выполнится дважды.`
  if (err instanceof Error) return err.message
  return 'Неизвестная ошибка'
}
