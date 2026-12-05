import os
import json
import uuid
from pathlib import Path
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import FastAPI, Header, Request
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.encoders import jsonable_encoder
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, StrictInt
from sqlalchemy import create_engine, text

def database_url():
    # Хостинги (Render и др.) отдают postgres:// или postgresql:// — SQLAlchemy нужен драйвер psycopg 3.
    url = os.environ.get("DATABASE_URL", "postgresql+psycopg://stockguard:local_demo_only@localhost:5432/stockguard")
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url

engine = create_engine(database_url(), pool_pre_ping=True)
DATA = Path(__file__).resolve().parents[1] / "data" / "products.json"
if not DATA.exists():
    DATA = Path(__file__).resolve().parents[2] / "data" / "products.json"

# A single database transaction lock serializes demo warehouse mutations,
# including idempotency lookup, across independent processes and sessions.
def lock(c):
    c.execute(text("SELECT pg_advisory_xact_lock(729104)"))

def seed(c):
    for p in json.loads(DATA.read_text(encoding="utf-8")):
        c.execute(text("INSERT INTO products(sku,name,physical,reserved,price) VALUES(:sku,:name,:physical,0,:price) ON CONFLICT DO NOTHING"), p)

@asynccontextmanager
async def lifespan(app):
    with engine.begin() as c:
        lock(c)
        c.execute(text("CREATE TABLE IF NOT EXISTS products(sku TEXT PRIMARY KEY,name TEXT NOT NULL,physical INTEGER NOT NULL,reserved INTEGER NOT NULL,price INTEGER NOT NULL,CHECK(physical>=reserved AND reserved>=0))"))
        c.execute(text("CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,body JSONB NOT NULL)"))
        c.execute(text("CREATE TABLE IF NOT EXISTS operations(key TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,response JSONB NOT NULL)"))
        c.execute(text("CREATE TABLE IF NOT EXISTS history(seq BIGSERIAL PRIMARY KEY,body JSONB NOT NULL)"))
        seed(c)
    yield

app = FastAPI(title="StockGuard", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS_ORIGINS","http://localhost:5173,http://127.0.0.1:5173").split(","), allow_methods=["*"], allow_headers=["*"])

class Problem(Exception):
    def __init__(self, status, code, message, deficits=None):
        self.status = status
        self.body = {"code":code,"message":message,"deficits":deficits or []}

@app.exception_handler(Problem)
async def problem_handler(request: Request, exc: Problem):
    return JSONResponse(status_code=exc.status, content=exc.body)

@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    detail = jsonable_encoder(exc.errors(), exclude={"ctx", "input"})
    return JSONResponse(status_code=422, content={
        "code": "validation_error",
        "message": "Invalid request fields",
        "detail": detail,
        "deficits": [],
    })

class Item(BaseModel):
    sku: str = Field(min_length=1)
    quantity: Annotated[StrictInt, Field(gt=0, le=2147483647)]

class Items(BaseModel):
    items: list[Item] = Field(min_length=1)

Key = Annotated[str, Header(alias="Idempotency-Key", min_length=1, max_length=200)]

def aggregate(body):
    result = {}
    for item in body.items:
        result[item.sku] = result.get(item.sku,0) + item.quantity
    return dict(sorted(result.items()))

def products(c):
    return [dict(r) for r in c.execute(text("SELECT sku,name,physical,reserved,physical-reserved AS available,price FROM products ORDER BY sku")).mappings()]

def get_order(c, oid):
    result = c.execute(text("SELECT body FROM orders WHERE id=:id"),{"id":oid}).scalar_one_or_none()
    if result is None:
        raise Problem(404,"not_found","Order not found")
    return result

def save_order(c, order):
    c.execute(text("INSERT INTO orders(id,body) VALUES(:id,CAST(:body AS jsonb)) ON CONFLICT(id) DO UPDATE SET body=EXCLUDED.body"),{"id":order["id"],"body":json.dumps(order)})

def change(c, sku, physical, reserved):
    c.execute(text("UPDATE products SET physical=physical+:p,reserved=reserved+:r WHERE sku=:sku"),{"p":physical,"r":reserved,"sku":sku})
    return {"sku":sku,"physical_delta":physical,"reserved_delta":reserved}

def log(c, oid, op, changes):
    body = {"id":str(uuid.uuid4()),"order_id":oid,"operation":op,"created_at":datetime.now(timezone.utc).isoformat(),"items":changes}
    c.execute(text("INSERT INTO history(body) VALUES(CAST(:body AS jsonb))"),{"body":json.dumps(body)})

def mutate(key, op, payload, action, status=200):
    fingerprint = json.dumps([op,payload],sort_keys=True,separators=(",",":"))
    with engine.begin() as c:
        lock(c)
        previous = c.execute(text("SELECT fingerprint,response FROM operations WHERE key=:key"),{"key":key}).mappings().first()
        if previous:
            if previous["fingerprint"] != fingerprint:
                raise Problem(409,"key_conflict","Idempotency key already used for another request")
            return JSONResponse(status_code=status,content=previous["response"])
        result = action(c)
        c.execute(text("INSERT INTO operations(key,fingerprint,response) VALUES(:key,:fp,CAST(:body AS jsonb))"),{"key":key,"fp":fingerprint,"body":json.dumps(result)})
    return JSONResponse(status_code=status,content=result)

@app.get("/api/products")
def list_products():
    with engine.connect() as c:
        return products(c)

@app.get("/api/orders")
def list_orders():
    with engine.connect() as c:
        return list(c.execute(text("SELECT body FROM orders ORDER BY (body->>'created_at') DESC NULLS LAST, id")).scalars())

@app.get("/api/orders/{oid}")
def order_detail(oid: str):
    with engine.connect() as c:
        return get_order(c,oid)

@app.post("/api/orders",status_code=201)
def reserve(body: Items, key: Key):
    quantities = aggregate(body)
    def action(c):
        stock = {p["sku"]:p for p in products(c)}
        deficits = []
        for sku,q in quantities.items():
            if sku not in stock:
                raise Problem(422,"unknown_sku",f"Unknown SKU: {sku}")
            a = stock[sku]["available"]
            if q>a:
                deficits.append({"sku":sku,"requested":q,"available":a,"shortage":q-a})
        if deficits:
            raise Problem(409,"insufficient_stock","Not enough available stock",deficits)
        order = {"id":str(uuid.uuid4()),"status":"reserved","created_at":datetime.now(timezone.utc).isoformat(),"total":sum(q*stock[s]["price"] for s,q in quantities.items()),"items":[{"sku":s,"quantity":q,"issued":0,"reserved":q,"unit_price":stock[s]["price"]} for s,q in quantities.items()]}
        changes = [change(c,s,0,q) for s,q in quantities.items()]
        save_order(c,order)
        log(c,order["id"],"reserve",changes)
        return order
    return mutate(key,"reserve",quantities,action,201)

@app.post("/api/orders/{oid}/issue")
def issue(oid: str, body: Items, key: Key):
    quantities = aggregate(body)
    def action(c):
        order = get_order(c,oid)
        if order["status"] not in ("reserved","partially_issued"):
            raise Problem(409,"state_conflict","Order has no active reserve")
        lines = {i["sku"]:i for i in order["items"]}
        deficits = []
        for s,q in quantities.items():
            a = lines.get(s,{}).get("reserved",0)
            if q>a:
                deficits.append({"sku":s,"requested":q,"available":a,"shortage":q-a})
        if deficits:
            raise Problem(409,"insufficient_reserve","Requested quantity exceeds order reserve",deficits)
        changes = []
        for s,q in quantities.items():
            lines[s]["issued"] += q
            lines[s]["reserved"] -= q
            changes.append(change(c,s,-q,-q))
        order["status"] = "partially_issued" if any(i["reserved"] for i in lines.values()) else "issued"
        save_order(c,order)
        log(c,oid,"issue",changes)
        return order
    return mutate(key,"issue:"+oid,quantities,action)

@app.post("/api/orders/{oid}/cancel")
def cancel(oid: str, key: Key):
    def action(c):
        order = get_order(c,oid)
        if order["status"] not in ("reserved","partially_issued"):
            raise Problem(409,"state_conflict","Order has no active reserve")
        changes = []
        for i in order["items"]:
            if i["reserved"]:
                changes.append(change(c,i["sku"],0,-i["reserved"]))
                i["reserved"] = 0
        order["status"] = "cancelled"
        save_order(c,order)
        log(c,oid,"cancel",changes)
        return order
    return mutate(key,"cancel:"+oid,{},action)

@app.get("/api/history")
def history():
    with engine.connect() as c:
        return list(c.execute(text("SELECT body FROM history ORDER BY seq")).scalars())

@app.post("/api/demo/reset")
def reset():
    if os.getenv("DEMO_MODE") != "1":
        raise Problem(403,"disabled","Demo reset disabled")
    with engine.begin() as c:
        lock(c)
        c.execute(text("TRUNCATE history,operations,orders,products RESTART IDENTITY"))
        seed(c)
        return {"products":products(c)}

@app.get("/health")
def health():
    with engine.connect() as c:
        c.execute(text("SELECT 1"))
    return {"status":"ok"}
