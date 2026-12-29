from __future__ import annotations

import time

import numpy as np
import pytest

from storeos_forecast.benchmarks.datasets import generate_dataset
from storeos_forecast.backtest import rolling_origins
from storeos_forecast.models import MODEL_CLASSES, make_forecaster
from storeos_forecast.selection import select_model
from storeos_forecast.uncertainty import ConformalCalibrator
from storeos_forecast.config import BacktestConfig


def test_single_sku_tournament_under_time_budget(smooth_history):
    t0 = time.perf_counter()
    from storeos_forecast.config import EngineConfig
    res = select_model(smooth_history.values, "Smooth", EngineConfig())
    elapsed = time.perf_counter() - t0
    assert elapsed < 15.0, f"single SKU selection took {elapsed:.2f}s"
    assert res.selected_model is not None


def test_simple_models_are_fast(smooth_history):
    y = smooth_history.values
    t0 = time.perf_counter()
    for name in ("Mean", "SeasonalNaive", "SES", "Croston", "SBA", "TSB", "Holt"):
        make_forecaster(name).fit(y).predict(28)
    assert time.perf_counter() - t0 < 1.0


def test_generated_dataset_is_deterministic(tmp_path):
    a = generate_dataset(n_skus=3, history_days=60, seed=7, out_dir=tmp_path / "a")
    b = generate_dataset(n_skus=3, history_days=60, seed=7, out_dir=tmp_path / "b")
    assert (tmp_path / "a" / "benchmark_sales.csv").read_bytes() == \
           (tmp_path / "b" / "benchmark_sales.csv").read_bytes()
    assert a["n_rows"] == 180


def test_memory_bounded_for_120_skus():
    import tracemalloc
    from storeos_forecast.benchmarks.datasets import make_dataset_frame
    tracemalloc.start()
    df = make_dataset_frame(n_skus=120, history_days=540, seed=42)
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    assert len(df) == 64800
    assert peak < 100 * 1024 * 1024
