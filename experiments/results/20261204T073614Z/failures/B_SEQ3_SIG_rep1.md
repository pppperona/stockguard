# Журнал сбоя: режим B, SEQ3, расписание SIG

- ожидаемый итог (эталон): `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:201`
- фактический итог: `F1=2/1 N1=5/8 P1=3/1 | X1:201 X2:409 X3:201 Y1:201 Y2:409`
- ближайший допустимый порядок эталона: `Y1 → X1 → X2 → X3 → Y2` (проверено порядков: 10)
- дефицит: 3; резерв<0: 0; повторных эффектов: 1 (1 ед.)
- ключи идемпотентности: `B-SEQ3-SIG-95f8fbc3-*`

## Расхождения с эталоном

- ответ X1: ожидалось (409, '[{"available":2,"requested":4,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}')
- ответ X2: ожидалось (409, '[{"available":2,"requested":4,"shortage":2,"sku":"N1"}]'), получено (409, '[{"available":1,"requested":4,"shortage":3,"sku":"N1"}]')
- ответ Y2: ожидалось (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"N1":{"issued":0,"quantity":3,"reserved":3,"unit_price":1200}},"status":"reserved","total":4200}'), получено (409, '[{"available":-2,"requested":3,"shortage":5,"sku":"N1"}]')
- склад (physical, reserved): ожидалось {'N1': (5, 4), 'P1': (3, 0), 'F1': (2, 1)}, получено {'N1': (5, 8), 'P1': (3, 1), 'F1': (2, 1)}
- заказ X: ожидалось None, получено {"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}
- число заказов: ожидалось 2, получено 3

## Нарушения инвариантов

- N1: reserved 8 > physical 5

## Остатки (physical, reserved)

| SKU | ожидалось | факт |
|---|---|---|
| F1 | (2, 1) | (2, 1) |
| N1 | (5, 4) | (5, 8) |
| P1 | (3, 0) | (3, 1) |

## Порядок чтений и записей

| t, мс | сеанс | действие | объект | значение |
|---|---|---|---|---|
| 0.55 | Y | read | F1 | available=2 |
| 0.554 | Y | read | N1 | available=5 |
| 0.637 | X | read | N1 | available=5 |
| 0.64 | X | read | P1 | available=3 |
| 51.113 | X | write | N1 | reserved += 4 -> 4 (order 1) |
| 51.119 | X | write | P1 | reserved += 1 -> 1 (order 1) |
| 51.203 | X | read | N1 | available=1 |
| 51.205 | X | read | P1 | available=2 |
| 51.222 | X | read | N1 | available=1 |
| 51.278 | Y | write | F1 | reserved += 1 -> 1 (order 2) |
| 51.282 | Y | write | N1 | reserved += 3 -> 7 (order 2) |
| 51.343 | Y | read | F1 | available=1 |
| 51.345 | Y | read | N1 | available=-2 |
| 101.785 | X | write | N1 | reserved += 1 -> 8 (order 3) |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| Y | Y1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 0.525 | 51.32 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "F1", "unit_price": 600}, {"issued": 0, "quantity": 3, "reserved": 3, "sku": "N…` |
| X | X1 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.627 | 51.158 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 4, "reserved": 4, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |
| X | X2 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 51.175 | 51.211 | 409 | `{"code": "insufficient_stock", "deficits": [{"available": 1, "requested": 4, "shortage": 3, "sku": "N1"}]}` |
| X | X3 create [{"quantity": 1, "sku": "N1"}] | 51.216 | 101.837 | 201 | `{"id": 3, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "N1", "unit_price": 1200}], "status": "reserved", "total": 1200}` |
| Y | Y2 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 51.332 | 51.351 | 409 | `{"code": "insufficient_stock", "deficits": [{"available": -2, "requested": 3, "shortage": 5, "sku": "N1"}]}` |

Повторить: `python experiments/run_experiments.py --modes B --sequences SEQ3 --schedules SIG`
