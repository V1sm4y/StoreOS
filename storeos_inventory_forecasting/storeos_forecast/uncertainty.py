from __future__ import annotations

from datetime import datetime
from typing import Sequence

import numpy as np

from .backtest import rolling_origins
from .config import BacktestConfig, UncertaintyConfig
from .models import MIN_HISTORY, make_forecaster


class ConformalCalibrator:
    def __init__(self, target_coverage: float = 0.80,
                 min_calibration_points: int = 16,
                 min_relative_width: float = 0.05) -> None:
        self.target_coverage = target_coverage
        self.min_calibration_points = min_calibration_points
        self.min_relative_width = min_relative_width
        self.q_low_ = 0.0
        self.q_high_ = 0.0
        self.sigma_daily_ = 0.0
        self.n_calibration_ = 0
        self.fitted_ = False

    def fit(self, residuals: np.ndarray, horizon: int | None = None) -> "ConformalCalibrator":
        r = np.asarray(residuals, dtype=float)
        r = r[np.isfinite(r)]
        self.n_calibration_ = len(r)
        if len(r) == 0:
            self.sigma_daily_ = 0.0
            self.fitted_ = True
            return self
        h = horizon if horizon and horizon > 0 else 1
        steps = np.tile(np.arange(1, h + 1, dtype=float), int(np.ceil(len(r) / h)))
        steps = steps[:len(r)]
        normalized = r / np.sqrt(np.maximum(steps, 1.0))
        alpha = 1.0 - self.target_coverage
        n = len(normalized)
        sorted_r = np.sort(normalized)
        low_idx = min(n - 1, max(0, int(np.ceil((n + 1) * (alpha / 2.0))) - 1))
        high_idx = min(n - 1, max(0, int(np.ceil((n + 1) * (1.0 - alpha / 2.0))) - 1))
        self.q_low_ = float(sorted_r[low_idx])
        self.q_high_ = float(sorted_r[high_idx])
        self.sigma_daily_ = float(np.std(normalized, ddof=1)) if n > 1 else float(np.mean(np.abs(normalized)))
        self.fitted_ = True
        return self

    def predict_intervals(self, p50: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        if not self.fitted_:
            raise RuntimeError("calibrator must be fitted")
        p50 = np.asarray(p50, dtype=float)
        steps = np.arange(1, len(p50) + 1, dtype=float)
        scale = np.sqrt(steps)
        p10 = np.clip(p50 + self.q_low_ * scale, 0.0, None)
        p90 = np.clip(p50 + self.q_high_ * scale, 0.0, None)
        floor = self.min_relative_width * np.maximum(1.0, p50)
        p10 = np.minimum(p10, np.maximum(0.0, p50 - floor / 2.0))
        p90 = np.maximum(p90, p50 + floor / 2.0)
        return p10, p90


def empirical_coverage(actual: np.ndarray, p10: np.ndarray, p90: np.ndarray) -> dict:
    a = np.asarray(actual, dtype=float)
    lo = np.asarray(p10, dtype=float)
    hi = np.asarray(p90, dtype=float)
    return {
        "coverage": float(np.mean((a >= lo) & (a <= hi))),
        "p10_breach": float(np.mean(a < lo)),
        "p90_breach": float(np.mean(a > hi)),
        "mean_width": float(np.mean(hi - lo)),
        "pinball_loss": float(np.mean(
            np.maximum(0.1 * (lo - a), 0.0) + np.maximum(0.9 * (a - hi), 0.0)
        )),
    }


def causal_conformal_evaluation(
    model_name: str,
    y: np.ndarray,
    backtest_config: BacktestConfig,
    uncertainty_config: UncertaintyConfig,
    dates: Sequence[datetime] | None = None,
) -> tuple[ConformalCalibrator, dict | None]:
    origins = rolling_origins(len(y), backtest_config.horizon,
                              backtest_config.n_origins, backtest_config.min_history)
    all_actuals, all_preds, eval_actual, eval_lo, eval_hi = [], [], [], [], []
    for i, origin in enumerate(origins):
        train = y[:origin.train_end]
        test = y[origin.test_start:origin.test_end]
        if len(train) < MIN_HISTORY.get(model_name, 1):
            continue
        d_train = list(dates[:origin.train_end]) if dates is not None else None
        d_test = list(dates[origin.test_start:origin.test_end]) if dates is not None else None
        pred = make_forecaster(model_name).fit(train, d_train).predict(len(test), d_test)
        all_actuals.append(test)
        all_preds.append(pred)
        if i > 0 and len(np.concatenate(all_preds)) >= uncertainty_config.min_calibration_points:
            prior_res = np.concatenate([
                a - p for a, p in zip(all_actuals[:-1], all_preds[:-1])
            ])
            cal = ConformalCalibrator(
                uncertainty_config.target_coverage,
                uncertainty_config.min_calibration_points,
                uncertainty_config.min_relative_width,
            ).fit(prior_res, horizon=backtest_config.horizon)
            lo, hi = cal.predict_intervals(pred)
            eval_actual.append(test)
            eval_lo.append(lo)
            eval_hi.append(hi)
    pooled = np.concatenate([a - p for a, p in zip(all_actuals, all_preds)]) if all_actuals else np.array([])
    calibrator = ConformalCalibrator(
        uncertainty_config.target_coverage,
        uncertainty_config.min_calibration_points,
        uncertainty_config.min_relative_width,
    ).fit(pooled, horizon=backtest_config.horizon)
    coverage = (
        empirical_coverage(np.concatenate(eval_actual), np.concatenate(eval_lo), np.concatenate(eval_hi))
        if eval_actual else None
    )
    return calibrator, coverage
