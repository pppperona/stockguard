# Результаты эксперимента A/B/C

- timestamp_utc: `20261204T073614Z`
- python: `3.13.17`
- platform: `Windows-11-10.0.26100-SP0`
- modes: `A,B,C`
- products_file: `C:\Users\Admin\Desktop\Новая папка (2)\data\products.json`
- sequences_file: `C:\Users\Admin\Desktop\Новая папка (2)\experiments\inputs\sequences.json`
- mode_B_pause_s: `0.05`
- repeat: `1`
- mode_C_target: `http://127.0.0.1:8000`
- mode_C_unavailable_reason: `—`
- controls: `выполнены`

A — проверка по физическому остатку; B — проверка доступного остатка, пауза после чтения и отдельная запись; C — целостная запись заказа с защитой от повторов (настоящий backend).

## Итог по режимам

| Режим | Корректных прогонов | Максимальный дефицит, ед. | Повторных списаний (эффектов под одним ключом) | Из них повторных выдач | Резерв<0, ед. (макс.) | Нарушений инвариантов | Медиана времени прогона, мс | Медиана p95 запроса, мс |
|---|---|---|---|---|---|---|---|---|
| A | 0 из 12 | 10 | 12 | 3 | 0 | 9 | 1.1 | 0.08 |
| B | 4 из 12 | 3 | 5 | 3 | 0 | 3 | 76.6 | 50.52 |
| C | 12 из 12 | 0 | 0 | 0 | 0 | 0 | 48.2 | 18.19 |

## Матрица: 4 последовательности × 3 расписания × режимы

| Последовательность | Расписание | A | B | C |
|---|---|---|---|---|
| SEQ1 Конкурирующие заказы на один SKU | XY: X перед Y | ❌ неверно (дефицит 2) | ✅ верно | ✅ верно |
| SEQ1 Конкурирующие заказы на один SKU | YX: Y перед X | ❌ неверно (дефицит 2) | ✅ верно | ✅ верно |
| SEQ1 Конкурирующие заказы на один SKU | SIG: оба сеанса ждут общего сигнала | ❌ неверно (дефицит 2) | ❌ неверно (дефицит 2) | ✅ верно |
| SEQ2 Составной заказ с дефицитом последней строки | XY: X перед Y | ❌ неверно (дефицит 1) | ✅ верно | ✅ верно |
| SEQ2 Составной заказ с дефицитом последней строки | YX: Y перед X | ❌ неверно (дефицит 1) | ✅ верно | ✅ верно |
| SEQ2 Составной заказ с дефицитом последней строки | SIG: оба сеанса ждут общего сигнала | ❌ неверно (дефицит 1) | ❌ неверно (дефицит 1) | ✅ верно |
| SEQ3 Повтор после потери ответа | XY: X перед Y | ❌ неверно (дефицит 10, повторов 3) | ❌ неверно (повторов 1) | ✅ верно |
| SEQ3 Повтор после потери ответа | YX: Y перед X | ❌ неверно (дефицит 10, повторов 3) | ❌ неверно | ✅ верно |
| SEQ3 Повтор после потери ответа | SIG: оба сеанса ждут общего сигнала | ❌ неверно (дефицит 10, повторов 3) | ❌ неверно (дефицит 3, повторов 1) | ✅ верно |
| SEQ4 Частичная выдача с последующей отменой остатка | XY: X перед Y | ❌ неверно (повторов 1) | ❌ неверно (повторов 1) | ✅ верно |
| SEQ4 Частичная выдача с последующей отменой остатка | YX: Y перед X | ❌ неверно (повторов 1) | ❌ неверно (повторов 1) | ✅ верно |
| SEQ4 Частичная выдача с последующей отменой остатка | SIG: оба сеанса ждут общего сигнала | ❌ неверно (повторов 1) | ❌ неверно (повторов 1) | ✅ верно |

## Строки результата (сценарий, режим, ожидаемый и фактический итог)

Итог: склад `SKU=физический/резерв` | HTTP-ответ каждой команды сеанса (X1, X2, …, Y1, …). Ожидаемый — ближайший допустимый последовательный порядок эталона.

| Сценарий | Режим | Ожидаемый итог | Фактический итог | Верно | Дефицит | Повторы | Время, мс |
|---|---|---|---|---|---|---|---|
| SEQ1-XY | A | `F1=2/0 N1=5/4 P1=3/1 | X1:201 Y1:409` | `F1=2/1 N1=5/7 P1=3/1 | X1:201 Y1:201` | нет | 2 | 0 | 2.7 |
| SEQ1-XY | B | `F1=2/0 N1=5/4 P1=3/1 | X1:201 Y1:409` | `F1=2/0 N1=5/4 P1=3/1 | X1:201 Y1:409` | да | 0 | 0 | 51.5 |
| SEQ1-XY | C | `F1=2/0 N1=5/4 P1=3/1 | X1:201 Y1:409` | `F1=2/0 N1=5/4 P1=3/1 | X1:201 Y1:409` | да | 0 | 0 | 45.6 |
| SEQ1-YX | A | `F1=2/1 N1=5/3 P1=3/0 | X1:409 Y1:201` | `F1=2/1 N1=5/7 P1=3/1 | X1:201 Y1:201` | нет | 2 | 0 | 1.0 |
| SEQ1-YX | B | `F1=2/1 N1=5/3 P1=3/0 | X1:409 Y1:201` | `F1=2/1 N1=5/3 P1=3/0 | X1:409 Y1:201` | да | 0 | 0 | 51.4 |
| SEQ1-YX | C | `F1=2/1 N1=5/3 P1=3/0 | X1:409 Y1:201` | `F1=2/1 N1=5/3 P1=3/0 | X1:409 Y1:201` | да | 0 | 0 | 40.5 |
| SEQ1-SIG | A | `F1=2/0 N1=5/4 P1=3/1 | X1:201 Y1:409` | `F1=2/1 N1=5/7 P1=3/1 | X1:201 Y1:201` | нет | 2 | 0 | 1.1 |
| SEQ1-SIG | B | `F1=2/0 N1=5/4 P1=3/1 | X1:201 Y1:409` | `F1=2/1 N1=5/7 P1=3/1 | X1:201 Y1:201` | нет | 2 | 0 | 51.2 |
| SEQ1-SIG | C | `F1=2/0 N1=5/4 P1=3/1 | X1:201 Y1:409` | `F1=2/0 N1=5/4 P1=3/1 | X1:201 Y1:409` | да | 0 | 0 | 26.1 |
| SEQ2-XY | A | `F1=2/0 N1=5/3 P1=3/2 | X1:201 Y1:409` | `F1=2/1 N1=5/3 P1=3/4 | X1:201 Y1:201` | нет | 1 | 0 | 0.9 |
| SEQ2-XY | B | `F1=2/0 N1=5/3 P1=3/2 | X1:201 Y1:409` | `F1=2/0 N1=5/3 P1=3/2 | X1:201 Y1:409` | да | 0 | 0 | 51.0 |
| SEQ2-XY | C | `F1=2/0 N1=5/3 P1=3/2 | X1:201 Y1:409` | `F1=2/0 N1=5/3 P1=3/2 | X1:201 Y1:409` | да | 0 | 0 | 25.9 |
| SEQ2-YX | A | `F1=2/1 N1=5/0 P1=3/2 | X1:409 Y1:201` | `F1=2/1 N1=5/3 P1=3/4 | X1:201 Y1:201` | нет | 1 | 0 | 1.1 |
| SEQ2-YX | B | `F1=2/1 N1=5/0 P1=3/2 | X1:409 Y1:201` | `F1=2/1 N1=5/0 P1=3/2 | X1:409 Y1:201` | да | 0 | 0 | 51.2 |
| SEQ2-YX | C | `F1=2/1 N1=5/0 P1=3/2 | X1:409 Y1:201` | `F1=2/1 N1=5/0 P1=3/2 | X1:409 Y1:201` | да | 0 | 0 | 26.1 |
| SEQ2-SIG | A | `F1=2/0 N1=5/3 P1=3/2 | X1:201 Y1:409` | `F1=2/1 N1=5/3 P1=3/4 | X1:201 Y1:201` | нет | 1 | 0 | 1.0 |
| SEQ2-SIG | B | `F1=2/0 N1=5/3 P1=3/2 | X1:201 Y1:409` | `F1=2/1 N1=5/3 P1=3/4 | X1:201 Y1:201` | нет | 1 | 0 | 51.3 |
| SEQ2-SIG | C | `F1=2/0 N1=5/3 P1=3/2 | X1:201 Y1:409` | `F1=2/0 N1=5/3 P1=3/2 | X1:201 Y1:409` | да | 0 | 0 | 22.2 |
| SEQ3-XY | A | `F1=2/0 N1=5/4 P1=3/1 | X1:201 X2:201 X3:409 Y1:409 Y2:409` | `F1=2/2 N1=5/15 P1=3/2 | X1:201 X2:201 X3:201 Y1:201 Y2:201` | нет | 10 | 3 | 1.1 |
| SEQ3-XY | B | `F1=2/0 N1=5/4 P1=3/1 | X1:201 X2:201 X3:409 Y1:409 Y2:409` | `F1=2/0 N1=5/5 P1=3/1 | X1:201 X2:409 X3:201 Y1:409 Y2:409` | нет | 0 | 1 | 102.2 |
| SEQ3-XY | C | `F1=2/0 N1=5/4 P1=3/1 | X1:201 X2:201 X3:409 Y1:409 Y2:409` | `F1=2/0 N1=5/4 P1=3/1 | X1:201 X2:201 X3:409 Y1:409 Y2:409` | да | 0 | 0 | 50.9 |
| SEQ3-YX | A | `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:201` | `F1=2/2 N1=5/15 P1=3/2 | X1:201 X2:201 X3:201 Y1:201 Y2:201` | нет | 10 | 3 | 1.3 |
| SEQ3-YX | B | `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:201` | `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:409` | нет | 0 | 0 | 101.7 |
| SEQ3-YX | C | `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:201` | `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:201` | да | 0 | 0 | 57.2 |
| SEQ3-SIG | A | `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:201` | `F1=2/2 N1=5/15 P1=3/2 | X1:201 X2:201 X3:201 Y1:201 Y2:201` | нет | 10 | 3 | 1.1 |
| SEQ3-SIG | B | `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:201` | `F1=2/1 N1=5/8 P1=3/1 | X1:201 X2:409 X3:201 Y1:201 Y2:409` | нет | 3 | 1 | 102.0 |
| SEQ3-SIG | C | `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:201` | `F1=2/1 N1=5/4 P1=3/0 | X1:409 X2:409 X3:201 Y1:201 Y2:201` | да | 0 | 0 | 51.7 |
| SEQ4-XY | A | `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | `F1=2/0 N1=1/0 P1=0/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | нет | 0 | 1 | 1.4 |
| SEQ4-XY | B | `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | `F1=2/0 N1=1/0 P1=0/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | нет | 0 | 1 | 309.3 |
| SEQ4-XY | C | `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | да | 0 | 0 | 84.7 |
| SEQ4-YX | A | `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | `F1=2/0 N1=1/0 P1=0/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | нет | 0 | 1 | 1.1 |
| SEQ4-YX | B | `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | `F1=2/0 N1=1/0 P1=0/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | нет | 0 | 1 | 303.5 |
| SEQ4-YX | C | `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | да | 0 | 0 | 85.3 |
| SEQ4-SIG | A | `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | `F1=2/0 N1=1/0 P1=0/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | нет | 0 | 1 | 1.3 |
| SEQ4-SIG | B | `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | `F1=2/0 N1=1/0 P1=0/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | нет | 0 | 1 | 202.8 |
| SEQ4-SIG | C | `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | `F1=2/0 N1=2/0 P1=1/0 | X1:201 X2:200 X3:200 X4:200 Y1:201 Y2:200` | да | 0 | 0 | 75.4 |

## Контрольные прогоны из задания (с. 16–17)

| Контроль | A | B | C |
|---|---|---|---|
| CTL-1 Контрольный прогон X/Y (с. 16) | ❌ Y отклонён: не хватает 1 × P1; у F1 доступны обе единицы … | ❌ второе нажатие ничего не меняет | ✅ |
| CTL-2 Частичная выдача E1 и отмена (с. 16) | ❌ после повтора E1: на складе N1=4, P1=2; после повтора E1: в резерве X N1=2, P1=1 … | ❌ после повтора E1: на складе N1=4, P1=2; после повтора E1: в резерве X N1=2, P1=1 … | ✅ |
| CTL-3 Гонка, первым X (с. 17) | ❌ успешен ровно один заказ; доступно {'N1': 1, 'P1': 2, 'F1': 2} … | ✅ | ✅ |
| CTL-4 Гонка, первым Y (с. 17) | ❌ успешен ровно один заказ; доступно {'N1': 2, 'P1': 3, 'F1': 1} … | ✅ | ✅ |
| CTL-5 Гонка по общему сигналу (с. 17) | ❌ успешен ровно один заказ; доступно как при одном из порядков | ❌ успешен ровно один заказ; доступно как при одном из порядков | ✅ |
| CTL-6 Потерянное подтверждение (с. 17) | ❌ повтор возвращает прежний ID; склад не изменился … | ❌ повтор возвращает прежний ID; другой состав с тем же ключом -> конфликт 409 | ✅ |

Подробно по каждой проверке: `controls.json`.

## Неверные прогоны (журналы в failures/)

- [A_SEQ1_XY_rep1](failures/A_SEQ1_XY_rep1.md): ответ Y1: ожидалось (409, '[{"available":1,"requested":3,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"N1":{"issued":0,"quantity":3,"reserved":3,"unit_price":1200}},"status":"reserved","total":4200}')
- [A_SEQ1_YX_rep1](failures/A_SEQ1_YX_rep1.md): ответ X1: ожидалось (409, '[{"available":2,"requested":4,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}')
- [A_SEQ1_SIG_rep1](failures/A_SEQ1_SIG_rep1.md): ответ Y1: ожидалось (409, '[{"available":1,"requested":3,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"N1":{"issued":0,"quantity":3,"reserved":3,"unit_price":1200}},"status":"reserved","total":4200}')
- [B_SEQ1_SIG_rep1](failures/B_SEQ1_SIG_rep1.md): ответ Y1: ожидалось (409, '[{"available":1,"requested":3,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"N1":{"issued":0,"quantity":3,"reserved":3,"unit_price":1200}},"status":"reserved","total":4200}')
- [A_SEQ2_XY_rep1](failures/A_SEQ2_XY_rep1.md): ответ Y1: ожидалось (409, '[{"available":1,"requested":2,"shortage":1,"sku":"P1"}]'), получено (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"P1":{"issued":0,"quantity":2,"reserved":2,"unit_price":800}},"status":"reserved","total":2200}')
- [A_SEQ2_YX_rep1](failures/A_SEQ2_YX_rep1.md): ответ X1: ожидалось (409, '[{"available":1,"requested":2,"shortage":1,"sku":"P1"}]'), получено (201, '{"items":{"N1":{"issued":0,"quantity":3,"reserved":3,"unit_price":1200},"P1":{"issued":0,"quantity":2,"reserved":2,"unit_price":800}},"status":"reserved","total":5200}')
- [A_SEQ2_SIG_rep1](failures/A_SEQ2_SIG_rep1.md): ответ Y1: ожидалось (409, '[{"available":1,"requested":2,"shortage":1,"sku":"P1"}]'), получено (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"P1":{"issued":0,"quantity":2,"reserved":2,"unit_price":800}},"status":"reserved","total":2200}')
- [B_SEQ2_SIG_rep1](failures/B_SEQ2_SIG_rep1.md): ответ Y1: ожидалось (409, '[{"available":1,"requested":2,"shortage":1,"sku":"P1"}]'), получено (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"P1":{"issued":0,"quantity":2,"reserved":2,"unit_price":800}},"status":"reserved","total":2200}')
- [A_SEQ3_XY_rep1](failures/A_SEQ3_XY_rep1.md): ответ X3: ожидалось (409,), получено (201, '{"items":{"N1":{"issued":0,"quantity":1,"reserved":1,"unit_price":1200}},"status":"reserved","total":1200}')
- [B_SEQ3_XY_rep1](failures/B_SEQ3_XY_rep1.md): ответ X2: ожидалось (201, '{"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}'), получено (409, '[{"available":1,"requested":4,"shortage":3,"sku":"N1"}]')
- [A_SEQ3_YX_rep1](failures/A_SEQ3_YX_rep1.md): ответ X1: ожидалось (409, '[{"available":2,"requested":4,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}')
- [B_SEQ3_YX_rep1](failures/B_SEQ3_YX_rep1.md): ответ Y2: ожидалось (201, '{"items":{"F1":{"issued":0,"quantity":1,"reserved":1,"unit_price":600},"N1":{"issued":0,"quantity":3,"reserved":3,"unit_price":1200}},"status":"reserved","total":4200}'), получено (409, '[{"available":2,"requested":3,"shortage":1,"sku":"N1"}]')
- [A_SEQ3_SIG_rep1](failures/A_SEQ3_SIG_rep1.md): ответ X1: ожидалось (409, '[{"available":2,"requested":4,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}')
- [B_SEQ3_SIG_rep1](failures/B_SEQ3_SIG_rep1.md): ответ X1: ожидалось (409, '[{"available":2,"requested":4,"shortage":2,"sku":"N1"}]'), получено (201, '{"items":{"N1":{"issued":0,"quantity":4,"reserved":4,"unit_price":1200},"P1":{"issued":0,"quantity":1,"reserved":1,"unit_price":800}},"status":"reserved","total":5600}')
- [A_SEQ4_XY_rep1](failures/A_SEQ4_XY_rep1.md): ответ X3: ожидалось (200, '{"items":{"N1":{"issued":1,"quantity":3,"reserved":2,"unit_price":1200},"P1":{"issued":1,"quantity":2,"reserved":1,"unit_price":800}},"status":"partially_issued","total":5200}'), получено (200, '{"items":{"N1":{"issued":2,"quantity":3,"reserved":1,"unit_price":1200},"P1":{"issued":2,"quantity":2,"reserved":0,"unit_price":800}},"status":"partially_issued","total":5200}')
- [B_SEQ4_XY_rep1](failures/B_SEQ4_XY_rep1.md): ответ X3: ожидалось (200, '{"items":{"N1":{"issued":1,"quantity":3,"reserved":2,"unit_price":1200},"P1":{"issued":1,"quantity":2,"reserved":1,"unit_price":800}},"status":"partially_issued","total":5200}'), получено (200, '{"items":{"N1":{"issued":2,"quantity":3,"reserved":1,"unit_price":1200},"P1":{"issued":2,"quantity":2,"reserved":0,"unit_price":800}},"status":"partially_issued","total":5200}')
- [A_SEQ4_YX_rep1](failures/A_SEQ4_YX_rep1.md): ответ X3: ожидалось (200, '{"items":{"N1":{"issued":1,"quantity":3,"reserved":2,"unit_price":1200},"P1":{"issued":1,"quantity":2,"reserved":1,"unit_price":800}},"status":"partially_issued","total":5200}'), получено (200, '{"items":{"N1":{"issued":2,"quantity":3,"reserved":1,"unit_price":1200},"P1":{"issued":2,"quantity":2,"reserved":0,"unit_price":800}},"status":"partially_issued","total":5200}')
- [B_SEQ4_YX_rep1](failures/B_SEQ4_YX_rep1.md): ответ X3: ожидалось (200, '{"items":{"N1":{"issued":1,"quantity":3,"reserved":2,"unit_price":1200},"P1":{"issued":1,"quantity":2,"reserved":1,"unit_price":800}},"status":"partially_issued","total":5200}'), получено (200, '{"items":{"N1":{"issued":2,"quantity":3,"reserved":1,"unit_price":1200},"P1":{"issued":2,"quantity":2,"reserved":0,"unit_price":800}},"status":"partially_issued","total":5200}')
- [A_SEQ4_SIG_rep1](failures/A_SEQ4_SIG_rep1.md): ответ X3: ожидалось (200, '{"items":{"N1":{"issued":1,"quantity":3,"reserved":2,"unit_price":1200},"P1":{"issued":1,"quantity":2,"reserved":1,"unit_price":800}},"status":"partially_issued","total":5200}'), получено (200, '{"items":{"N1":{"issued":2,"quantity":3,"reserved":1,"unit_price":1200},"P1":{"issued":2,"quantity":2,"reserved":0,"unit_price":800}},"status":"partially_issued","total":5200}')
- [B_SEQ4_SIG_rep1](failures/B_SEQ4_SIG_rep1.md): ответ X3: ожидалось (200, '{"items":{"N1":{"issued":1,"quantity":3,"reserved":2,"unit_price":1200},"P1":{"issued":1,"quantity":2,"reserved":1,"unit_price":800}},"status":"partially_issued","total":5200}'), получено (200, '{"items":{"N1":{"issued":2,"quantity":3,"reserved":1,"unit_price":1200},"P1":{"issued":2,"quantity":2,"reserved":0,"unit_price":800}},"status":"partially_issued","total":5200}')

Файлы: `summary.csv` (одна строка на прогон), `runs.jsonl` (входы, ожидание, факт, полная трасса), `inputs.json` (склад, последовательности, параметры), `controls.json`.
