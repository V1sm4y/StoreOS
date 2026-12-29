from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np

from .backtest import backtest_model, rolling_origins
from .config import EngineConfig
from .models import MODEL_COMPLEXITY, eligible_models, make_forecaster


@dataclass(frozen=True)
class SelectionResult:
    selected_model: str
    justification: str
    fallback: bool
    n_origins: int
    n_eval_points: int
    eval_demand: float
    results: dict
    forced: bool = False


def _result_dict(r) -> dict:
    return {
        "mae": r.mae, "rmse": r.rmse, "wape": r.wape, "bias": r.bias,
        "mase": r.mase, "n_origins": r.n_origins,
        "n_eval_points": r.n_eval_points, "eval_demand": r.eval_demand,
        "scorable": r.scorable,
        "per_origin_wape": r.per_origin_wape,
    }


def select_model(
    y: np.ndarray,
    demand_class: str,
    config: EngineConfig,
    dates=None,
    force_model: str | None = None,
) -> SelectionResult:
    values = np.asarray(y, dtype=float)
    n = len(values)
    origins = rolling_origins(n, config.backtest.horizon, config.backtest.n_origins,
                              config.backtest.min_history)
    if force_model:
        r = backtest_model(force_model, values, origins, config.backtest, dates)
        return SelectionResult(
            selected_model=force_model,
            justification=f"Model {force_model} was explicitly requested by the caller.",
            fallback=False, n_origins=r.n_origins, n_eval_points=r.n_eval_points,
            eval_demand=r.eval_demand, results={force_model: _result_dict(r)}, forced=True,
        )
    if n < config.backtest.min_history or len(origins) < 2:
        est = make_forecaster("Mean").fit(values[-28:] if n else values)
        reason = (
            f"Only {n} daily observations are available; {config.backtest.min_history} "
            "and at least one full rolling-origin pair are required for model selection. "
            "Using recency mean as cold-start fallback."
        )
        return SelectionResult("Mean", reason, True, 0, 0, float(np.sum(values)), {})

    candidates = eligible_models(demand_class, n, config)
    evaluated = {m: backtest_model(m, values, origins, config.backtest, dates) for m in candidates}
    scorable = {m: r for m, r in evaluated.items() if r.scorable and r.mase is not None}
    if not scorable:
        reason = (
            f"Insufficient validation demand or origins across {len(candidates)} candidate "
            "models (minimum evaluation demand "
            f"{config.backtest.min_eval_demand} units); using recency mean fallback."
        )
        return SelectionResult("Mean", reason, True, 0, 0, float(np.sum(values)),
                               {m: _result_dict(r) for m, r in evaluated.items()})

    ranked = sorted(scorable.items(), key=lambda kv: (kv[1].mase, MODEL_COMPLEXITY[kv[0]]))
    best_name, best = ranked[0]
    best_mase = float(best.mase)
    tolerance = config.backtest.tie_tolerance
    simpler = [
        (m, r) for m, r in ranked[1:]
        if r.mase <= best_mase * (1.0 + tolerance)
        and MODEL_COMPLEXITY[m] < MODEL_COMPLEXITY[best_name]
    ]
    tie_break = False
    if simpler:
        chosen_name, chosen = simpler[0]
        if chosen.mase <= best_mase * (1.0 + tolerance):
            tie_break = True
            best_name, best = chosen_name, chosen
            best_mase = float(chosen.mase)

    explanation = (
        f"Selected {best_name} from {len(candidates)} eligible candidates for {demand_class} "
        f"demand using {best.n_origins} strictly separated rolling origins "
        f"({best.n_eval_points} evaluation days, {best.eval_demand:.1f} units): "
        f"MASE={best.mase:.3f}, WAPE={best.wape:.3f}, bias={best.bias:+.3f}."
    )
    if tie_break:
        explanation += (
            f" A simpler model within {tolerance * 100:.0f}% MASE of the top scorer was "
            "preferred to reduce variance and computational cost."
        )
    return SelectionResult(
        selected_model=best_name, justification=explanation, fallback=False,
        n_origins=best.n_origins, n_eval_points=best.n_eval_points,
        eval_demand=best.eval_demand,
        results={m: _result_dict(r) for m, r in evaluated.items()},
    )
