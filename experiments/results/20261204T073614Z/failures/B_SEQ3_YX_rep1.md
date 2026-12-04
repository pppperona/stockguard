# Журнал сбоя: режим B, SEQ3, расписание YX

- ожидаемый итог (эталон): `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:201`
- фактический итог: `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:409`
- ближайший допустимый порядок эталона: `Y1 → Y2 → X1 → X2 → X3` (проверено порядков: 1)
- дефицит: 0; резерв<0: 0; повторных эффектов: 0 (0 ед.)
- ключи идемпотентности: `B-SEQ3-YX-436c44c0-*`

## Расхождения с эталоном

- ответ Y2: ожидалось (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"N1":{"issued":0,"quantity":3,"reserved":3,"unit_price":1200}},"status":"reserved","total":4200}'), получено (409, '[{"available":2,"requested":3,"shortage":1,"sku":"N1"}]')

## Нарушения инвариантов

- нет

## Остатки (physical, reserved)

| SKU | ожидалось | факт |
|---|---|---|
| F1 | (2, 1) | (2, 1) |
| N1 | (5, 4) | (5, 4) |
| P1 | (3, 0) | (3, 0) |

## Порядок чтений и записей

| t, мс | сеанс | действие | объект | значение |
|---|---|---|---|---|
| 0.297 | Y | read | F1 | available=2 |
| 0.3 | Y | read | N1 | available=5 |
| 50.697 | Y | write | F1 | reserved += 1 -> 1 (order 1) |
| 50.703 | Y | write | N1 | reserved += 3 -> 3 (order 1) |
| 50.78 | Y | read | F1 | available=1 |
| 50.783 | Y | read | N1 | available=2 |
| 51.316 | X | read | N1 | available=2 |
| 51.318 | X | read | P1 | available=3 |
| 51.338 | X | read | N1 | available=2 |
| 51.34 | X | read | P1 | available=3 |
| 51.351 | X | read | N1 | available=2 |
| 101.45 | X | write | N1 | reserved += 1 -> 4 (order 2) |

## Запросы

| сеанс | команда | старт, мс | конец, мс | HTTP | ответ |
|---|---|---|---|---|---|
| Y | Y1 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 0.275 | 50.746 | 201 | `{"id": 1, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "F1", "unit_price": 600}, {"issued": 0, "quantity": 3, "reserved": 3, "sku": "N…` |
| Y | Y2 create [{"quantity": 3, "sku": "N1"}, {"quantity": 1, "sku": "F1"}] | 50.765 | 50.789 | 409 | `{"code": "insufficient_stock", "deficits": [{"available": 2, "requested": 3, "shortage": 1, "sku": "N1"}]}` |
| X | X1 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 51.302 | 51.324 | 409 | `{"code": "insufficient_stock", "deficits": [{"available": 2, "requested": 4, "shortage": 2, "sku": "N1"}]}` |
| X | X2 create [{"quantity": 4, "sku": "N1"}, {"quantity": 1, "sku": "P1"}] | 51.333 | 51.344 | 409 | `{"code": "insufficient_stock", "deficits": [{"available": 2, "requested": 4, "shortage": 2, "sku": "N1"}]}` |
| X | X3 create [{"quantity": 1, "sku": "N1"}] | 51.348 | 101.498 | 201 | `{"id": 2, "items": [{"issued": 0, "quantity": 1, "reserved": 1, "sku": "N1", "unit_price": 1200}], "status": "reserved", "total": 1200}` |

Повторить: `python experiments/run_experiments.py --modes B --sequences SEQ3 --schedules YX`
