# Журнал сбоя: режим B, SEQ3, расписание XY

- ожидаемый итог (эталон): `F1=2/0 N1=5/4 P1=3/1 | X1:201 X2:201 X3:409 Y1:409 Y2:409`
- фактический итог: `F1=2/0 N1=5/5 P1=3/1 | X1:201 X2:409 X3:201 Y1:409 Y2:409`
- ближайший допустимый порядок эталона: `X1 → X2 → X3 → Y1 → Y2` (проверено порядков: 1)
- дефицит: 0; резерв<0: 0; повторных эффектов: 1 (1 ед.)
- ключи идемпотентности: `B-SEQ3-XY-ce919d88-*`

## Расхождения с эталоном

- ответ X2: ожидалось (201, '{"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}'), получено (409, '[{"available":1,"requested":4,"shortage":3,"sku":"N1"}]')
- ответ X3: ожидалось (409,), получено (201, '{"items":{"N1":{"issued":0,"quantity":1,"reserved":1,"unit_price":1200}},"status":"reserved","total":1200}')
- ответ Y1: ожидалось (409, '[{"available":1,"requested":3,"shortage":2,"sku":"N1"}]'), получено (409, '[{"available":0,"requested":3,"shortage":3,"sku":"N1"}]')
- ответ Y2: ожидалось (409, '[{"available":1,"requested":3,"shortage":2,"sku":"N1"}]'), получено (409, '[{"available":0,"requested":3,"shortage":3,"sku":"N1"}]')
- склад (physical, reserved): ожидалось {'N1': (5, 4), 'P1': (3, 1), 'F1': (2, 0)}, получено {'N1': (5, 5), 'P1': (3, 1), 'F1': (2, 0)}
- заказ Xc: ожидалось None, получено {"items":{"N1":{"issued":0,"quantity":1,"reserved":1,"unit_price":1200}},"status":"reserved","total":1200}
- число заказов: ожидалось 1, получено 2

## Нарушения инвариантов

- нет

## Остатки (physical, reserved)

| SKU | ожидалось | факт |
|---|---|---|
| F1 | (2, 0) | (2, 0) |
| N1 | (5, 4) | (5, 5) |
| P1 | (3, 1) | (3, 1) |

## Порядок чтений и записей

| t, мс | сеанс | действие | объект | значение |
|---|---|---|---|---|
| 0.292 | X | read | N1 | available=5 |
| 0.294 | X | read | P1 | available=3 |
| 50.86 | X | write | N1 | reserved += 4 -> 4 (order 1) |
| 50.866 | X | write | P1 | reserved += 1 -> 1 (order 1) |
| 50.938 | X | read | N1 | available=1 |
| 50.941 | X | read | P1 | available=2 |
| 50.957 | X | read | N1 | available=1 |
| 101.511 | X | write | N1 | reserved += 1 -> 5 (order 2) |
| 102.033 | Y | read | F1 | available=2 |
| 102.037 | Y | read | N1 | available=0 |
| 102.061 | Y | read | F1 | available=2 |
| 102.063 | Y | read | N1 | available=0 |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| X | X1 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.276 | 50.907 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 4, "reserved": 4, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |
| X | X2 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 50.924 | 50.946 | 409 | `{"code": "insufficient_stock", "deficits": [{"available": 1, "requested": 4, "shortage": 3, "sku": "N1"}]}` |
| X | X3 create [{"quantity": 1, "sku": "N1"}] | 50.952 | 101.55 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "N1", "unit_price": 1200}], "status": "reserved", "total": 1200}` |
| Y | Y1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 102.015 | 102.044 | 409 | `{"code": "insufficient_stock", "deficits": [{"available": 0, "requested": 3, "shortage": 3, "sku": "N1"}]}` |
| Y | Y2 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 102.055 | 102.067 | 409 | `{"code": "insufficient_stock", "deficits": [{"available": 0, "requested": 3, "shortage": 3, "sku": "N1"}]}` |

Повторить: `python experiments/run_experiments.py --modes B --sequences SEQ3 --schedules XY`
