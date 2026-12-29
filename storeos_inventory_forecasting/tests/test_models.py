from __future__ import annotations

import numpy as np
import pytest

from storeos_forecast.models import MODEL_CLASSES, make_forecaster


@pytest.mark.parametrize("name", ["Mean", "SeasonalNaive", "SES", "Holt",
                                  "Croston", "SBA", "TSB", "ETS", "AutoARIMA",
                                  "LightGBM", "XGBoost"])
def test_all_forecasters_shape_nonnegative(name, smooth_history):
    f = make_forecaster(name).fit(smooth_history.values)
    preds = f.predict(28)
    assert preds.shape == (28,)
    assert np.all(np.isfinite(preds))
    assert np.all(preds >= 0)


def test_seasonal_naive_repeats_last_week():
    y = np.arange(1, 29, dtype=float)
    preds = make_forecaster("SeasonalNaive").fit(y).predict(14)
    assert np.allclose(preds[:7], y[-7:])
    assert np.allclose(preds[7:], y[-7:])


def test_ses_constant_series():
    preds = make_forecaster("SES").fit(np.full(60, 4.0)).predict(10)
    assert np.allclose(preds, 4.0)


def test_croston_intermittent_positive():
    y = np.zeros(120)
    y[::6] = 4.0
    c = make_forecaster("Croston").fit(y).predict(10)
    s = make_forecaster("SBA").fit(y).predict(10)
    t = make_forecaster("TSB").fit(y).predict(10)
    assert 0 < c[0] < 1.0
    assert 0 < s[0] < c[0]
    assert 0 < t[0] < 1.0


def test_zero_history_forecasts_zero():
    for name in MODEL_CLASSES:
        preds = make_forecaster(name).fit(np.zeros(60)).predict(7)
        assert np.all(preds == 0), name


def test_unknown_model_raises():
    with pytest.raises(ValueError):
        make_forecaster("Chronos-2")
