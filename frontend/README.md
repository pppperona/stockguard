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

## Запуск всего проекта в Docker (база + backend + фронтенд)

Нужен Docker Desktop. Команды выполняются из **корня репозитория**, где одновременно есть
`docker-compose.yml` (backend) и папка `frontend/`:

```bash
docker compose -f docker-compose.yml -f frontend/docker-compose.frontend.yml up --build
```

- Сайт: http://localhost:8080
- API напрямую (Swagger): http://localhost:8000/docs

Как это устроено: `frontend/Dockerfile` собирает Vite в режиме `http`, nginx (`frontend/nginx.conf`)
раздаёт сайт и проксирует `/api/*` в сервис `backend:8000`. Контекст сборки — корень репозитория,
потому что фронтенд берёт `data/products.json`. Остановить: `docker compose ... down`;
сбросить базу: `docker compose ... down -v`.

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

## Проверки жюри (кейс BusinessTech)

| Требование | Где в интерфейсе |
|---|---|
| Повтор операции с тем же ID (E1) не меняет склад | Карточка заказа → «Запросы по заказу» → «Повторить E1»; История → «Запросы этого браузера» |
| Потеря ответа и повтор с тем же ключом | Боковая панель → «Потерять следующий ответ», затем снова нажать кнопку действия: тот же заказ, без дубля |
| Другой состав с тем же ключом → конфликт | После потери ответа изменить состав и отправить: `409 key_conflict` |
| Два менеджера, один склад | Две вкладки/сеанса; данные обновляются каждые 3 с и при возврате на вкладку. Mock пишет под межвкладочной блокировкой (Web Locks) |
| Резерв SKU = сумма активных резервов по заказам | Склад → «Сверка резервов» |
| История одного SKU объясняет конечный остаток | История → вкладка SKU: начальный остаток, каждое изменение и остаток после него |
| Ошибка ввода: какое поле исправить | Текст под полем в формах заказа и выдачи |

ID операции (E1, E2…) — короткое имя ключа идемпотентности; полный ключ виден во всплывающей подсказке.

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
