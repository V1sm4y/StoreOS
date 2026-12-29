from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from storeos_forecast.config import EngineConfig
from storeos_forecast.schemas import TenantContext
from storeos_forecast.service import ForecastService
from storeos_forecast.storage import TenantStore


@pytest.fixture
def config():
    return EngineConfig()


@pytest.fixture
def tenant():
    return TenantContext(merchant_id="merchant-A", shop_id="shop-A")


@pytest.fixture
def store():
    return TenantStore(":memory:")


@pytest.fixture
def service(store, config):
    return ForecastService(config, store)


@pytest.fixture
def smooth_history():
    rng = np.random.default_rng(7)
    return pd.Series(rng.poisson(12, 365).astype(float))


@pytest.fixture
def intermittent_history():
    rng = np.random.default_rng(11)
    active = rng.random(365) < 0.25
    sizes = rng.poisson(3, 365)
    return pd.Series(np.where(active, sizes, 0.0))


@pytest.fixture
def mock_shopify_payload():
    return {
        "merchant_id": "merchant-A",
        "shop_id": "shop-A",
        "orders": [
            {
                "id": "#1001",
                "created_at": "2026-01-01T10:15:00-05:00",
                "line_items": [
                    {"variant_id": "gid://shopify/ProductVariant/101",
                     "product_id": "gid://shopify/Product/10", "quantity": 3},
                    {"variant_id": "gid://shopify/ProductVariant/101",
                     "product_id": "gid://shopify/Product/10", "quantity": 3},
                ],
                "refunds": [
                    {"created_at": "2026-01-02T12:00:00Z",
                     "refund_line_items": [
                         {"variant_id": "gid://shopify/ProductVariant/101", "quantity": 1}
                     ]}
                ],
            }
        ],
        "inventory_levels": [
            {"variant_id": "gid://shopify/ProductVariant/101",
             "product_id": "gid://shopify/Product/10",
             "on_hand": 120, "reserved": 20, "incoming": 48, "backordered": 5,
             "lead_time_days": 7, "lead_time_std": 1.5,
             "unit_cost": 4.5, "case_pack": 12, "moq": 24, "category": "Beverage"},
        ],
    }
