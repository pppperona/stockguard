# Журнал сбоя: режим A, SEQ1, расписание SIG

- ожидаемый итог (эталон): `F1=2/0 N1=5/4 P1=3/1 | X1:201 Y1:409`
- фактический итог: `F1=2/1 N1=5/7 P1=3/1 | X1:201 Y1:201`
- ближайший допустимый порядок эталона: `X1 → Y1` (проверено порядков: 2)
- дефицит: 2; резерв<0: 0; повторных эффектов: 0 (0 ед.)
- ключи идемпотентности: `A-SEQ1-SIG-533ef245-*`

## Расхождения с эталоном

- ответ Y1: ожидалось (409, '[{"available":1,"requested":3,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"N1":{"issued":0,"quantity":3,"reserved":3,"unit_price":1200}},"status":"reserved","total":4200}')
- склад (physical, reserved): ожидалось {'N1': (5, 4), 'P1': (3, 1), 'F1': (2, 0)}, получено {'N1': (5, 7), 'P1': (3, 1), 'F1': (2, 1)}
- заказ Y: ожидалось None, получено {"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"N1":{"issued":0,"quantity":3,"reserved":3,"unit_price":1200}},"status":"reserved","total":4200}
- число заказов: ожидалось 1, получено 2

## Нарушения инвариантов

- N1: reserved 7 > physical 5

## Остатки (physical, reserved)

| SKU | ожидалось | факт |
|---|---|---|
| F1 | (2, 0) | (2, 1) |
| N1 | (5, 4) | (5, 7) |
| P1 | (3, 1) | (3, 1) |

## Порядок чтений и записей

| t, мс | сеанс | действие | объект | значение |
|---|---|---|---|---|
| 0.712 | Y | read | F1 | physical=2 (reserved ignored) |
| 0.715 | Y | read | N1 | physical=5 (reserved ignored) |
| 0.728 | Y | write | F1 | reserved += 1 -> 1 (order 1) |
| 0.73 | Y | write | N1 | reserved += 3 -> 3 (order 1) |
| 0.886 | X | read | N1 | physical=5 (reserved ignored) |
| 0.889 | X | read | P1 | physical=3 (reserved ignored) |
| 0.901 | X | write | N1 | reserved += 4 -> 7 (order 2) |
| 0.905 | X | write | P1 | reserved += 1 -> 1 (order 2) |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| Y | Y1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 0.694 | 0.761 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "F1", "unit_price": 600}, {"issued": 0, "quantity": 3, "reserved": 3, "sku": "N…` |
| X | X1 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.872 | 0.946 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 4, "reserved": 4, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |

Повторить: `python experiments/run_experiments.py --modes A --sequences SEQ1 --schedules SIG`
