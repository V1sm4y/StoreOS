from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np
import pandas as pd

ADI_THRESHOLD = 1.32
CV2_THRESHOLD = 0.49
MIN_NONZERO_FOR_CV2 = 2
MIN_PERIODS_FOR_CLASS = 14
SEASONAL_LAGS = (7, 14, 28, 91)


@dataclass(frozen=True)
class DemandProfile:
    demand_class: str
    adi: float | None
    cv_squared: float | None
    zero_demand_ratio: float
    mean_daily_demand: float
    daily_sales_std: float
    nonzero_mean: float | None
    n_periods: int
    n_nonzero: int
    n_censored: int
    seasonality: dict


def autocorrelation(series: np.ndarray, lag: int) -> float | None:
    n = len(series)
    if n < max(4 * lag, 14):
        return None
    centered = series - series.mean()
    denominator = float(np.dot(centered, centered))
    if denominator <= 0:
        return 0.0
    return float(np.dot(centered[: n - lag], centered[lag:]) / denominator)


def seasonality_assessment(series: np.ndarray) -> dict:
    n = len(series)
    out: dict[str, dict] = {}
    for lag in SEASONAL_LAGS:
        acf = autocorrelation(series, lag)
        n_eff = n - lag
        significant = acf is not None and n_eff > 0 and abs(acf) > 1.96 / np.sqrt(n_eff)
        if acf is None:
            label = "Insufficient History"
        elif significant and abs(acf) >= 0.6:
            label = "High"
        elif significant and abs(acf) >= 0.3:
            label = "Medium"
        elif significant:
            label = "Low (significant)"
        else:
            label = "Low"
        out[f"lag_{lag}"] = {
            "acf": round(acf, 4) if acf is not None else None,
            "significant_95": bool(significant),
            "label": label,
        }
    weekly = out["lag_7"]
    quarterly = out["lag_91"]
    return {
        "lags": out,
        "weekly_acf": weekly["acf"],
        "weekly_label": weekly["label"],
        "quarterly_acf": quarterly["acf"],
        "quarterly_label": quarterly["label"],
    }


def classify_demand(
    series: pd.Series | np.ndarray,
    censored: pd.Series | np.ndarray | None = None,
) -> DemandProfile:
    values = np.asarray(series, dtype=float)
    values = np.where(np.isfinite(values), np.clip(values, 0.0, None), 0.0)
    n = len(values)
    if censored is None:
        censor_mask = np.zeros(n, dtype=bool)
    else:
        censor_mask = np.asarray(censored, dtype=bool)
        if len(censor_mask) != n:
            raise ValueError("censored mask length must equal series length")
    observable = values[~censor_mask]
    n_obs = len(observable)
    non_zero = observable[observable > 0]
    n_nonzero = len(non_zero)
    mean_daily = float(observable.mean()) if n_obs else 0.0
    daily_std = float(np.std(observable, ddof=1)) if n_obs > 1 else 0.0
    zero_ratio = float((n_obs - n_nonzero) / n_obs) if n_obs else 1.0
    seasonality = seasonality_assessment(values)
    base = dict(
        zero_demand_ratio=round(zero_ratio, 4),
        mean_daily_demand=round(mean_daily, 4),
        daily_sales_std=round(daily_std, 4),
        nonzero_mean=round(float(non_zero.mean()), 4) if n_nonzero else None,
        n_periods=n,
        n_nonzero=n_nonzero,
        n_censored=int(censor_mask.sum()),
        seasonality=seasonality,
    )
    if n_obs < MIN_PERIODS_FOR_CLASS:
        return DemandProfile(demand_class="Limited History", adi=None, cv_squared=None, **base)
    if n_nonzero == 0:
        return DemandProfile(demand_class="Zero Demand", adi=float("inf"), cv_squared=0.0, **base)
    adi = float(n_obs / n_nonzero)
    cv2 = (
        float((np.std(non_zero, ddof=1) / non_zero.mean()) ** 2)
        if n_nonzero >= MIN_NONZERO_FOR_CV2 else None
    )
    if cv2 is None:
        return DemandProfile(demand_class="Limited History", adi=round(adi, 4), cv_squared=None, **base)
    low_adi = adi <= ADI_THRESHOLD
    low_cv2 = cv2 <= CV2_THRESHOLD
    if low_adi and low_cv2:
        cls = "Smooth"
    elif low_adi and not low_cv2:
        cls = "Erratic"
    elif not low_adi and low_cv2:
        cls = "Intermittent"
    else:
        cls = "Lumpy"
    return DemandProfile(demand_class=cls, adi=round(adi, 4), cv_squared=round(cv2, 4), **base)


def profile_to_dict(profile: DemandProfile) -> dict:
    return asdict(profile)
