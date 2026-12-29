from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from storeos_forecast.backtest import compute_metrics, rolling_origins
from storeos_forecast.config import EngineConfig
from storeos_forecast.models import eligible_models
from storeos_forecast.selection import select_model


def test_rolling_origins_no_overlap_or_leakage():
    origins = rolling_origins(365, 28, 4, 28)
    assert len(origins) == 4
    for o in origins:
        assert o.train_end == o.test_start
        assert o.test_end - o.test_start == 28
        assert o.test_end <= 365
    for a, b in zip(origins, origins[1:]):
        assert b.test_start == a.test_end


def test_rolling_origins_insufficient_history():
    assert rolling_origins(40, 28, 4, 28) == []


def test_metrics_sign_and_bias():
    a = np.array([10.0, 10.0])
    p = np.array([8.0, 12.0])
    m = compute_metrics(a, p, 2.0)
    assert m["mae"] == 2.0
    assert m["rmse"] == 2.0
    assert m["wape"] == pytest.approx(0.2)
    assert abs(m["bias"]) < 1e-12
    assert m["mase"] == pytest.approx(1.0)


def test_eligible_models_respect_history_and_class():
    cfg = EngineConfig()
    assert eligible_models("Smooth", 10, cfg) == ["Mean"]
    assert "Croston" in eligible_models("Intermittent", 100, cfg)
    assert "LightGBM" not in eligible_models("Intermittent", 100, cfg)
    assert "LightGBM" in eligible_models("Smooth", 100, cfg)


def test_selection_fallback_short_history():
    res = select_model(np.array([1.0, 2.0, 3.0]), "Limited History", EngineConfig())
    assert res.selected_model == "Mean"
    assert res.fallback is True
    assert "cold-start" in res.justification


def test_selection_runs_tournament_without_leakage(smooth_history):
    res = select_model(smooth_history.values, "Smooth", EngineConfig())
    assert res.fallback is False
    assert res.selected_model in res.results
    assert res.n_origins >= 2
    assert all(v["n_eval_points"] == 28 * res.n_origins for v in res.results.values())


def test_selection_zero_demand_fallback():
    res = select_model(np.zeros(200), "Zero Demand", EngineConfig())
    assert res.selected_model in ("Mean", "SeasonalNaive", "SES")
    assert all(np.isclose(v["mae"], 0.0) for v in res.results.values() if v["n_eval_points"] > 0)
