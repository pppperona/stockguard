# Журнал сбоя: режим A, SEQ3, расписание YX

- ожидаемый итог (эталон): `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:201`
- фактический итог: `F1=2/2 N1=5/15 P1=3/2 | X1:201 X2:201 X3:201 Y1:201 Y2:201`
- ближайший допустимый порядок эталона: `Y1 → Y2 → X1 → X2 → X3` (проверено порядков: 1)
- дефицит: 10; резерв<0: 0; повторных эффектов: 3 (10 ед.)
- ключи идемпотентности: `A-SEQ3-YX-097ca129-*`

## Расхождения с эталоном

- ответ X1: ожидалось (409, '[{"available":2,"requested":4,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}')
- ответ X2: ожидалось (409, '[{"available":2,"requested":4,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}')
- склад (physical, reserved): ожидалось {'N1': (5, 4), 'P1': (3, 0), 'F1': (2, 1)}, получено {'N1': (5, 15), 'P1': (3, 2), 'F1': (2, 2)}
- заказ X: ожидалось None, получено {"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}
- число заказов: ожидалось 2, получено 5

## Нарушения инвариантов

- N1: reserved 15 > physical 5

## Остатки (physical, reserved)

| SKU | ожидалось | факт |
|---|---|---|
| F1 | (2, 1) | (2, 2) |
| N1 | (5, 4) | (5, 15) |
| P1 | (3, 0) | (3, 2) |

## Порядок чтений и записей

| t, мс | сеанс | действие | объект | значение |
|---|---|---|---|---|
| 0.388 | Y | read | F1 | physical=2 (reserved ignored) |
| 0.391 | Y | read | N1 | physical=5 (reserved ignored) |
| 0.404 | Y | write | F1 | reserved += 1 -> 1 (order 1) |
| 0.407 | Y | write | N1 | reserved += 3 -> 3 (order 1) |
| 0.463 | Y | read | F1 | physical=2 (reserved ignored) |
| 0.465 | Y | read | N1 | physical=5 (reserved ignored) |
| 0.474 | Y | write | F1 | reserved += 1 -> 2 (order 2) |
| 0.476 | Y | write | N1 | reserved += 3 -> 6 (order 2) |
| 0.999 | X | read | N1 | physical=5 (reserved ignored) |
| 1.004 | X | read | P1 | physical=3 (reserved ignored) |
| 1.019 | X | write | N1 | reserved += 4 -> 10 (order 3) |
| 1.022 | X | write | P1 | reserved += 1 -> 1 (order 3) |
| 1.089 | X | read | N1 | physical=5 (reserved ignored) |
| 1.091 | X | read | P1 | physical=3 (reserved ignored) |
| 1.1 | X | write | N1 | reserved += 4 -> 14 (order 4) |
| 1.103 | X | write | P1 | reserved += 1 -> 2 (order 4) |
| 1.168 | X | read | N1 | physical=5 (reserved ignored) |
| 1.18 | X | write | N1 | reserved += 1 -> 15 (order 5) |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| Y | Y1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 0.369 | 0.441 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "F1", "unit_price": 600}, {"issued": 0, "quantity": 3, "reserved": 3, "sku": "N…` |
| Y | Y2 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 0.454 | 0.499 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "F1", "unit_price": 600}, {"issued": 0, "quantity": 3, "reserved": 3, "sku": "N…` |
| X | X1 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.882 | 1.066 | 201 | `{"id": 3, "items": [{"issued": 0, "quantity": 4, "reserved": 4, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |
| X | X2 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 1.079 | 1.142 | 201 | `{"id": 4, "items": [{"issued": 0, "quantity": 4, "reserved": 4, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |
| X | X3 create [{"quantity": 1, "sku": "N1"}] | 1.154 | 1.208 | 201 | `{"id": 5, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "N1", "unit_price": 1200}], "status": "reserved", "total": 1200}` |

Повторить: `python experiments/run_experiments.py --modes A --sequences SEQ3 --schedules YX`
