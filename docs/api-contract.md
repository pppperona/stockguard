# StockGuard API contract (proposed v1)
Base /api. JSON. Quantities are positive integers; money in integer KZT.

GET /products -> array of {sku,name,physical,reserved,available,price}
GET /orders -> array of orders
GET /orders/{id} -> order
POST /orders -> body {items:[{sku,quantity}]} ; aggregate duplicate SKUs; atomic reserve; return order (201).
POST /orders/{id}/issue -> body {items:[{sku,quantity}]} ; atomic partial/full issue; return updated order.
POST /orders/{id}/cancel -> body {} ; release only remaining reserve; return updated order.
GET /history -> array of {id,order_id,operation,created_at,items:[{sku,physical_delta,reserved_delta}]}
POST /demo/reset -> reset demo data only; never expose in production.

Order: {id,status,total,items:[{sku,quantity,issued,reserved,unit_price}]}. Status: reserved, partially_issued, issued, cancelled. Cancelled orders may retain issued quantities.
All order mutation requests require Idempotency-Key header. Same key + same operation/payload returns original response; changed payload or operation returns 409. Persist key and successful result in same transaction. Client retains key across retry, generates a new key for a new action.
Errors: 409 {code,message,deficits:[{sku,requested,available,shortage}]} for insufficient stock; 409 for state/key conflicts; 422 for invalid input. No partial mutations on failure. Use database transactions and deterministic SKU locking. Frontend refreshes inventory after mutations.
