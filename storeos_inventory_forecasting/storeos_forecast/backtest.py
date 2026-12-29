from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Callable, Sequence

import numpy as np

from .config import BacktestConfig
from .models import MIN_HISTORY, make_forecaster


@dataclass(frozen=True)
class Origin:
    train_end: int
    test_start: int
    test_end: int


def rolling_origins(n: int, horizon: int, n_origins: int, min_history: int) -> list[Origin]:
    last_end = n
    origins = []
    for i in range(n_origins):
        test_end = last_end - i * horizon
        test_start = test_end - horizon
        if test_start < min_history or test_start < 7:
            break
        origins.append(Origin(train_end=test_start, test_start=test_start, test_end=test_end))
    return list(reversed(origins))


@dataclass
class BacktestResult:
    model: str
    mase: float | None
    wape: float | None
    bias: float | None
    mae: float
    rmse: float
    coverage: float | None
    mean_interval_width: float | None
    n_origins: int
    n_eval_points: int
    eval_demand: float
    scorable: bool
    per_origin_wape: list[float | None] = field(default_factory=list)
    errors: np.ndarray | None = field(default=None, repr=False)


def _naive_scale(y_train: np.ndarray, period: int = 7) -> float:
    if len(y_train) <= period:
        return 0.0
    diffs = np.abs(y_train[period:] - y_train[:-period])
    scale = float(np.mean(diffs[-90:]))
    if scale <= 1e-9:
        diffs1 = np.abs(y_train[1:] - y_train[:-1])
        scale = float(np.mean(diffs1[-90:]))
    return scale


def compute_metrics(
    actual: np.ndarray,
    predicted: np.ndarray,
    scale: float,
    p10: np.ndarray | None = None,
    p90: np.ndarray | None = None,
) -> dict:
    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)
    err = actual - predicted
    total = float(np.sum(actual))
    mae = float(np.mean(np.abs(err)))
    rmse = float(np.sqrt(np.mean(err ** 2)))
    wape = float(np.sum(np.abs(err)) / total) if total > 0 else None
    bias = float(np.sum(err) / total) if total > 0 else None
    mase = mae / scale if scale > 1e-9 else None
    out = {
        "mae": mae, "rmse": rmse, "wape": wape, "bias": bias,
        "mase": mase, "coverage": None, "mean_interval_width": None,
        "p10_breach": None, "p90_breach": None,
    }
    if p10 is not None and p90 is not None:
        out["coverage"] = float(np.mean((actual >= p10) & (actual <= p90)))
        out["mean_interval_width"] = float(np.mean(p90 - p10))
        out["p10_breach"] = float(np.mean(actual < p10))
        out["p90_breach"] = float(np.mean(actual > p90))
    return out


def quantile_forecaster(
    model_name: str,
    y_train: np.ndarray,
    dates_train: Sequence[datetime] | None,
    horizon: int,
    dates_future: Sequence[datetime] | None,
    calibrator=None,
) -> tuple[np.ndarray, np.ndarray | None, np.ndarray | None]:
    est = make_forecaster(model_name).fit(y_train, dates_train)
    p50 = est.predict(horizon, dates_future)
    if calibrator is None:
        return p50, None, None
    p10, p90 = calibrator.predict_intervals(p50)
    return p50, p10, p90


def backtest_model(
    model_name: str,
    y: np.ndarray,
    origins: Sequence[Origin],
    config: BacktestConfig,
    dates: Sequence[datetime] | None = None,
) -> BacktestResult:
    actuals, preds, per_origin = [], [], []
    n_eval_points = 0
    eval_demand = 0.0
    scale = _naive_scale(y[: origins[0].train_end] if origins else y)
    for origin in origins:
        train = y[:origin.train_end]
        test = y[origin.test_start:origin.test_end]
        if len(train) < MIN_HISTORY.get(model_name, 1):
            continue
        d_train = list(dates[:origin.train_end]) if dates is not None else None
        d_future = list(dates[origin.test_start:origin.test_end]) if dates is not None else None
        p50, _, _ = quantile_forecaster(model_name, train, d_train, len(test), d_future)
        actuals.append(test)
        preds.append(p50)
        actual_sum = float(np.sum(test))
        per_origin.append(
            float(np.sum(np.abs(test - p50)) / actual_sum) if actual_sum > 0 else None
        )
        n_eval_points += len(test)
        eval_demand += actual_sum
    if not actuals:
        return BacktestResult(
            model=model_name, mase=None, wape=None, bias=None, mae=float("inf"),
            rmse=float("inf"), coverage=None, mean_interval_width=None,
            n_origins=0, n_eval_points=0, eval_demand=0.0, scorable=False,
            errors=None,
        )
    a = np.concatenate(actuals)
    p = np.concatenate(preds)
    m = compute_metrics(a, p, scale)
    scorable = (
        len(actuals) >= max(2, min(config.n_origins, 2))
        and eval_demand >= config.min_eval_demand
        and n_eval_points >= config.horizon
        and m["mase"] is not None
    )
    return BacktestResult(
        model=model_name, mase=m["mase"], wape=m["wape"], bias=m["bias"],
        mae=m["mae"], rmse=m["rmse"], coverage=m["coverage"],
        mean_interval_width=m["mean_interval_width"],
        n_origins=len(actuals), n_eval_points=n_eval_points,
        eval_demand=eval_demand, scorable=scorable,
        per_origin_wape=per_origin, errors=a - p,
    )


def out_of_fold_residuals(
    model_name: str,
    y: np.ndarray,
    config: BacktestConfig,
    dates: Sequence[datetime] | None = None,
) -> np.ndarray:
    origins = rolling_origins(len(y), config.horizon, config.n_origins, 28)
    residuals = []
    for origin in origins:
        train = y[:origin.train_end]
        test = y[origin.test_start:origin.test_end]
        if len(train) < MIN_HISTORY.get(model_name, 1):
            continue
        d_train = list(dates[:origin.train_end]) if dates is not None else None
        d_future = list(dates[origin.test_start:origin.test_end]) if dates is not None else None
        p50, _, _ = quantile_forecaster(model_name, train, d_train, len(test), d_future)
        residuals.extend((test - p50).tolist())
    return np.asarray(residuals, dtype=float)
