from __future__ import annotations

import numpy as np
import pytest

from storeos_forecast.backtest import rolling_origins
from storeos_forecast.errors import ValidationError
from storeos_forecast.preprocessing import align_history, normalize_timestamp
from storeos_forecast.schemas import ForecastRequest
from storeos_forecast.service import ForecastService


def test_short_history_never_crashes():
    svc = ForecastService()
    for n in (0, 1, 2, 5, 13, 14, 27, 28):
        req = ForecastRequest(
            merchant_id="m", shop_id="s", product_id="p", variant_id="v",
            history=[2.0] * n, horizon_days=14,
        )
        out = svc.forecast(req)
        assert len(out["forecast"]["P50"]) == 14
        assert np.all(np.isfinite(out["forecast"]["P50"]))
        assert np.all(np.array(out["forecast"]["P10"]) <= np.array(out["forecast"]["P90"]))


def test_all_zero_history():
    svc = ForecastService()
    req = ForecastRequest(
        merchant_id="m", shop_id="s", product_id="p", variant_id="v",
        history=[0.0] * 120, horizon_days=28,
    )
    out = svc.forecast(req)
    assert out["demand_class"] == "Zero Demand"
    assert np.all(np.array(out["forecast"]["P50"]) == 0.0)
    assert out["replenishment"]["recommended_order"] == 0


def test_negative_demand_clipped_by_models_but_kept_in_history():
    svc = ForecastService()
    req = ForecastRequest(
        merchant_id="m", shop_id="s", product_id="p", variant_id="v",
        history=[3.0] * 60 + [-2.0] + [3.0] * 60, horizon_days=7,
    )
    out = svc.forecast(req)
    assert np.all(np.array(out["forecast"]["P50"]) >= 0.0)


def test_nan_and_inf_history_rejected_or_cleaned():
    svc = ForecastService()
    with pytest.raises((ValidationError, ValueError)):
        ForecastRequest(
            merchant_id="m", shop_id="s", product_id="p", variant_id="v",
            history=[float("nan")] * 30,
        )
    with pytest.raises(ValidationError):
        align_history([float("nan"), 3.0, float("inf"), 4.0], None, None)


def test_horizon_bounds_and_force_model():
    svc = ForecastService()
    req = ForecastRequest(
        merchant_id="m", shop_id="s", product_id="p", variant_id="v",
        history=[2.0] * 120, horizon_days=7, force_model="SES",
    )
    out = svc.forecast(req)
    assert out["model_selection"]["selected_model"] == "SES"
    assert out["model_selection"]["forced"] is True


def test_monthly_gap_alignment():
    vals = [1.0, 2.0, 3.0]
    dates = [normalize_timestamp(x) for x in ("2026-01-01T00:00:00Z",
                                              "2026-01-05T00:00:00Z",
                                              "2026-01-08T00:00:00Z")]
    demand, censored, dt = align_history(vals, dates, None)
    assert len(demand) == 8
    assert demand.iloc[0] == 1.0
    assert demand.iloc[4] == 2.0
    assert demand.iloc[7] == 3.0


def test_rolling_origin_bounds_extreme():
    assert rolling_origins(0, 28, 4, 28) == []
    assert rolling_origins(200, 28, 20, 28)
