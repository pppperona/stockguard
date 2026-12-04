# Журнал сбоя: режим B, SEQ4, расписание SIG

- ожидаемый итог (эталон): `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200`
- фактический итог: `F1=2/0 N1=1/0 P1=0/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200`
- ближайший допустимый порядок эталона: `X1 → X2 → X3 → X4 → Y1 → Y2` (проверено порядков: 15)
- дефицит: 0; резерв<0: 0; повторных эффектов: 1 (2 ед.)
- ключи идемпотентности: `B-SEQ4-SIG-5b5986d8-*`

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
| 0.536 | Y | read | N1 | available=5 |
| 0.54 | Y | read | P1 | available=3 |
| 0.634 | X | read | N1 | available=5 |
| 0.637 | X | read | P1 | available=3 |
| 50.99 | Y | write | N1 | reserved += 2 -> 2 (order 1) |
| 50.997 | Y | write | P1 | reserved += 1 -> 1 (order 1) |
| 51.068 | Y | read | order 1 | status=reserved reserved=N1:2,P1:1 |
| 51.129 | X | write | N1 | reserved += 3 -> 5 (order 2) |
| 51.133 | X | write | P1 | reserved += 2 -> 3 (order 2) |
| 51.192 | X | read | order 2 | status=reserved reserved=N1:3,P1:2 |
| 101.171 | Y | write | N1 | physical -= 2 -> 3, reserved -= 2 -> 3 (order 1) |
| 101.18 | Y | write | P1 | physical -= 1 -> 2, reserved -= 1 -> 2 (order 1) |
| 101.669 | X | write | N1 | physical -= 1 -> 2, reserved -= 1 -> 2 (order 2) |
| 101.675 | X | write | P1 | physical -= 1 -> 1, reserved -= 1 -> 1 (order 2) |
| 101.738 | X | read | order 2 | status=partially_issued reserved=N1:2,P1:1 |
| 152.073 | X | write | N1 | physical -= 1 -> 1, reserved -= 1 -> 1 (order 2) |
| 152.082 | X | write | P1 | physical -= 1 -> 0, reserved -= 1 -> 0 (order 2) |
| 152.154 | X | read | order 2 | status=partially_issued reserved=N1:1,P1:0 |
| 202.459 | X | write | N1 | reserved -= 1 -> 0 (cancel order 2) |
| 202.466 | X | write | P1 | reserved -= 0 -> 0 (cancel order 2) |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| Y | Y1 create [{"quantity": 2, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.51 | 51.037 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 2, "reserved": 2, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |
| X | X1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 2, "sku": "P1"}] | 0.623 | 51.168 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 3, "reserved": 3, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 2, "reserved": 2, "sku": "…` |
| Y | Y2 issue [{"quantity": 2, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 51.054 | 101.231 | 200 | `{"id": 1, "items": [{"issued": 2, "quantity": 2, "reserved": 0, "sku": "N1", "unit_price": 1200}, {"issued": 1, "quantity": 1, "reserved": 0, "sku": "…` |
| X | X2 issue [{"quantity": 1, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 51.18 | 101.714 | 200 | `{"id": 2, "items": [{"issued": 1, "quantity": 3, "reserved": 2, "sku": "N1", "unit_price": 1200}, {"issued": 1, "quantity": 2, "reserved": 1, "sku": "…` |
| X | X3 issue [{"quantity": 1, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 101.724 | 152.131 | 200 | `{"id": 2, "items": [{"issued": 2, "quantity": 3, "reserved": 1, "sku": "N1", "unit_price": 1200}, {"issued": 2, "quantity": 2, "reserved": 0, "sku": "…` |
| X | X4 cancel null | 152.146 | 202.519 | 200 | `{"id": 2, "items": [{"issued": 2, "quantity": 3, "reserved": 0, "sku": "N1", "unit_price": 1200}, {"issued": 2, "quantity": 2, "reserved": 0, "sku": "…` |

Повторить: `python experiments/run_experiments.py --modes B --sequences SEQ4 --schedules SIG`
