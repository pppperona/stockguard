# Журнал сбоя: режим B, SEQ4, расписание XY

- ожидаемый итог (эталон): `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200`
- фактический итог: `F1=2/0 N1=1/0 P1=0/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200`
- ближайший допустимый порядок эталона: `X1 → X2 → X3 → X4 → Y1 → Y2` (проверено порядков: 1)
- дефицит: 0; резерв<0: 0; повторных эффектов: 1 (2 ед.)
- ключи идемпотентности: `B-SEQ4-XY-054096c0-*`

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
| 0.463 | X | read | N1 | available=5 |
| 0.466 | X | read | P1 | available=3 |
| 51.262 | X | write | N1 | reserved += 3 -> 3 (order 1) |
| 51.393 | X | write | P1 | reserved += 2 -> 2 (order 1) |
| 52.055 | X | read | order 1 | status=reserved reserved=N1:3,P1:2 |
| 106.893 | X | write | N1 | physical -= 1 -> 4, reserved -= 1 -> 2 (order 1) |
| 106.903 | X | write | P1 | physical -= 1 -> 2, reserved -= 1 -> 1 (order 1) |
| 106.984 | X | read | order 1 | status=partially_issued reserved=N1:2,P1:1 |
| 157.123 | X | write | N1 | physical -= 1 -> 3, reserved -= 1 -> 1 (order 1) |
| 157.132 | X | write | P1 | physical -= 1 -> 1, reserved -= 1 -> 0 (order 1) |
| 157.206 | X | read | order 1 | status=partially_issued reserved=N1:1,P1:0 |
| 207.46 | X | write | N1 | reserved -= 1 -> 0 (cancel order 1) |
| 207.47 | X | write | P1 | reserved -= 0 -> 0 (cancel order 1) |
| 208.05 | Y | read | N1 | available=3 |
| 208.053 | Y | read | P1 | available=1 |
| 258.497 | Y | write | N1 | reserved += 2 -> 2 (order 2) |
| 258.503 | Y | write | P1 | reserved += 1 -> 1 (order 2) |
| 258.583 | Y | read | order 2 | status=reserved reserved=N1:2,P1:1 |
| 309.069 | Y | write | N1 | physical -= 2 -> 1, reserved -= 2 -> 0 (order 2) |
| 309.078 | Y | write | P1 | physical -= 1 -> 0, reserved -= 1 -> 0 (order 2) |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| X | X1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 2, "sku": "P1"}] | 0.446 | 51.972 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 3, "reserved": 3, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 2, "reserved": 2, "sku": "…` |
| X | X2 issue [{"quantity": 1, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 52.005 | 106.95 | 200 | `{"id": 1, "items": [{"issued": 1, "quantity": 3, "reserved": 2, "sku": "N1", "unit_price": 1200}, {"issued": 1, "quantity": 2, "reserved": 1, "sku": "…` |
| X | X3 issue [{"quantity": 1, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 106.967 | 157.178 | 200 | `{"id": 1, "items": [{"issued": 2, "quantity": 3, "reserved": 1, "sku": "N1", "unit_price": 1200}, {"issued": 2, "quantity": 2, "reserved": 0, "sku": "…` |
| X | X4 cancel null | 157.194 | 207.523 | 200 | `{"id": 1, "items": [{"issued": 2, "quantity": 3, "reserved": 0, "sku": "N1", "unit_price": 1200}, {"issued": 2, "quantity": 2, "reserved": 0, "sku": "…` |
| Y | Y1 create [{"quantity": 2, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 208.023 | 258.548 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 2, "reserved": 2, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |
| Y | Y2 issue [{"quantity": 2, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 258.567 | 309.127 | 200 | `{"id": 2, "items": [{"issued": 2, "quantity": 2, "reserved": 0, "sku": "N1", "unit_price": 1200}, {"issued": 1, "quantity": 1, "reserved": 0, "sku": "…` |

Повторить: `python experiments/run_experiments.py --modes B --sequences SEQ4 --schedules XY`
