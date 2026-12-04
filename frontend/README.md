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
- `409` с `deficits` показывается таблицей дефицита в форме заказа и на экране «Склад».
- После каждой мутации (успешной или нет) остатки, заказы и история перезагружаются.
- Mock (`src/api/mock.ts`) повторяет семантику контракта: агрегация дублей SKU,
  атомарность (при ошибке состояние не меняется), детерминированный порядок SKU,
  `409 INSUFFICIENT_STOCK / INVALID_STATE / IDEMPOTENCY_CONFLICT`, `422` для неверного ввода,
  отмена освобождает только оставшийся резерв и сохраняет выданное.
  Начальные данные берутся из `data/products.json`.

## Допущения (контракт их не фиксирует — согласовать с backend)

- `id` заказа может быть числом или строкой.
- Названия операций в истории: `reserve`, `issue`, `cancel` (неизвестные отображаются как есть).
- Выдача больше остатка резерва → mock отвечает `422`.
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
