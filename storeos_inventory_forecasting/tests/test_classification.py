from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from storeos_forecast.classification import (
    ADI_THRESHOLD, CV2_THRESHOLD, autocorrelation, classify_demand,
)


def test_smooth_classification():
    profile = classify_demand(np.full(100, 5.0))
    assert profile.demand_class == "Smooth"
    assert profile.adi == 1.0
    assert profile.cv_squared == 0.0
    assert profile.zero_demand_ratio == 0.0


def test_intermittent_classification():
    y = np.array([5.0, 0, 0, 0, 5.0, 0, 0, 0, 5.0, 0, 0, 0] * 10)
    profile = classify_demand(y)
    assert profile.demand_class == "Intermittent"
    assert abs(profile.adi - 4.0) < 1e-6
    assert profile.cv_squared == 0.0


def test_erratic_classification():
    rng = np.random.default_rng(3)
    y = rng.negative_binomial(0.7, 0.7 / (0.7 + 8), 300).astype(float)
    profile = classify_demand(y)
    assert profile.demand_class == "Erratic"
    assert profile.cv_squared > CV2_THRESHOLD
    assert profile.adi <= ADI_THRESHOLD


def test_lumpy_classification():
    y = np.zeros(300)
    y[[10, 75, 140, 205, 270]] = [2, 25, 3, 30, 1]
    profile = classify_demand(y)
    assert profile.demand_class == "Lumpy"
    assert profile.adi > ADI_THRESHOLD
    assert profile.cv_squared > CV2_THRESHOLD


def test_zero_and_limited_history():
    assert classify_demand(np.zeros(60)).demand_class == "Zero Demand"
    assert classify_demand([5.0] * 5).demand_class == "Limited History"
    assert classify_demand([5.0, 0, 0]).demand_class == "Limited History"


def test_single_nonzero_does_not_become_smooth():
    y = np.zeros(60)
    y[10] = 9.0
    p = classify_demand(y)
    assert p.demand_class == "Limited History"
    assert p.cv_squared is None


def test_boundary_thresholds_use_inclusive_low_sector():
    y = np.array([0.5, 30.0] * 50)
    p = classify_demand(y)
    assert p.adi == 1.0
    assert p.cv_squared > CV2_THRESHOLD
    assert p.demand_class == "Erratic"


def test_censored_periods_excluded_from_adi():
    y = np.zeros(100)
    y[50] = 4.0
    y[75] = 4.0
    censored = np.zeros(100, dtype=bool)
    censored[:40] = True
    p = classify_demand(y, censored)
    assert p.n_censored == 40
    assert p.adi == 30.0
    assert p.demand_class == "Intermittent"


def test_autocorrelation_and_sufficiency():
    short = np.array([1.0, 2.0, 3.0] * 7)
    assert autocorrelation(short, 7) is None
    assert autocorrelation(short, 3) is not None
    seasonal = np.array([1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0] * 20)
    profile = classify_demand(seasonal)
    assert profile.seasonality["lags"]["lag_7"]["acf"] > 0.9
    assert profile.seasonality["lags"]["lag_7"]["label"] == "High"
