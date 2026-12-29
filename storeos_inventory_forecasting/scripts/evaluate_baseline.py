"""Reproducible evaluation harness for the preserved original baseline.

This file contains ORIGINAL code written for StoreOS. It dynamically imports the
unmodified third-party baseline from a user-supplied --baseline-dir; no baseline
source code is copied into this package.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
import tracemalloc
from pathlib import Path

import numpy as np
import pandas as pd


def load_baseline_modules(baseline_dir: Path):
    sm = baseline_dir / "stock-management"
    if str(sm) not in sys.path:
        sys.path.insert(0, str(sm))
    from backend.services.demand_classifier import DemandClassifier
    from backend.services.forecast_engine import ForecastEngine
    from backend.services.inventory_recommender import InventoryRecommender
    from backend.services.model_router import ModelRouter

    return DemandClassifier, ForecastEngine, InventoryRecommender, ModelRouter


def metrics(actual: np.ndarray, pred: np.ndarray, p10: np.ndarray, p90: np.ndarray,
            train: np.ndarray) -> dict:
    actual = np.asarray(actual, dtype=float)
    pred = np.asarray(pred, dtype=float)
    p10 = np.asarray(p10, dtype=float)
    p90 = np.asarray(p90, dtype=float)
    err = actual - pred
    mae = float(np.mean(np.abs(err)))
    rmse = float(np.sqrt(np.mean(err ** 2)))
    wape = float(np.sum(np.abs(err)) / np.sum(actual)) if np.sum(actual) > 0 else None
    bias = float(np.sum(err) / np.sum(actual)) if np.sum(actual) > 0 else None
    seasonal_naive = np.concatenate([train[-7:], pred[:0]]) if len(train) >= 7 else np.zeros(len(actual))
    # Seasonal naive lag-7 applied directly to actual holdout origin (last 7 train days)
    scale = float(np.mean(np.abs(actual - np.concatenate([train[-7:], actual[:-7]])[:len(actual)])))
    mase = mae / scale if scale > 0 else None
    coverage = float(np.mean((actual >= p10) & (actual <= p90)))
    return {
        "mae": mae, "rmse": rmse, "wape": wape, "bias": bias,
        "mase_seasonal7": mase, "picoverage_p10_p90": coverage,
        "mean_interval_width": float(np.mean(p90 - p10)),
        "p10_breach_rate": float(np.mean(actual < p10)),
        "p90_breach_rate": float(np.mean(actual > p90)),
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--baseline-dir", type=Path, required=True)
    ap.add_argument("--csv", type=Path, required=True)
    ap.add_argument("--horizon", type=int, default=28)
    ap.add_argument("--max-skus", type=int, default=0)
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()

    DC, FE, IR, MR = load_baseline_modules(args.baseline_dir)
    df = pd.read_csv(args.csv, parse_dates=["Date"])
    skus = sorted(df["Product ID"].unique())
    if args.max_skus:
        skus = skus[:args.max_skus]

    records = []
    tracemalloc.start()
    wall0 = time.perf_counter()
    for sku in skus:
        rows = df[df["Product ID"] == sku].sort_values("Date")
        full = rows["Units Sold"].reset_index(drop=True).astype(float)
        train = full.iloc[:-args.horizon].reset_index(drop=True)
        test = full.iloc[-args.horizon:].reset_index(drop=True)
        meta = rows.iloc[-1]
        t0 = time.perf_counter()
        da = DC.analyze(train)
        wapes = {m: FE.run_backtest(train, m) for m in MR.MODEL_REGISTRY}
        routing = MR.route(da, wapes)
        selected = routing["selected_model"]
        q = FE.generate_quantiles(train, selected, args.horizon, da["daily_sales_std"])
        rep = IR.calculate(
            current_stock=int(meta["Current Stock"]),
            on_order_stock=0,
            category=str(meta["Category"]),
            lead_time_days=int(meta["Lead Time Days"]),
            daily_sales_std=da["daily_sales_std"],
            daily_forecast=q["P50"],
            pack_size=int(meta["Pack Size"]),
        )
        elapsed = time.perf_counter() - t0
        m = metrics(test.values, q["P50"], q["P10"], q["P90"], train.values)
        m.update({
            "sku_id": sku,
            "category": str(meta["Category"]),
            "demand_class": da["demand_class"],
            "selected_model": selected,
            "wape_backtest": wapes,
            "score": routing["model_scores"],
            "justification": routing["justification"],
            "replenishment": rep,
            "runtime_s": elapsed,
            "history_days": len(train),
        })
        records.append(m)
        print(f"{sku:12s} {str(meta['Category']):16s} {da['demand_class']:13s} "
              f"model={str(selected):10s} WAPE={m['wape'] if m['wape'] is not None else -1:.3f} "
              f"bias={m['bias'] if m['bias'] is not None else -1:+.3f} "
              f"cov={m['picoverage_p10_p90']:.2f} {elapsed:.2f}s", flush=True)

    elapsed_total = time.perf_counter() - wall0
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    summary = {
        "config": {"horizon": args.horizon, "train_days": 365 - args.horizon,
                   "total_days": 365, "skus": len(records), "csv": str(args.csv)},
        "total_runtime_s": elapsed_total,
        "mean_runtime_s_per_sku": elapsed_total / len(records),
        "peak_traced_memory_mb": peak / 1024 / 1024,
        "mean_metrics": {
            k: float(np.nanmean([r[k] for r in records if r[k] is not None]))
            for k in ["mae", "rmse", "wape", "bias", "mase_seasonal7",
                      "picoverage_p10_p90", "mean_interval_width", "runtime_s"]
        },
        "median_metrics": {
            k: float(np.nanmedian([r[k] for r in records if r[k] is not None]))
            for k in ["mae", "rmse", "wape", "bias", "mase_seasonal7",
                      "picoverage_p10_p90", "mean_interval_width", "runtime_s"]
        },
        "model_selection_counts": {
            m: sum(1 for r in records if r["selected_model"] == m)
            for m in list(MR.MODEL_REGISTRY) + [None]
        },
        "by_category": {},
        "records": records,
    }
    cats = sorted({r["category"] for r in records})
    for c in cats:
        sub = [r for r in records if r["category"] == c]
        summary["by_category"][c] = {
            "n": len(sub),
            "wape": float(np.nanmean([r["wape"] for r in sub if r["wape"] is not None])),
            "bias": float(np.nanmean([r["bias"] for r in sub if r["bias"] is not None])),
            "coverage": float(np.mean([r["picoverage_p10_p90"] for r in sub])),
        }
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in summary.items() if k != "records"}, indent=2))


if __name__ == "__main__":
    main()
