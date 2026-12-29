from __future__ import annotations

import json
import sys
import time
import tracemalloc
from pathlib import Path

import numpy as np
import pandas as pd

from ..classification import classify_demand
from ..config import EngineConfig
from ..models import MODEL_CLASSES, eligible_models, make_forecaster
from ..replenishment import InventorySnapshot, ReplenishmentEngine
from ..schemas import TenantContext
from ..selection import select_model
from ..uncertainty import causal_conformal_evaluation, empirical_coverage
from ..adapters.demo import load_standardized_csv

METRIC_KEYS = ("mae", "rmse", "wape", "bias", "mase", "coverage", "mean_width", "pinball_loss")


def evaluate_forecast(actual: np.ndarray, p50: np.ndarray,
                      p10: np.ndarray | None, p90: np.ndarray | None,
                      scale: float) -> dict:
    actual = np.asarray(actual, dtype=float)
    p50 = np.asarray(p50, dtype=float)
    err = actual - p50
    total = float(np.sum(actual))
    mae = float(np.mean(np.abs(err)))
    out = {
        "mae": mae,
        "rmse": float(np.sqrt(np.mean(err ** 2))),
        "wape": float(np.sum(np.abs(err)) / total) if total > 0 else None,
        "bias": float(np.sum(err) / total) if total > 0 else None,
        "mase": mae / scale if scale > 1e-9 else None,
        "total_actual": total,
        "total_predicted": float(np.sum(p50)),
    }
    if p10 is not None and p90 is not None:
        out.update(empirical_coverage(actual, p10, p90))
    else:
        out.update({"coverage": None, "mean_width": 0.0, "pinball_loss": None,
                    "p10_breach": None, "p90_breach": None})
    return out


def naive_scale(y: np.ndarray, period: int = 7) -> float:
    if len(y) <= period:
        return 0.0
    d = np.abs(y[period:] - y[:-period])
    s = float(np.mean(d[-90:]))
    if s <= 1e-9:
        d1 = np.abs(y[1:] - y[:-1])
        s = float(np.mean(d1[-90:]))
    return s


def replenishment_simulation(
    demand: np.ndarray, orders: list[int], lead_time: int,
    initial_on_hand: float, unit_cost: float = 10.0,
    holding_rate: float = 0.25 / 365.0, stockout_penalty: float = 5.0,
    ordering_cost: float = 25.0,
) -> dict:
    on_hand = float(initial_on_hand)
    pipeline: list[tuple[int, int]] = []
    lost_units = 0.0
    stockout_days = 0
    order_qty = 0
    holding_sum = 0.0
    for t, d in enumerate(demand):
        while pipeline and pipeline[0][0] == t:
            on_hand += pipeline.pop(0)[1]
        sold = min(on_hand, float(d))
        lost = max(0.0, float(d) - sold)
        lost_units += lost
        if lost > 1e-9:
            stockout_days += 1
        on_hand -= sold
        holding_sum += on_hand
        if t < len(orders):
            order_qty = int(orders[t])
            if order_qty > 0:
                pipeline.append((t + max(1, lead_time), order_qty))
    return {
        "lost_units": round(lost_units, 2),
        "stockout_days": stockout_days,
        "ending_inventory": round(on_hand, 2),
        "mean_inventory": round(holding_sum / max(1, len(demand)), 2),
        "orders_placed": sum(1 for q in orders if q > 0),
        "total_units_ordered": int(sum(orders)),
        "total_cost": round(
            lost_units * stockout_penalty + holding_sum * unit_cost * holding_rate
            + sum(1 for q in orders if q > 0) * ordering_cost, 2,
        ),
    }


def _baseline_predictions(baseline_dir: Path, csv_path: Path, horizon: int,
                          holdout: int, max_skus: int = 0) -> dict:
    sm = baseline_dir / "stock-management"
    if str(sm) not in sys.path:
        sys.path.insert(0, str(sm))
    from backend.services.demand_classifier import DemandClassifier
    from backend.services.forecast_engine import ForecastEngine
    from backend.services.inventory_recommender import InventoryRecommender
    from backend.services.model_router import ModelRouter

    raw = pd.read_csv(csv_path)
    if "Product ID" in raw.columns:
        raw = raw.rename(columns={"Product ID": "variant_id", "Date": "date",
                                  "Units Sold": "units_sold"})
        raw["date"] = pd.to_datetime(raw["date"])
    skus = sorted(raw["variant_id"].unique())
    if max_skus:
        skus = skus[:max_skus]
    out = {}
    for sku in skus:
        rows = raw[raw["variant_id"] == sku].sort_values("date")
        full = rows["units_sold"].reset_index(drop=True).astype(float)
        train = full.iloc[:len(full) - holdout].reset_index(drop=True)
        test = full.iloc[len(full) - holdout:len(full) - holdout + horizon].reset_index(drop=True)
        meta = rows.iloc[-1]
        da = DemandClassifier.analyze(train)
        wapes = {m: ForecastEngine.run_backtest(train, m) for m in ModelRouter.MODEL_REGISTRY}
        routing = ModelRouter.route(da, wapes)
        q = ForecastEngine.generate_quantiles(
            train, routing["selected_model"], horizon, da["daily_sales_std"]
        )
        rep = InventoryRecommender.calculate(
            current_stock=int(meta["Current Stock"]), on_order_stock=0,
            category=str(meta["Category"]), lead_time_days=int(meta["Lead Time Days"]),
            daily_sales_std=da["daily_sales_std"], daily_forecast=q["P50"],
            pack_size=int(meta["Pack Size"]),
        ) if "Current Stock" in rows.columns else None
        out[sku] = {
            "demand_class": da["demand_class"],
            "selected_model": routing["selected_model"],
            "P10": q["P10"], "P50": q["P50"], "P90": q["P90"],
            "recommended_order": rep["recommended_order"] if rep else None,
            "initial_on_hand": int(meta["Current Stock"]) if "Current Stock" in rows.columns else float(np.mean(train[-7:]) * 14),
            "lead_time": int(meta["Lead Time Days"]) if "Lead Time Days" in rows.columns else 7,
            "actual": test.tolist(),
        }
    return out


def _simulate_orders(orders_first_day: int, review_period: int, horizon: int) -> list[int]:
    seq = [0] * horizon
    for t in range(0, horizon, review_period):
        if t < horizon:
            seq[t] = orders_first_day
    return seq


def run_comparison(
    csv_path: Path,
    out_path: Path,
    baseline_dir: Path | None = None,
    baseline_results_json: Path | None = None,
    baseline_records: dict | None = None,
    horizon: int = 28,
    holdout: int = 56,
    config: EngineConfig | None = None,
    max_skus: int = 0,
    evaluate_all_models: bool = True,
) -> dict:
    config = config or EngineConfig.from_env()
    df = load_standardized_csv(csv_path)
    meta_df = df.groupby("variant_id", as_index=False).first()
    if "archetype" not in meta_df.columns:
        meta_df["archetype"] = meta_df.get("category", "unknown")
    skus = sorted(meta_df["variant_id"].unique())
    if max_skus:
        skus = skus[:max_skus]

    baseline = baseline_records
    if baseline is None and baseline_dir is not None:
        baseline = _baseline_predictions(baseline_dir, csv_path, horizon, holdout)
    elif baseline_results_json is not None and baseline_results_json.exists():
        saved = json.loads(baseline_results_json.read_text(encoding="utf-8"))
        baseline = {
            r["sku_id"]: {
                "demand_class": r["demand_class"],
                "selected_model": r["selected_model"],
                "P10": None, "P50": None, "P90": None,
                "predictions": None,
            }
            for r in saved.get("records", [])
        }

    replenisher = ReplenishmentEngine(config.replenishment)
    tenant = TenantContext(merchant_id="benchmark", shop_id="benchmark")
    records = []
    all_model_errors: dict[str, list[dict]] = {}
    tracemalloc.start()
    wall0 = time.perf_counter()

    for sku in skus:
        grp = df[df["variant_id"] == sku].sort_values("timestamp")
        full = grp["units_sold"].astype(float).values
        censored = grp["out_of_stock"].astype(bool).values if "out_of_stock" in grp.columns else np.zeros(len(full), dtype=bool)
        train = full[:len(full) - holdout]
        test = full[len(full) - holdout:len(full) - holdout + horizon]
        c_train = censored[:len(full) - holdout]
        scale = naive_scale(train)
        profile = classify_demand(train, c_train)
        t0 = time.perf_counter()

        if evaluate_all_models:
            from ..backtest import backtest_model, rolling_origins
            origins = rolling_origins(len(train), config.backtest.horizon,
                                      config.backtest.n_origins, config.backtest.min_history)
            models_to_score = sorted(MODEL_CLASSES.keys())
            for m in models_to_score:
                r = backtest_model(m, train, origins, config.backtest)
                if r.scorable and r.mase is not None:
                    all_model_errors.setdefault(m, []).append({
                        "sku": sku, "archetype": meta_df.loc[meta_df["variant_id"] == sku, "archetype"].iloc[0],
                        "mase": r.mase, "wape": r.wape, "bias": r.bias, "mae": r.mae,
                    })

        selection = select_model(train, profile.demand_class, config)
        calibrator, cal_cov = causal_conformal_evaluation(
            selection.selected_model, train, config.backtest, config.uncertainty
        )
        p50 = make_forecaster(selection.selected_model).fit(train).predict(horizon)
        p10, p90 = calibrator.predict_intervals(p50)
        improved_metrics = evaluate_forecast(test, p50, p10, p90, scale)

        lead = float(grp["supplier_lead_time"].iloc[0]) if "supplier_lead_time" in grp.columns else 7.0
        lt_std = float(grp["lead_time_std"].iloc[0]) if "lead_time_std" in grp.columns else 0.0
        case_pack = int(grp["case_pack"].iloc[0]) if "case_pack" in grp.columns else 1
        moq = int(grp["moq"].iloc[0]) if "moq" in grp.columns else 1
        unit_cost = float(grp["unit_cost"].iloc[0]) if "unit_cost" in grp.columns else 10.0
        initial_on_hand = float(grp["on_hand_inventory"].iloc[0]) if "on_hand_inventory" in grp.columns else float(np.mean(train[-7:]) * 14)
        service_level = float(grp["service_level"].iloc[0]) if "service_level" in grp.columns else config.replenishment.service_level
        review = config.replenishment.review_period_days

        inv = InventorySnapshot(on_hand=initial_on_hand, reserved=0, incoming=0, backordered=0)
        rep = replenisher.calculate(
            inv, p50.tolist(), sigma_daily=calibrator.sigma_daily_,
            service_level=service_level, review_period_days=review, unit_cost=unit_cost,
        )
        imp_sim = replenishment_simulation(
            test, _simulate_orders(rep["recommended_order"], review, horizon),
            lead, initial_on_hand, unit_cost=unit_cost,
        )
        rec = {
            "sku": sku,
            "archetype": str(meta_df.loc[meta_df["variant_id"] == sku, "archetype"].iloc[0]),
            "demand_class": profile.demand_class,
            "selected_model": selection.selected_model,
            "selection_justification": selection.justification,
            "improved": improved_metrics,
            "improved_replenishment": rep,
            "improved_simulation": imp_sim,
            "causal_calibration_coverage": cal_cov,
            "runtime_s": time.perf_counter() - t0,
            "lead_time": lead, "initial_on_hand": initial_on_hand,
            "unit_cost": unit_cost, "service_level": service_level,
        }
        if baseline and sku in baseline:
            b = baseline[sku]
            if b["P50"] is not None:
                bp50 = np.asarray(b["P50"], dtype=float)[:horizon]
                bp10 = np.asarray(b["P10"], dtype=float)[:horizon]
                bp90 = np.asarray(b["P90"], dtype=float)[:horizon]
                rec["baseline"] = evaluate_forecast(test, bp50, bp10, bp90, scale)
                rec["baseline_selected_model"] = b["selected_model"]
                rec["baseline_demand_class"] = b["demand_class"]
                if b["recommended_order"] is not None:
                    b_sim = replenishment_simulation(
                        test, _simulate_orders(int(b["recommended_order"]), review, horizon),
                        b["lead_time"], float(b["initial_on_hand"]), unit_cost=unit_cost,
                    )
                    rec["baseline_simulation"] = b_sim
        records.append(rec)

    total_time = time.perf_counter() - wall0
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    def agg(key: str) -> dict:
        vals = [r[key] for r in records if key in r]
        if not vals:
            return {}
        out = {}
        for k in METRIC_KEYS:
            numbers = [v[k] for v in vals if v.get(k) is not None]
            if numbers:
                out[k] = round(float(np.mean(numbers)), 4)
        return out

    model_summary = {}
    for m, rows in all_model_errors.items():
        model_summary[m] = {
            "n": len(rows),
            "mean_mase": round(float(np.mean([r["mase"] for r in rows])), 4),
            "median_mase": round(float(np.median([r["mase"] for r in rows])), 4),
            "mean_wape": round(float(np.mean([r["wape"] for r in rows if r["wape"] is not None])), 4),
            "mean_bias": round(float(np.mean([r["bias"] for r in rows if r["bias"] is not None])), 4),
            "mean_mae": round(float(np.mean([r["mae"] for r in rows])), 4),
        }

    by_archetype = {}
    for arch in sorted({r["archetype"] for r in records}):
        sub = [r for r in records if r["archetype"] == arch]
        by_archetype[arch] = {
            "n": len(sub),
            "improved": {
                k: round(float(np.mean([r["improved"][k] for r in sub if r["improved"].get(k) is not None])), 4)
                for k in ("mae", "rmse", "wape", "bias", "mase", "coverage", "mean_width")
                if any(r["improved"].get(k) is not None for r in sub)
            },
            "baseline": (
                {k: round(float(np.mean([r["baseline"][k] for r in sub if k in r.get("baseline", {}) and r["baseline"][k] is not None])), 4)
                 for k in ("mae", "rmse", "wape", "bias", "mase", "coverage", "mean_width")
                 if any(r.get("baseline", {}).get(k) is not None for r in sub)}
                if any("baseline" in r for r in sub) else {}
            ),
            "improved_cost": round(float(np.mean([r["improved_simulation"]["total_cost"] for r in sub])), 2),
            "baseline_cost": round(float(np.mean([r["baseline_simulation"]["total_cost"] for r in sub])), 2)
            if any("baseline_simulation" in r for r in sub) else None,
        }

    summary = {
        "config": {"horizon": horizon, "holdout": holdout, "n_skus": len(records),
                   "csv": str(csv_path), "baseline_dir": str(baseline_dir) if baseline_dir else None,
                   "seed": 42},
        "total_runtime_s": round(total_time, 2),
        "mean_runtime_s_per_sku": round(total_time / len(records), 4),
        "throughput_skus_per_s": round(len(records) / total_time, 3),
        "peak_traced_memory_mb": round(peak / 1024 / 1024, 2),
        "improved_aggregate": agg("improved"),
        "baseline_aggregate": agg("baseline"),
        "improved_simulation_mean": {
            k: round(float(np.mean([r["improved_simulation"][k] for r in records])), 2)
            for k in ("lost_units", "stockout_days", "ending_inventory", "mean_inventory", "total_cost")
        },
        "baseline_simulation_mean": (
            {k: round(float(np.mean([r["baseline_simulation"][k] for r in records])), 2)
             for k in ("lost_units", "stockout_days", "ending_inventory", "mean_inventory", "total_cost")}
            if any("baseline_simulation" in r for r in records) else {}
        ),
        "model_by_model_rolling_origin": model_summary,
        "by_archetype": by_archetype,
        "selected_model_counts": {
            m: sum(1 for r in records if r["selected_model"] == m) for m in MODEL_CLASSES
        },
        "baseline_model_counts": {
            m: sum(1 for r in records if r.get("baseline_selected_model") == m)
            for m in sorted({r["baseline_selected_model"] for r in records
                             if r.get("baseline_selected_model") is not None})
        },
        "records": records,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary
