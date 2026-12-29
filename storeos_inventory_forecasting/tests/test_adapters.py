from __future__ import annotations

from datetime import datetime, timezone

import pytest

from storeos_forecast.adapters.shopify import ShopifyAdapter
from storeos_forecast.errors import TenantIsolationError, ValidationError
from storeos_forecast.preprocessing import (
    aggregate_daily_sales, deduplicate_events, normalize_timestamp, to_daily_series,
)
from storeos_forecast.schemas import TenantContext


def test_timestamp_normalization_and_naive_rejection():
    dt = normalize_timestamp("2026-01-01T10:15:00-05:00")
    assert dt == datetime(2026, 1, 1, 15, 15, tzinfo=timezone.utc)
    with pytest.raises(ValidationError):
        normalize_timestamp("2026-01-01T10:15:00", assume_tz_if_naive=False)


def test_shopify_adapter_parses_orders_refunds_inventory(mock_shopify_payload, store):
    tenant = TenantContext(merchant_id="merchant-A", shop_id="shop-A")
    adapter = ShopifyAdapter(store)
    result = adapter.ingest(mock_shopify_payload, tenant)
    assert result["sales"] == {"inserted": 3, "duplicates": 0, "rejected": 0}
    repeated = adapter.ingest(mock_shopify_payload, tenant)
    assert repeated["sales"] == {"inserted": 0, "duplicates": 3, "rejected": 0}
    demand, censored = adapter.load_history(tenant, "101")
    assert demand.loc["2026-01-01"] == 6.0
    assert demand.loc["2026-01-02"] == -1.0
    state = store.get_inventory_state(tenant, "101")
    assert state.on_hand_inventory == 120
    assert state.reserved_inventory == 20
    assert state.case_pack == 12


def test_shopify_adapter_rejects_cross_tenant_payload(mock_shopify_payload, store):
    adapter = ShopifyAdapter(store)
    other = TenantContext(merchant_id="merchant-B", shop_id="shop-B")
    with pytest.raises(TenantIsolationError):
        adapter.ingest(mock_shopify_payload, other)


def test_aggregate_fills_missing_days_and_handles_duplicates():
    events = [
        {"merchant_id": "m", "shop_id": "s", "product_id": "p", "variant_id": "v",
         "timestamp": "2026-01-01T10:00:00Z", "units_sold": 2, "event_id": "e1"},
        {"merchant_id": "m", "shop_id": "s", "product_id": "p", "variant_id": "v",
         "timestamp": "2026-01-01T11:00:00Z", "units_sold": 2, "event_id": "e1"},
        {"merchant_id": "m", "shop_id": "s", "product_id": "p", "variant_id": "v",
         "timestamp": "2026-01-04T11:00:00Z", "units_sold": 1, "event_id": "e2"},
    ]
    import pandas as pd
    df = pd.DataFrame(events)
    cleaned, n_dup = deduplicate_events(df)
    assert n_dup == 1
    agg = aggregate_daily_sales(df)
    assert len(agg) == 4
    assert agg.loc[0, "units_sold"] == 2
    assert agg.loc[1, "units_sold"] == 0
    assert agg.loc[3, "units_sold"] == 1


def test_to_daily_series_strict_tenant_scope():
    import pandas as pd
    df = pd.DataFrame([
        {"merchant_id": "m1", "shop_id": "s1", "product_id": "p", "variant_id": "v",
         "timestamp": "2026-01-01T00:00:00Z", "units_sold": 5},
        {"merchant_id": "m2", "shop_id": "s1", "product_id": "p", "variant_id": "v",
         "timestamp": "2026-01-01T00:00:00Z", "units_sold": 99},
    ])
    demand, _ = to_daily_series(df, "m1", "s1", "v")
    assert demand.iloc[0] == 5
