from __future__ import annotations

import os
from dataclasses import dataclass, field


def _float(name: str, default: float) -> float:
    return float(os.getenv(name, str(default)))


def _int(name: str, default: int) -> int:
    return int(os.getenv(name, str(default)))


@dataclass(frozen=True)
class BacktestConfig:
    horizon: int = 28
    n_origins: int = 4
    min_history: int = 28
    min_eval_demand: float = 10.0
    tie_tolerance: float = 0.05


@dataclass(frozen=True)
class UncertaintyConfig:
    target_coverage: float = 0.80
    min_calibration_points: int = 16
    min_relative_width: float = 0.05


@dataclass(frozen=True)
class ReplenishmentConfig:
    service_level: float = 0.95
    review_period_days: int = 14
    default_lead_time_days: int = 7
    default_lead_time_std: float = 0.0
    default_case_pack: int = 1
    default_moq: int = 1
    ordering_cost: float | None = None
    annual_holding_rate: float = 0.25
    use_eoq: bool = False


@dataclass(frozen=True)
class EngineConfig:
    backtest: BacktestConfig = field(default_factory=BacktestConfig)
    uncertainty: UncertaintyConfig = field(default_factory=UncertaintyConfig)
    replenishment: ReplenishmentConfig = field(default_factory=ReplenishmentConfig)
    default_timezone: str = "UTC"
    assume_tz_if_naive: bool = True
    cache_size: int = 512
    enable_lgbm: bool = True
    enable_xgboost: bool = True
    enable_statsmodels: bool = True

    @classmethod
    def from_env(cls) -> "EngineConfig":
        return cls(
            backtest=BacktestConfig(
                horizon=_int("STOREOS_HORIZON", 28),
                n_origins=_int("STOREOS_ORIGINS", 4),
                min_history=_int("STOREOS_MIN_HISTORY", 28),
                min_eval_demand=_float("STOREOS_MIN_EVAL_DEMAND", 10.0),
                tie_tolerance=_float("STOREOS_TIE_TOLERANCE", 0.05),
            ),
            uncertainty=UncertaintyConfig(
                target_coverage=_float("STOREOS_COVERAGE", 0.80),
            ),
            replenishment=ReplenishmentConfig(
                service_level=_float("STOREOS_SERVICE_LEVEL", 0.95),
                review_period_days=_int("STOREOS_REVIEW_PERIOD", 14),
            ),
            default_timezone=os.getenv("STOREOS_TIMEZONE", "UTC"),
        )
