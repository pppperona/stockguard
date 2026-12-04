# Журнал сбоя: режим A, SEQ3, расписание SIG

- ожидаемый итог (эталон): `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:201`
- фактический итог: `F1=2/2 N1=5/15 P1=3/2 | X1:201 X2:201 X3:201 Y1:201 Y2:201`
- ближайший допустимый порядок эталона: `Y1 → X1 → X2 → X3 → Y2` (проверено порядков: 10)
- дефицит: 10; резерв<0: 0; повторных эффектов: 3 (10 ед.)
- ключи идемпотентности: `A-SEQ3-SIG-7a7aa989-*`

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
| 0.607 | Y | read | F1 | physical=2 (reserved ignored) |
| 0.611 | Y | read | N1 | physical=5 (reserved ignored) |
| 0.624 | Y | write | F1 | reserved += 1 -> 1 (order 1) |
| 0.626 | Y | write | N1 | reserved += 3 -> 3 (order 1) |
| 0.677 | Y | read | F1 | physical=2 (reserved ignored) |
| 0.678 | Y | read | N1 | physical=5 (reserved ignored) |
| 0.686 | Y | write | F1 | reserved += 1 -> 2 (order 2) |
| 0.688 | Y | write | N1 | reserved += 3 -> 6 (order 2) |
| 0.841 | X | read | N1 | physical=5 (reserved ignored) |
| 0.846 | X | read | P1 | physical=3 (reserved ignored) |
| 0.867 | X | write | N1 | reserved += 4 -> 10 (order 3) |
| 0.873 | X | write | P1 | reserved += 1 -> 1 (order 3) |
| 0.925 | X | read | N1 | physical=5 (reserved ignored) |
| 0.926 | X | read | P1 | physical=3 (reserved ignored) |
| 0.936 | X | write | N1 | reserved += 4 -> 14 (order 4) |
| 0.937 | X | write | P1 | reserved += 1 -> 2 (order 4) |
| 0.968 | X | read | N1 | physical=5 (reserved ignored) |
| 0.975 | X | write | N1 | reserved += 1 -> 15 (order 5) |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| Y | Y1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 0.572 | 0.655 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "F1", "unit_price": 600}, {"issued": 0, "quantity": 3, "reserved": 3, "sku": "N…` |
| Y | Y2 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 0.669 | 0.708 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "F1", "unit_price": 600}, {"issued": 0, "quantity": 3, "reserved": 3, "sku": "N…` |
| X | X1 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.811 | 0.9 | 201 | `{"id": 3, "items": [{"issued": 0, "quantity": 4, "reserved": 4, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |
| X | X2 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.91 | 0.958 | 201 | `{"id": 4, "items": [{"issued": 0, "quantity": 4, "reserved": 4, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |
| X | X3 create [{"quantity": 1, "sku": "N1"}] | 0.963 | 0.989 | 201 | `{"id": 5, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "N1", "unit_price": 1200}], "status": "reserved", "total": 1200}` |

Повторить: `python experiments/run_experiments.py --modes A --sequences SEQ3 --schedules SIG`
