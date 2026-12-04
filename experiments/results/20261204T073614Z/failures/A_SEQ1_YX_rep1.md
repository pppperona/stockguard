# Журнал сбоя: режим A, SEQ1, расписание YX

- ожидаемый итог (эталон): `F1=2/1 N1=5/3 P1=3/0 | X1:409 Y1:201`
- фактический итог: `F1=2/1 N1=5/7 P1=3/1 | X1:201 Y1:201`
- ближайший допустимый порядок эталона: `Y1 → X1` (проверено порядков: 1)
- дефицит: 2; резерв<0: 0; повторных эффектов: 0 (0 ед.)
- ключи идемпотентности: `A-SEQ1-YX-b5fed57c-*`

## Расхождения с эталоном

- ответ X1: ожидалось (409, '[{"available":2,"requested":4,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}')
- склад (physical, reserved): ожидалось {'N1': (5, 3), 'P1': (3, 0), 'F1': (2, 1)}, получено {'N1': (5, 7), 'P1': (3, 1), 'F1': (2, 1)}
- заказ X: ожидалось None, получено {"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}
- число заказов: ожидалось 1, получено 2

## Нарушения инвариантов

- N1: reserved 7 > physical 5

## Остатки (physical, reserved)

| SKU | ожидалось | факт |
|---|---|---|
| F1 | (2, 1) | (2, 1) |
| N1 | (5, 3) | (5, 7) |
| P1 | (3, 0) | (3, 1) |

## Порядок чтений и записей

| t, мс | сеанс | действие | объект | значение |
|---|---|---|---|---|
| 0.315 | Y | read | F1 | physical=2 (reserved ignored) |
| 0.318 | Y | read | N1 | physical=5 (reserved ignored) |
| 0.331 | Y | write | F1 | reserved += 1 -> 1 (order 1) |
| 0.333 | Y | write | N1 | reserved += 3 -> 3 (order 1) |
| 0.818 | X | read | N1 | physical=5 (reserved ignored) |
| 0.822 | X | read | P1 | physical=3 (reserved ignored) |
| 0.844 | X | write | N1 | reserved += 4 -> 7 (order 2) |
| 0.846 | X | write | P1 | reserved += 1 -> 1 (order 2) |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| Y | Y1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 0.293 | 0.365 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "F1", "unit_price": 600}, {"issued": 0, "quantity": 3, "reserved": 3, "sku": "N…` |
| X | X1 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 0.798 | 0.878 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 4, "reserved": 4, "sku": "N1", "unit_price": 1200}, {"issued": 0, "quantity": 1, "reserved": 1, "sku": "…` |

Повторить: `python experiments/run_experiments.py --modes A --sequences SEQ1 --schedules YX`
