from __future__ import annotations

import logging
import os
import time
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.responses import JSONResponse

from .adapters.shopify import ShopifyAdapter
from .config import EngineConfig
from .errors import StoreOSForecastError, TenantIsolationError
from .schemas import BatchForecastRequest, ForecastRequest, ShopifyIngestRequest, TenantContext
from .service import ForecastService
from .storage import TenantStore

logger = logging.getLogger("storeos.api")
STARTED_AT = time.time()

DB_PATH = os.getenv("STOREOS_DB_PATH", "storeos_forecast.db")
config = EngineConfig.from_env()
store = TenantStore(DB_PATH) if os.getenv("STOREOS_ENABLE_DB", "1") == "1" else None
service = ForecastService(config, store)
adapter = ShopifyAdapter(store, config.default_timezone, config.assume_tz_if_naive)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logging.basicConfig(
        level=os.getenv("STOREOS_LOG_LEVEL", "INFO"),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    yield


app = FastAPI(
    title="StoreOS Inventory Forecasting Service",
    version="1.0.0",
    lifespan=lifespan,
)


@app.exception_handler(StoreOSForecastError)
async def domain_exception_handler(request, exc: StoreOSForecastError):
    return JSONResponse(status_code=exc.status_code, content={"error": type(exc).__name__, "detail": str(exc)})


def optional_tenant_headers(
    x_merchant_id: str | None = Header(None),
    x_shop_id: str | None = Header(None),
) -> TenantContext | None:
    if x_merchant_id and x_shop_id:
        return TenantContext(merchant_id=x_merchant_id, shop_id=x_shop_id)
    if x_merchant_id or x_shop_id:
        raise HTTPException(status_code=401, detail="both X-Merchant-ID and X-Shop-ID headers are required")
    return None


def require_header_tenant(ctx: TenantContext | None = Depends(optional_tenant_headers)) -> TenantContext:
    if ctx is None:
        raise HTTPException(status_code=401, detail="X-Merchant-ID and X-Shop-ID headers are required")
    return ctx


def resolve_body_tenant(ctx: TenantContext | None, merchant_id: str, shop_id: str) -> TenantContext:
    if ctx is not None:
        if ctx.merchant_id != merchant_id or ctx.shop_id != shop_id:
            raise TenantIsolationError("body tenant does not match authenticated tenant")
        return ctx
    return TenantContext(merchant_id=merchant_id, shop_id=shop_id)


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "service": "storeos-inventory-forecasting",
        "version": "1.0.0",
        "uptime_seconds": round(time.time() - STARTED_AT, 2),
        "database_enabled": store is not None,
    }


@app.post("/v1/forecast")
def post_forecast(req: ForecastRequest,
                  ctx: TenantContext | None = Depends(optional_tenant_headers)) -> dict:
    tenant = resolve_body_tenant(ctx, req.merchant_id, req.shop_id)
    return service.forecast(req)


@app.post("/v1/forecast/batch")
def post_forecast_batch(req: BatchForecastRequest,
                        ctx: TenantContext | None = Depends(optional_tenant_headers)) -> dict:
    tenant = resolve_body_tenant(ctx, req.merchant_id, req.shop_id)
    return service.forecast_batch(tenant, req.requests)


@app.post("/v1/forecast/from-store")
def post_forecast_from_store(
    product_id: str = Query(...), variant_id: str = Query(...),
    horizon_days: int | None = Query(None),
    ctx: TenantContext = Depends(require_header_tenant),
) -> dict:
    if store is None:
        raise HTTPException(status_code=503, detail="database is disabled")
    req = ForecastRequest(
        merchant_id=ctx.merchant_id, shop_id=ctx.shop_id,
        product_id=product_id, variant_id=variant_id,
        history=[], horizon_days=horizon_days,
    )
    return service.forecast(req)


@app.post("/v1/ingest/shopify")
def post_ingest_shopify(req: ShopifyIngestRequest,
                        ctx: TenantContext | None = Depends(optional_tenant_headers)) -> dict:
    tenant = resolve_body_tenant(ctx, req.merchant_id, req.shop_id)
    return adapter.ingest(req.model_dump(), tenant)


@app.get("/v1/inventory/{variant_id}")
def get_inventory(variant_id: str, ctx: TenantContext = Depends(require_header_tenant)) -> dict:
    if store is None:
        raise HTTPException(status_code=503, detail="database is disabled")
    state = store.get_inventory_state(ctx, variant_id)
    if state is None:
        raise HTTPException(status_code=404, detail="inventory state not found")
    return state.model_dump()


@app.post("/v1/purchase-orders")
def create_po(
    product_id: str = Query(...), variant_id: str = Query(...),
    quantity: int = Query(..., gt=0), notes: str | None = Query(None),
    ctx: TenantContext = Depends(require_header_tenant),
) -> dict:
    if store is None:
        raise HTTPException(status_code=503, detail="database is disabled")
    return store.create_po(ctx, product_id, variant_id, quantity, notes)


@app.get("/v1/purchase-orders")
def list_pos(variant_id: str | None = Query(None),
             ctx: TenantContext = Depends(require_header_tenant)) -> dict:
    if store is None:
        raise HTTPException(status_code=503, detail="database is disabled")
    return {"tenant": ctx.model_dump(), "purchase_orders": store.list_pos(ctx, variant_id)}
