# Tests
Owner: participant 3. Pytest integration tests for atomicity, concurrent requests, duplicate keys, partial issue and cancellation. Use independent sessions and reset fixtures.

## Запуск

```bash
python -m pip install -r tests/requirements.txt
python -m pytest tests -v
```

С настоящим backend:

```bash
STOCKGUARD_BASE_URL=http://127.0.0.1:8000 python -m pytest tests -v
```

PowerShell: `$env:STOCKGUARD_BASE_URL="http://127.0.0.1:8000"; python -m pytest tests -v`.

Без `STOCKGUARD_BASE_URL` тесты backend пропускаются (skip) с указанием причины. Если переменная задана, а backend недоступен, тесты падают.

## Состав

| Файл | Что проверяет | Нужен backend |
|---|---|---|
| `test_oracle.py` | независимый эталон: резерв, суммирование SKU, атомарность, 422, ключи, частичная выдача, отмена, история, контрольная гонка с. 17 | нет |
| `test_lab_modes.py` | сам стенд: 4 последовательности × 3 расписания; эталон под блокировкой верен во всех 12 прогонах и даёт числа задания во всех контролях; дефекты A и B обнаруживаются, в том числе по порядку чтений и записей | нет |
| `test_backend_api.py` | настоящий backend (режим C); состав ниже | да |

Что проверяет `test_backend_api.py`:
- reset;
- атомарность, 422;
- конкурентные запросы без перепродажи и deadlock;
- повторы и одновременные дубли ключа, 409 при смене состава или операции;
- частичная и избыточная выдача, отмена, гонка выдачи и отмены;
- согласованность `/history`;
- 6 контрольных прогонов из задания (с. 16–17);
- все 12 прогонов эксперимента.

Каждый тест backend вызывает `POST /api/demo/reset` и использует новые ключи `Idempotency-Key`. Конкурентные запросы идут из разных потоков, у каждого своё HTTP-соединение, а старт синхронизирован общим сигналом (барьером).

Запуск на настоящем backend, 2026-12-04: `feature/backend`, коммит `6e98fa9`, поднят через его `docker-compose.yml`. Результат: **107 passed**, из них 42 теста backend, включая 6 контрольных прогонов и 12 прогонов эксперимента.

Проверка без backend, 2026-12-04:
- локально 65 тестов прошли, 42 теста backend пропущены;
- на контрактной заглушке `experiments/stockguard_lab/reference_server.py` проходят все 42 теста backend;
- при `--impl B` (гоночная версия) 27 из 42 падают;
- `test_lab_modes.py` прошёл 5 запусков подряд без сбоев.
