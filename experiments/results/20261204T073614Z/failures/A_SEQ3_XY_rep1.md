# Журнал сбоя: режим A, SEQ3, расписание XY

- ожидаемый итог (эталон): `F1=2/0 N1=5/4 P1=3/1 | X1:201 X2:201 X3:409 Y1:409 Y2:409`
- фактический итог: `F1=2/2 N1=5/15 P1=3/2 | X1:201 X2:201 X3:201 Y1:201 Y2:201`
- ближайший допустимый порядок эталона: `X1 → X2 → X3 → Y1 → Y2` (проверено порядков: 1)
- дефицит: 10; резерв<0: 0; повторных эффектов: 3 (10 ед.)
- ключи идемпотентности: `A-SEQ3-XY-0de18e19-*`

## Расхождения с эталоном

- ответ X3: ожидалось (409,), получено (201, '{"items":{"N1":{"issued":0,"quantity":1,"reserved":1,"unit_price":1200}},"status":"reserved","total":1200}')
- ответ Y1: ожидалось (409, '[{"available":1,"requested":3,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"N1":{"issued":0,"quantity":3,"reserved":3,"unit_price":1200}},"status":"reserved","total":4200}')
- ответ Y2: ожидалось (409, '[{"available":1,"requested":3,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"N1":{"issued":0,"quantity":3,"reserved":3,"unit_price":1200}},"status":"reserved","total":4200}')
- склад (physical, reserved): ожидалось {'N1': (5, 4), 'P1': (3, 1), 'F1': (2, 0)}, получено {'N1': (5, 15), 'P1': (3, 2), 'F1': (2, 2)}
- заказ Xc: ожидалось None, получено {"items":{"N1":{"issued":0,"quantity":1,"reserved":1,"unit_price":1200}},"status":"reserved","total":1200}
- заказ Y: ожидалось None, получено {"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"N1":{"issued":0,"quantity":3,"reserved":3,"unit_price":1200}},"status":"reserved","total":4200}
- число заказов: ожидалось 1, получено 5

## Нарушения инвариантов

- N1: reserved 15 > physical 5

## Остатки (physical, reserved)

| SKU | ожидалось | факт |
|---|---|---|
| F1 | (2, 0) | (2, 2) |
| N1 | (5, 4) | (5, 15) |
| P1 | (3, 1) | (3, 2) |

## Порядок чтений и записей

| t, мс | сеанс | действие | объект | значение |
|---|---|---|---|---|
| 0.43 | X | read | N1 | physical=5 (reserved ignored) |
| 0.433 | X | read | P1 | physical=3 (reserved ignored) |
| 0.445 | X | write | N1 | reserved += 4 -> 4 (order 1) |
| 0.447 | X | write | P1 | reserved += 1 -> 1 (order 1) |
| 0.497 | X | read | N1 | physical=5 (reserved ignored) |
| 0.499 | X | read | P1 | physical=3 (reserved ignored) |
| 0.507 | X | write | N1 | reserved += 4 -> 8 (order 2) |
| 0.508 | X | write | P1 | reserved += 1 -> 2 (order 2) |
| 0.539 | X | read | N1 | physical=5 (reserved ignored) |
| 0.546 | X | write | N1 | reserved += 1 -> 9 (order 3) |
| 0.933 | Y | read | F1 | physical=2 (reserved ignored) |
| 0.935 | Y | read | N1 | physical=5 (reserved ignored) |
| 0.945 | Y | write | F1 | reserved += 1 -> 1 (order 4) |
| 0.947 | Y | write | N1 | reserved += 3 -> 12 (order 4) |
| 0.996 | Y | read | F1 | physical=2 (reserved ignored) |
| 0.998 | Y | read | N1 | physical=5 (reserved ignored) |
| 1.006 | Y | write | F1 | reserved += 1 -> 2 (order 5) |
| 1.007 | Y | write | N1 | reserved += 3 -> 15 (order 5) |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| X | X1 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.413 | 0.477 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 4, "reserved": 4, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |
| X | X2 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.49 | 0.529 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 4, "reserved": 4, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |
| X | X3 create [{"quantity": 1, "sku": "N1"}] | 0.535 | 0.56 | 201 | `{"id": 3, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "N1", "unit_price": 1200}], "status": "reserved", "total": 1200}` |
| Y | Y1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 0.92 | 0.98 | 201 | `{"id": 4, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "F1", "unit_price": 600}, {"issued": 0, "quantity": 3, "reserved": 3, "sku": "N…` |
| Y | Y2 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 0.99 | 1.027 | 201 | `{"id": 5, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "F1", "unit_price": 600}, {"issued": 0, "quantity": 3, "reserved": 3, "sku": "N…` |

Повторить: `python experiments/run_experiments.py --modes A --sequences SEQ3 --schedules XY`
