from __future__ import annotations

import warnings
from datetime import datetime, timedelta, timezone
from typing import Sequence

import numpy as np

try:
    import lightgbm as lgb
except ImportError:
    lgb = None

try:
    import xgboost as xgb
except ImportError:
    xgb = None

try:
    from statsmodels.tsa.exponential_smoothing.ets import ETSModel
    from statsmodels.tsa.statespace.sarimax import SARIMAX
except ImportError:
    ETSModel = None
    SARIMAX = None


MODEL_COMPLEXITY = {
    "Mean": 0,
    "SeasonalNaive": 1,
    "SES": 2,
    "Croston": 3,
    "SBA": 4,
    "TSB": 5,
    "Holt": 6,
    "ETS": 7,
    "AutoARIMA": 8,
    "LightGBM": 9,
    "XGBoost": 10,
}

MIN_HISTORY = {
    "Mean": 1,
    "SeasonalNaive": 14,
    "SES": 10,
    "Croston": 14,
    "SBA": 14,
    "TSB": 14,
    "Holt": 14,
    "ETS": 28,
    "AutoARIMA": 28,
    "LightGBM": 45,
    "XGBoost": 45,
}


class BaseForecaster:
    name: str = "Mean"

    def __init__(self) -> None:
        self.fitted_ = False

    def fit(self, y: Sequence[float], dates: Sequence[datetime] | None = None) -> "BaseForecaster":
        values = np.asarray(y, dtype=float)
        values = np.where(np.isfinite(values), np.clip(values, 0.0, None), 0.0)
        self.y_ = values
        self.dates_ = list(dates) if dates is not None else None
        self._fit(values)
        self.fitted_ = True
        return self

    def _fit(self, y: np.ndarray) -> None:
        self.level_ = float(np.mean(y)) if len(y) else 0.0

    def predict(self, horizon: int, dates: Sequence[datetime] | None = None) -> np.ndarray:
        if not self.fitted_:
            raise RuntimeError("forecaster must be fitted before predict")
        preds = np.asarray(self._predict(horizon, dates), dtype=float)
        return np.clip(np.nan_to_num(preds, nan=0.0, posinf=0.0, neginf=0.0), 0.0, None)

    def _predict(self, horizon: int, dates: Sequence[datetime] | None) -> np.ndarray:
        return np.full(horizon, self.level_)

    def state(self) -> dict:
        return {}


class MeanForecaster(BaseForecaster):
    name = "Mean"

    def _fit(self, y: np.ndarray) -> None:
        window = y[-28:] if len(y) >= 28 else y
        self.level_ = float(np.mean(window)) if len(window) else 0.0


class SeasonalNaive(BaseForecaster):
    name = "SeasonalNaive"

    def __init__(self, period: int = 7) -> None:
        super().__init__()
        self.period = period

    def _fit(self, y: np.ndarray) -> None:
        self.season_ = y[-self.period:] if len(y) >= self.period else y

    def _predict(self, horizon: int, dates: Sequence[datetime] | None) -> np.ndarray:
        if len(self.season_) == 0:
            return np.zeros(horizon)
        return np.array([self.season_[i % len(self.season_)] for i in range(horizon)])


def _ses_forecast(y: np.ndarray, alpha: float) -> tuple[float, float]:
    if len(y) == 0:
        return 0.0, 0.0
    level = float(y[0])
    sse = 0.0
    for value in y[1:]:
        err = value - level
        sse += err * err
        level = alpha * value + (1.0 - alpha) * level
    return level, sse


class SES(BaseForecaster):
    name = "SES"

    def _fit(self, y: np.ndarray) -> None:
        alphas = np.linspace(0.05, 0.95, 19)
        levels, losses = zip(*(_ses_forecast(y, float(a)) for a in alphas))
        i = int(np.argmin(losses))
        self.alpha_ = float(alphas[i])
        self.level_ = float(levels[i])


def _holt_forecast(y: np.ndarray, alpha: float, beta: float, phi: float) -> tuple[float, float, float]:
    if len(y) < 2:
        return float(y[0]) if len(y) else 0.0, 0.0, 0.0
    level = float(y[0])
    trend = float(y[1] - y[0])
    sse = 0.0
    for value in y[1:]:
        predicted = level + phi * trend
        err = value - predicted
        sse += err * err
        prev = level
        level = alpha * value + (1.0 - alpha) * (level + phi * trend)
        trend = beta * (level - prev) + (1.0 - beta) * phi * trend
    return level, trend, sse


class Holt(BaseForecaster):
    name = "Holt"

    def _fit(self, y: np.ndarray) -> None:
        best = (np.inf, 0.2, 0.1, 0.9, float(np.mean(y[-7:])) if len(y) else 0.0, 0.0)
        for alpha in (0.1, 0.2, 0.4, 0.6, 0.8):
            for beta in (0.05, 0.1, 0.25, 0.5):
                for phi in (0.8, 0.95, 1.0):
                    level, trend, sse = _holt_forecast(y, alpha, beta, phi)
                    if sse < best[0]:
                        best = (sse, alpha, beta, phi, level, trend)
        _, self.alpha_, self.beta_, self.phi_, self.level_, self.trend_ = best

    def _predict(self, horizon: int, dates: Sequence[datetime] | None) -> np.ndarray:
        out = []
        for h in range(1, horizon + 1):
            cumulative = sum(self.phi_ ** j for j in range(1, h + 1))
            out.append(self.level_ + cumulative * self.trend_)
        return np.array(out)


class ETSForecaster(BaseForecaster):
    name = "ETS"

    def _fit(self, y: np.ndarray) -> None:
        self.fallback_ = Holt().fit(y)
        if ETSModel is None or len(y) < 28:
            self.model_ = None
            return
        best_aic = np.inf
        self.model_ = None
        candidates = [(None, None)]
        if len(y) >= 42:
            candidates.append((None, "add"))
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            for trend, seasonal in candidates:
                try:
                    fit = ETSModel(
                        y, error="add", trend=trend, seasonal=seasonal,
                        seasonal_periods=7 if seasonal else None,
                        initialization_method="estimated",
                    ).fit(disp=False, maxiter=40)
                    if np.isfinite(fit.aicc) and fit.aicc < best_aic:
                        best_aic = float(fit.aicc)
                        self.model_ = fit
                except Exception:
                    continue

    def _predict(self, horizon: int, dates: Sequence[datetime] | None) -> np.ndarray:
        if self.model_ is not None:
            try:
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore")
                    return np.asarray(self.model_.forecast(horizon), dtype=float)
            except Exception:
                pass
        return self.fallback_.predict(horizon)


class AutoARIMAForecaster(BaseForecaster):
    name = "AutoARIMA"

    ORDERS = ((0, 0, 0), (1, 0, 0), (0, 1, 1))

    def _fit(self, y: np.ndarray) -> None:
        self.fallback_ = SES().fit(y)
        self.model_ = None
        if SARIMAX is None or len(y) < 28:
            return
        best_aic = np.inf
        seasonal_options = [(0, 1, 1, 7)] if len(y) >= 42 else [(0, 0, 0, 0)]
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            for order in self.ORDERS:
                for seasonal in seasonal_options:
                    try:
                        fit = SARIMAX(
                            y, order=order, seasonal_order=seasonal,
                            enforce_stationarity=False, enforce_invertibility=False,
                            simple_differencing=True,
                        ).fit(disp=False, maxiter=15)
                        if np.isfinite(fit.aic) and fit.aic < best_aic:
                            best_aic = float(fit.aic)
                            self.model_ = fit
                    except Exception:
                        continue

    def _predict(self, horizon: int, dates: Sequence[datetime] | None) -> np.ndarray:
        if self.model_ is not None:
            try:
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore")
                    return np.asarray(self.model_.forecast(steps=horizon), dtype=float)
            except Exception:
                pass
        return self.fallback_.predict(horizon)


class CrostonFamily(BaseForecaster):
    def __init__(self, alpha: float | None = None) -> None:
        super().__init__()
        self.alpha = alpha

    def _correction(self, alpha: float) -> float:
        return 1.0

    def _evaluate_alpha(self, y: np.ndarray, alpha: float) -> float:
        correction = self._correction(alpha)
        idx = np.flatnonzero(y > 0)
        if len(idx) == 0:
            return 0.0
        q = float(idx[0] + 1)
        z = float(y[idx[0]])
        last = idx[0]
        error = 0.0
        for t in range(len(y)):
            if t > last:
                forecast = max(0.0, correction * z / q) if q > 0 else 0.0
                error += (y[t] - forecast) ** 2
            if y[t] > 0:
                interval = float(t - last)
                z = z + alpha * (y[t] - z)
                q = q + alpha * (interval - q)
                last = t
        return error

    def _fit(self, y: np.ndarray) -> None:
        idx = np.flatnonzero(y > 0)
        if len(idx) == 0:
            self.q_ = 1.0
            self.z_ = 0.0
            self.alpha_ = 0.2
            return
        if self.alpha is not None:
            alphas = [self.alpha]
        else:
            grid = np.linspace(0.05, 0.6, 12)
            alphas = [float(a) for a in grid]
        scores = [self._evaluate_alpha(y, a) for a in alphas]
        self.alpha_ = float(alphas[int(np.argmin(scores))])
        q = float(idx[0] + 1)
        z = float(y[idx[0]])
        last = idx[0]
        for i in idx[1:]:
            z = z + self.alpha_ * (y[i] - z)
            q = q + self.alpha_ * (float(i - last) - q)
            last = i
        self.q_ = max(q, 1e-6)
        self.z_ = max(z, 0.0)

    def _predict(self, horizon: int, dates: Sequence[datetime] | None) -> np.ndarray:
        level = self._correction(self.alpha_) * self.z_ / self.q_
        return np.full(horizon, level)


class Croston(CrostonFamily):
    name = "Croston"


class SBA(CrostonFamily):
    name = "SBA"

    def _correction(self, alpha: float) -> float:
        return 1.0 - alpha / 2.0


class TSB(BaseForecaster):
    name = "TSB"

    def __init__(self, alpha: float | None = None, beta: float | None = None) -> None:
        super().__init__()
        self.alpha = alpha
        self.beta = beta

    def _run(self, y: np.ndarray, alpha: float, beta: float) -> tuple[float, float, float]:
        p, z = 1.0, 0.0
        sse = 0.0
        for t, value in enumerate(y):
            if t > 0:
                sse += (value - p * z) ** 2
            if value > 0:
                if t == 0:
                    p, z = 1.0, float(value)
                else:
                    p = p + alpha * (1.0 - p)
                    z = z + beta * (value - z)
            else:
                p = p * (1.0 - alpha)
        return p, z, sse

    def _fit(self, y: np.ndarray) -> None:
        alphas = [self.alpha] if self.alpha is not None else [0.05, 0.1, 0.2, 0.35, 0.5]
        betas = [self.beta] if self.beta is not None else [0.05, 0.1, 0.2, 0.35, 0.5]
        best = (np.inf, 0.2, 0.2, 0.0, 0.0)
        for a in alphas:
            for b in betas:
                p, z, sse = self._run(y, a, b)
                if sse < best[0]:
                    best = (sse, a, b, p, z)
        _, self.alpha_, self.beta_, self.p_, self.z_ = best

    def _predict(self, horizon: int, dates: Sequence[datetime] | None) -> np.ndarray:
        return np.full(horizon, self.p_ * self.z_)


def _calendar_features(t: int, dates: Sequence[datetime] | None) -> tuple[int, int, float, float]:
    if dates is not None and t < len(dates):
        dt = dates[t]
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        doy = dt.timetuple().tm_yday
        return dt.weekday(), dt.month - 1, np.sin(2 * np.pi * doy / 365.25), np.cos(2 * np.pi * doy / 365.25)
    doy = t % 365
    return t % 7, (t // 30) % 12, np.sin(2 * np.pi * doy / 365.25), np.cos(2 * np.pi * doy / 365.25)


def _feature_row(history: list[float], t: int, dates: Sequence[datetime] | None) -> list[float]:
    def lag(k: int) -> float:
        return history[t - k] if t >= k and len(history) >= k else 0.0

    feats = [lag(1), lag(7), lag(14), lag(28)]
    for w in (7, 14, 28):
        lo = max(0, t - w)
        feats.append(float(np.mean(history[lo:t])) if t > lo else 0.0)
    feats.extend(_calendar_features(t, dates))
    return feats


class GradientBoostedForecaster(BaseForecaster):
    def _make_model(self):
        raise NotImplementedError

    def _fit(self, y: np.ndarray) -> None:
        n = len(y)
        if n < 45 or float(np.max(y)) <= 0.0:
            self.model_ = None
            return
        X, target = [], []
        for t in range(28, n):
            X.append(_feature_row(list(y), t, self.dates_))
            target.append(y[t])
        self.model_ = self._make_model()
        try:
            self.model_.fit(np.asarray(X, dtype=np.float32), np.asarray(target, dtype=np.float32))
        except Exception:
            self.model_ = None

    def _predict(self, horizon: int, dates: Sequence[datetime] | None) -> np.ndarray:
        if self.model_ is None:
            return SeasonalNaive(7).fit(self.y_).predict(horizon)
        history = list(self.y_)
        future_dates = list(dates) if dates is not None else None
        preds = []
        for h in range(horizon):
            t = len(history)
            feats = _feature_row(history, t, future_dates)
            try:
                p = float(self.model_.predict(np.asarray([feats], dtype=np.float32))[0])
            except Exception:
                p = float(np.mean(history[-7:]))
            p = max(0.0, p) if np.isfinite(p) else 0.0
            preds.append(p)
            history.append(p)
        return np.array(preds)


class LightGBMForecaster(GradientBoostedForecaster):
    name = "LightGBM"

    def _make_model(self):
        if lgb is None:
            return None
        return lgb.LGBMRegressor(
            n_estimators=60, num_leaves=15, learning_rate=0.05,
            min_child_samples=10, subsample=0.85, colsample_bytree=0.85,
            reg_lambda=5.0, random_state=42, n_jobs=1, verbose=-1,
        )


class XGBoostForecaster(GradientBoostedForecaster):
    name = "XGBoost"

    def _make_model(self):
        if xgb is None:
            return None
        return xgb.XGBRegressor(
            n_estimators=60, max_depth=3, learning_rate=0.05,
            min_child_weight=5, subsample=0.85, colsample_bytree=0.85,
            reg_lambda=5.0, base_score=0.0, random_state=42, n_jobs=1, verbosity=0,
        )


MODEL_CLASSES = {
    "Mean": MeanForecaster,
    "SeasonalNaive": SeasonalNaive,
    "SES": SES,
    "Croston": Croston,
    "SBA": SBA,
    "TSB": TSB,
    "Holt": Holt,
    "ETS": ETSForecaster,
    "AutoARIMA": AutoARIMAForecaster,
    "LightGBM": LightGBMForecaster,
    "XGBoost": XGBoostForecaster,
}


def make_forecaster(name: str) -> BaseForecaster:
    if name not in MODEL_CLASSES:
        raise ValueError(f"unknown model: {name}")
    return MODEL_CLASSES[name]()


def eligible_models(demand_class: str, history_length: int, config) -> list[str]:
    if history_length < config.backtest.min_history:
        return ["Mean"]
    if history_length < 21:
        return ["Mean", "SES", "SeasonalNaive"]
    if demand_class in ("Zero Demand", "Limited History"):
        return ["Mean", "SeasonalNaive", "SES"]
    if demand_class in ("Intermittent", "Lumpy"):
        models = ["Croston", "SBA", "TSB", "SES", "SeasonalNaive", "Holt"]
    elif demand_class == "Smooth":
        models = ["SeasonalNaive", "SES", "Holt", "ETS", "AutoARIMA"]
        if config.enable_lgbm and history_length >= MIN_HISTORY["LightGBM"]:
            models.append("LightGBM")
    else:
        models = ["SeasonalNaive", "SES", "Holt", "ETS", "AutoARIMA"]
        if config.enable_lgbm and history_length >= MIN_HISTORY["LightGBM"]:
            models.append("LightGBM")
        if config.enable_xgboost and history_length >= MIN_HISTORY["XGBoost"]:
            models.append("XGBoost")
    return [m for m in models if history_length >= MIN_HISTORY.get(m, 1)]
