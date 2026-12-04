# Журнал сбоя: режим A, SEQ2, расписание SIG

- ожидаемый итог (эталон): `F1=2/0 N1=5/3 P1=3/2 | X1:201 Y1:409`
- фактический итог: `F1=2/1 N1=5/3 P1=3/4 | X1:201 Y1:201`
- ближайший допустимый порядок эталона: `X1 → Y1` (проверено порядков: 2)
- дефицит: 1; резерв<0: 0; повторных эффектов: 0 (0 ед.)
- ключи идемпотентности: `A-SEQ2-SIG-80cb5f36-*`

## Расхождения с эталоном

- ответ Y1: ожидалось (409, '[{"available":1,"requested":2,"shortage":1,"sku":"P1"}]'), получено (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"P1":{"issued":0,"quantity":2,"reserved":2,"unit_price":800}},"status":"reserved","total":2200}')
- склад (physical, reserved): ожидалось {'N1': (5, 3), 'P1': (3, 2), 'F1': (2, 0)}, получено {'N1': (5, 3), 'P1': (3, 4), 'F1': (2, 1)}
- заказ Y: ожидалось None, получено {"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"P1":{"issued":0,"quantity":2,"reserved":2,"unit_price":800}},"status":"reserved","total":2200}
- число заказов: ожидалось 1, получено 2

## Нарушения инвариантов

- P1: reserved 4 > physical 3

## Остатки (physical, reserved)

| SKU | ожидалось | факт |
|---|---|---|
| F1 | (2, 0) | (2, 1) |
| N1 | (5, 3) | (5, 3) |
| P1 | (3, 2) | (3, 4) |

## Порядок чтений и записей

| t, мс | сеанс | действие | объект | значение |
|---|---|---|---|---|
| 0.608 | Y | read | F1 | physical=2 (reserved ignored) |
| 0.611 | Y | read | P1 | physical=3 (reserved ignored) |
| 0.625 | Y | write | F1 | reserved += 1 -> 1 (order 1) |
| 0.628 | Y | write | P1 | reserved += 2 -> 2 (order 1) |
| 0.813 | X | read | N1 | physical=5 (reserved ignored) |
| 0.816 | X | read | P1 | physical=3 (reserved ignored) |
| 0.83 | X | write | N1 | reserved += 3 -> 3 (order 2) |
| 0.832 | X | write | P1 | reserved += 2 -> 4 (order 2) |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| Y | Y1 create [{"quantity": 1, "sku": "F1"}, {"quantity": 2, "sku": "P1"}] | 0.589 | 0.675 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "F1", "unit_price": 600}, {"issued": 0, "quantity": 2, "reserved": 2, "sku": "P…` |
| X | X1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 2, "sku": "P1"}] | 0.782 | 0.862 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 3, "reserved": 3, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 2, "reserved": 2, "sku": "…` |

Повторить: `python experiments/run_experiments.py --modes A --sequences SEQ2 --schedules SIG`
