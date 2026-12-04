# Журнал сбоя: режим A, SEQ4, расписание YX

- ожидаемый итог (эталон): `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200`
- фактический итог: `F1=2/0 N1=1/0 P1=0/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200`
- ближайший допустимый порядок эталона: `Y1 → Y2 → X1 → X2 → X3 → X4` (проверено порядков: 1)
- дефицит: 0; резерв<0: 0; повторных эффектов: 1 (2 ед.)
- ключи идемпотентности: `A-SEQ4-YX-8a858174-*`

## Расхождения с эталоном

- ответ X3: ожидалось (200, '{"items":{"N1":{"issued":1,"quantity":3,"reserved":2,"unit_price":1200},"P1":{"issued":1,"quantity":2,"reserved":1,"unit_price":800}},"status":"partially_issued","total":5200}'), получено (200, '{"items":{"N1":{"issued":2,"quantity":3,"reserved":1,"unit_price":1200},"P1":{"issued":2,"quantity":2,"reserved":0,"unit_price":800}},"status":"partially_issued","total":5200}')
- ответ X4: ожидалось (200, '{"items":{"N1":{"issued":1,"quantity":3,"reserved":0,"unit_price":1200},"P1":{"issued":1,"quantity":2,"reserved":0,"unit_price":800}},"status":"cancelled","total":5200}'), получено (200, '{"items":{"N1":{"issued":2,"quantity":3,"reserved":0,"unit_price":1200},"P1":{"issued":2,"quantity":2,"reserved":0,"unit_price":800}},"status":"cancelled","total":5200}')
- склад (physical, reserved): ожидалось {'N1': (2, 0), 'P1': (1, 0), 'F1': (2, 0)}, получено {'N1': (1, 0), 'P1': (0, 0), 'F1': (2, 0)}
- заказ X: ожидалось {"items":{"N1":{"issued":1,"quantity":3,"reserved":0,"unit_price":1200},"P1":{"issued":1,"quantity":2,"reserved":0,"unit_price":800}},"status":"cancelled","total":5200}, получено {"items":{"N1":{"issued":2,"quantity":3,"reserved":0,"unit_price":1200},"P1":{"issued":2,"quantity":2,"reserved":0,"unit_price":800}},"status":"cancelled","total":5200}

## Нарушения инвариантов

- нет

## Остатки (physical, reserved)

| SKU | ожидалось | факт |
|---|---|---|
| F1 | (2, 0) | (2, 0) |
| N1 | (2, 0) | (1, 0) |
| P1 | (1, 0) | (0, 0) |

## Порядок чтений и записей

| t, мс | сеанс | действие | объект | значение |
|---|---|---|---|---|
| 0.289 | Y | read | N1 | physical=5 (reserved ignored) |
| 0.292 | Y | read | P1 | physical=3 (reserved ignored) |
| 0.313 | Y | write | N1 | reserved += 2 -> 2 (order 1) |
| 0.315 | Y | write | P1 | reserved += 1 -> 1 (order 1) |
| 0.38 | Y | read | order 1 | status=reserved reserved=N1:2,P1:1 |
| 0.391 | Y | write | N1 | physical -= 2 -> 3, reserved -= 2 -> 0 (order 1) |
| 0.394 | Y | write | P1 | physical -= 1 -> 2, reserved -= 1 -> 0 (order 1) |
| 0.774 | X | read | N1 | physical=3 (reserved ignored) |
| 0.777 | X | read | P1 | physical=2 (reserved ignored) |
| 0.788 | X | write | N1 | reserved += 3 -> 3 (order 2) |
| 0.79 | X | write | P1 | reserved += 2 -> 2 (order 2) |
| 0.839 | X | read | order 2 | status=reserved reserved=N1:3,P1:2 |
| 0.852 | X | write | N1 | physical -= 1 -> 2, reserved -= 1 -> 2 (order 2) |
| 0.854 | X | write | P1 | physical -= 1 -> 1, reserved -= 1 -> 1 (order 2) |
| 0.889 | X | read | order 2 | status=partially_issued reserved=N1:2,P1:1 |
| 0.897 | X | write | N1 | physical -= 1 -> 1, reserved -= 1 -> 1 (order 2) |
| 0.899 | X | write | P1 | physical -= 1 -> 0, reserved -= 1 -> 0 (order 2) |
| 0.961 | X | read | order 2 | status=partially_issued reserved=N1:1,P1:0 |
| 0.968 | X | write | N1 | reserved -= 1 -> 0 (cancel order 2) |
| 0.97 | X | write | P1 | reserved -= 0 -> 0 (cancel order 2) |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| Y | Y1 create [{"quantity": 2, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.272 | 0.343 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 2, "reserved": 2, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |
| Y | Y2 issue [{"quantity": 2, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.366 | 0.416 | 200 | `{"id": 1, "items": [{"issued": 2, "quantity": 2, "reserved": 0, "sku": "N1", "unit_price": 1200}, {"issued": 1, "quantity": 1, "reserved": 0, "sku": "…` |
| X | X1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 2, "sku": "P1"}] | 0.755 | 0.821 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 3, "reserved": 3, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 2, "reserved": 2, "sku": "…` |
| X | X2 issue [{"quantity": 1, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.83 | 0.878 | 200 | `{"id": 2, "items": [{"issued": 1, "quantity": 3, "reserved": 2, "sku": "N1", "unit_price": 1200}, {"issued": 1, "quantity": 2, "reserved": 1, "sku": "…` |
| X | X3 issue [{"quantity": 1, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.882 | 0.943 | 200 | `{"id": 2, "items": [{"issued": 2, "quantity": 3, "reserved": 1, "sku": "N1", "unit_price": 1200}, {"issued": 2, "quantity": 2, "reserved": 0, "sku": "…` |
| X | X4 cancel null | 0.953 | 0.993 | 200 | `{"id": 2, "items": [{"issued": 2, "quantity": 3, "reserved": 0, "sku": "N1", "unit_price": 1200}, {"issued": 2, "quantity": 2, "reserved": 0, "sku": "…` |

Повторить: `python experiments/run_experiments.py --modes A --sequences SEQ4 --schedules YX`
