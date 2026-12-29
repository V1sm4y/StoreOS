from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from storeos_forecast import api
from storeos_forecast.adapters.shopify import ShopifyAdapter
from storeos_forecast.schemas import ForecastRequest
from storeos_forecast.service import ForecastService
from storeos_forecast.storage import TenantStore


@pytest.fixture
def client(monkeypatch):
    mem = TenantStore(":memory:")
    monkeypatch.setattr(api, "store", mem)
    monkeypatch.setattr(api, "service", ForecastService(api.config, mem))
    monkeypatch.setattr(api, "adapter", ShopifyAdapter(mem))
    return TestClient(api.app)


def test_health_endpoint(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
    assert "uptime_seconds" in r.json()


def test_forecast_endpoint_and_schema(client):
    history = np.random.default_rng(1).poisson(8, 200).tolist()
    payload = {
        "merchant_id": "mA", "shop_id": "sA", "product_id": "P1", "variant_id": "V1",
        "history": history, "horizon_days": 14,
    }
    r = client.post("/v1/forecast", json=payload,
                    headers={"X-Merchant-ID": "mA", "X-Shop-ID": "sA"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["forecast"]["P10"]) == 14
    assert len(body["forecast"]["P50"]) == 14
    assert len(body["forecast"]["P90"]) == 14
    assert all(p10 <= p50 <= p90 for p10, p50, p90 in zip(
        body["forecast"]["P10"], body["forecast"]["P50"], body["forecast"]["P90"]))
    assert "explanation" in body["replenishment"]


def test_forecast_rejects_tenant_mismatch(client):
    payload = {"merchant_id": "mA", "shop_id": "sA", "product_id": "P1",
               "variant_id": "V1", "history": [1.0] * 100}
    r = client.post("/v1/forecast", json=payload,
                    headers={"X-Merchant-ID": "mB", "X-Shop-ID": "sA"})
    assert r.status_code == 403
    assert r.json()["error"] == "TenantIsolationError"


def test_forecast_rejects_naive_timestamp(client):
    payload = {"merchant_id": "mA", "shop_id": "sA", "product_id": "P1",
               "variant_id": "V1", "history": [1.0] * 5,
               "timestamps": ["2026-01-01T00:00:00"] * 5}
    r = client.post("/v1/forecast", json=payload)
    assert r.status_code == 422


def test_ingest_and_store_forecast_isolation(client):
    headers = {"X-Merchant-ID": "mA", "X-Shop-ID": "sA"}
    payload = {
        "merchant_id": "mA", "shop_id": "sA", "source": "mock",
        "sales_events": [
            {"product_id": "P1", "variant_id": "V1",
             "timestamp": f"2026-01-{d:02d}T12:00:00Z", "units_sold": 4,
             "event_id": f"e{d}"}
            for d in range(1, 29)
        ],
        "inventory_events": [
            {"product_id": "P1", "variant_id": "V1", "on_hand_inventory": 40,
             "supplier_lead_time": 5, "case_pack": 6}
        ],
    }
    r = client.post("/v1/ingest/shopify", json=payload, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["sales"]["inserted"] == 28
    r = client.post("/v1/forecast/from-store?product_id=P1&variant_id=V1", headers=headers)
    assert r.status_code == 200
    assert r.json()["history_days"] == 28
    other = {"X-Merchant-ID": "mB", "X-Shop-ID": "sA"}
    assert client.get("/v1/inventory/V1", headers=other).status_code == 404
    assert client.post("/v1/forecast/from-store?product_id=P1&variant_id=V1",
                       headers=other).status_code == 200
    assert client.post("/v1/forecast/from-store?product_id=P1&variant_id=V1").status_code == 401


def test_service_end_to_end_without_store(smooth_history):
    svc = ForecastService()
    req = ForecastRequest(
        merchant_id="m", shop_id="s", product_id="P", variant_id="V",
        history=smooth_history.tolist(),
    )
    res = svc.forecast(req)
    assert res["model_selection"]["selected_model"] is not None
    assert res["replenishment"]["reorder_point"] > 0
