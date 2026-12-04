# StockGuard — Frontend

Интерфейс менеджера склада: остатки и дефицит, создание заказов с резервированием,
частичная выдача, отмена, история операций.

Стек: React 19 + TypeScript + Vite, Tailwind CSS v4, shadcn/ui (Base UI), lucide-react, sonner.

## Запуск

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
npm run build      # проверка типов + production-сборка
npm run lint
```

## Режимы API

| Переменная | Значение | Описание |
|---|---|---|
| `VITE_API_MODE` | `mock` (по умолчанию) | Встроенный mock backend, состояние в `localStorage` |
| `VITE_API_MODE` | `http` | Реальный backend по `VITE_API_BASE` (по умолчанию `/api`) |
| `VITE_API_PROXY` | `http://localhost:8000` | Куда dev-сервер Vite проксирует `/api` |
| `VITE_DEMO_RESET` | `0` | Показать кнопку сброса демо в режиме `http` (backend с `DEMO_MODE=1`) |

Пример подключения к backend:

```bash
VITE_API_MODE=http VITE_API_PROXY=http://localhost:8000 npm run dev
```

## Соответствие `docs/api-contract.md`

- Типы запросов и ответов — `src/api/types.ts`, один интерфейс `StockGuardApi` для mock и HTTP.
- Все мутации (`POST /orders`, `/issue`, `/cancel`) отправляют заголовок `Idempotency-Key`
  (`src/hooks/useIdempotentAction.ts`): ключ сохраняется при повторе после сетевого сбоя
  и создаётся заново для нового действия или изменённого тела. HTTP-клиент сам повторяет
  запрос при сетевой ошибке с тем же ключом.
- `409 insufficient_stock` с `deficits` — таблица дефицита в форме заказа и на экране «Склад»;
  `409 insufficient_reserve` — таблица «запрошено / в резерве / не хватает» в окне выдачи.
- Ошибки переводятся на русский по `code` (`src/api/errors.ts`). `422` разбирается в обоих форматах:
  `{code: "validation_error", message, detail: [...]}` и стандартный FastAPI `{detail: [...]}` —
  пользователь видит, какое поле неверно.
- Номер заказа: в API всегда полный UUID, в интерфейсе — первые 8 символов (`shortId`).
  Заказы сортируются от новых к старым по `created_at` (если поля нет — по первой операции в истории).
- После каждой мутации (успешной или нет) остатки, заказы и история перезагружаются.
- Mock (`src/api/mock.ts`) повторяет поведение backend: UUID и `created_at` у заказов,
  агрегация дублей SKU, атомарность (при ошибке состояние не меняется), те же коды ошибок
  и формат `422` с `detail`; отмена освобождает только оставшийся резерв и сохраняет выданное.
  Начальные данные берутся из `data/products.json`.

## Согласовано с backend (`feature/backend`)

- `id` заказа — UUID-строка; у заказа есть `created_at`; `GET /orders` — от новых к старым.
- Операции в истории: `reserve`, `issue`, `cancel`.
- Коды ошибок: `insufficient_stock`, `insufficient_reserve`, `state_conflict`, `key_conflict`,
  `not_found`, `unknown_sku`, `validation_error`, `disabled` (403, сброс без `DEMO_MODE=1`).
- Названий товаров нет в заказе — они берутся из `GET /products` по SKU.

## Структура

```
src/
  api/          типы контракта, HTTP-клиент, mock backend, ошибки
  hooks/        useIdempotentAction
  store/        StockProvider — общие данные и refresh
  components/   диалоги заказа, выдачи и отмены, карточка заказа, общие элементы
  components/ui shadcn/ui
  pages/        Склад, Заказы, История
```
