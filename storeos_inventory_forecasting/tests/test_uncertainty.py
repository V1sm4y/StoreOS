from __future__ import annotations

import numpy as np
import pytest

from storeos_forecast.config import UncertaintyConfig
from storeos_forecast.uncertainty import ConformalCalibrator, empirical_coverage


def test_conformal_calibrator_coverage_target():
    cfg = UncertaintyConfig(target_coverage=0.80)
    rng = np.random.default_rng(0)
    steps = np.tile(np.arange(1, 29, dtype=float), 36)[:1000]
    residuals = rng.normal(0, 2.0, 1000) * np.sqrt(steps)
    cal = ConformalCalibrator().fit(residuals, horizon=28)
    p50 = np.full(28, 10.0)
    lo, hi = cal.predict_intervals(p50)
    assert np.all(lo <= p50)
    assert np.all(hi >= p50)
    cov = empirical_coverage(10.0 + rng.normal(0, 2.0, 1000),
                             np.full(1000, lo[0]), np.full(1000, hi[0]))
    assert 0.72 <= cov["coverage"] <= 0.88


def test_minimum_width_and_non_negativity():
    cal = ConformalCalibrator(target_coverage=0.80, min_relative_width=0.10).fit(
        np.zeros(40), horizon=7
    )
    lo, hi = cal.predict_intervals(np.full(7, 5.0))
    assert np.all(lo >= 0)
    assert np.all(hi - lo >= 0.5)


def test_empty_residuals_safe():
    cal = ConformalCalibrator().fit(np.array([]), horizon=7)
    lo, hi = cal.predict_intervals(np.full(7, 3.0))
    assert np.all(lo <= hi)
    assert cal.n_calibration_ == 0
