# Журнал сбоя: режим B, SEQ4, расписание YX

- ожидаемый итог (эталон): `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200`
- фактический итог: `F1=2/0 N1=1/0 P1=0/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200`
- ближайший допустимый порядок эталона: `Y1 → Y2 → X1 → X2 → X3 → X4` (проверено порядков: 1)
- дефицит: 0; резерв<0: 0; повторных эффектов: 1 (2 ед.)
- ключи идемпотентности: `B-SEQ4-YX-1ae6b651-*`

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
| 0.313 | Y | read | N1 | available=5 |
| 0.315 | Y | read | P1 | available=3 |
| 50.54 | Y | write | N1 | reserved += 2 -> 2 (order 1) |
| 50.549 | Y | write | P1 | reserved += 1 -> 1 (order 1) |
| 50.69 | Y | read | order 1 | status=reserved reserved=N1:2,P1:1 |
| 101.099 | Y | write | N1 | physical -= 2 -> 3, reserved -= 2 -> 0 (order 1) |
| 101.109 | Y | write | P1 | physical -= 1 -> 2, reserved -= 1 -> 0 (order 1) |
| 101.654 | X | read | N1 | available=3 |
| 101.658 | X | read | P1 | available=2 |
| 151.922 | X | write | N1 | reserved += 3 -> 3 (order 2) |
| 151.928 | X | write | P1 | reserved += 2 -> 2 (order 2) |
| 152.005 | X | read | order 2 | status=reserved reserved=N1:3,P1:2 |
| 202.317 | X | write | N1 | physical -= 1 -> 2, reserved -= 1 -> 2 (order 2) |
| 202.325 | X | write | P1 | physical -= 1 -> 1, reserved -= 1 -> 1 (order 2) |
| 202.398 | X | read | order 2 | status=partially_issued reserved=N1:2,P1:1 |
| 252.68 | X | write | N1 | physical -= 1 -> 1, reserved -= 1 -> 1 (order 2) |
| 252.691 | X | write | P1 | physical -= 1 -> 0, reserved -= 1 -> 0 (order 2) |
| 252.765 | X | read | order 2 | status=partially_issued reserved=N1:1,P1:0 |
| 303.231 | X | write | N1 | reserved -= 1 -> 0 (cancel order 2) |
| 303.24 | X | write | P1 | reserved -= 0 -> 0 (cancel order 2) |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| Y | Y1 create [{"quantity": 2, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.29 | 50.616 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 2, "reserved": 2, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |
| Y | Y2 issue [{"quantity": 2, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 50.643 | 101.161 | 200 | `{"id": 1, "items": [{"issued": 2, "quantity": 2, "reserved": 0, "sku": "N1", "unit_price": 1200}, {"issued": 1, "quantity": 1, "reserved": 0, "sku": "…` |
| X | X1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 2, "sku": "P1"}] | 101.637 | 151.971 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 3, "reserved": 3, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 2, "reserved": 2, "sku": "…` |
| X | X2 issue [{"quantity": 1, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 151.989 | 202.369 | 200 | `{"id": 2, "items": [{"issued": 1, "quantity": 3, "reserved": 2, "sku": "N1", "unit_price": 1200}, {"issued": 1, "quantity": 2, "reserved": 1, "sku": "…` |
| X | X3 issue [{"quantity": 1, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 202.384 | 252.741 | 200 | `{"id": 2, "items": [{"issued": 2, "quantity": 3, "reserved": 1, "sku": "N1", "unit_price": 1200}, {"issued": 2, "quantity": 2, "reserved": 0, "sku": "…` |
| X | X4 cancel null | 252.755 | 303.288 | 200 | `{"id": 2, "items": [{"issued": 2, "quantity": 3, "reserved": 0, "sku": "N1", "unit_price": 1200}, {"issued": 2, "quantity": 2, "reserved": 0, "sku": "…` |

Повторить: `python experiments/run_experiments.py --modes B --sequences SEQ4 --schedules YX`
