from __future__ import annotations

import argparse
import json
import logging
import time
import tracemalloc
from pathlib import Path

from .benchmarks.datasets import generate_dataset
from .benchmarks.runner import run_comparison
from .config import EngineConfig
from .schemas import ForecastRequest, TenantContext
from .service import ForecastService


def cmd_serve(args):
    import uvicorn
    uvicorn.run("storeos_forecast.api:app", host=args.host, port=args.port, log_level=args.log_level)


def cmd_generate_data(args):
    info = generate_dataset(
        n_skus=args.n_skus, history_days=args.days, seed=args.seed, out_dir=args.out
    )
    print(json.dumps({k: str(v) for k, v in info.items()}))


def cmd_benchmark(args):
    summary = run_comparison(
        csv_path=Path(args.csv),
        out_path=Path(args.out),
        baseline_dir=Path(args.baseline_dir) if args.baseline_dir else None,
        baseline_results_json=Path(args.baseline_results) if args.baseline_results else None,
        horizon=args.horizon,
        holdout=args.holdout,
        max_skus=args.max_skus,
        evaluate_all_models=not args.skip_all_models,
    )
    brief = {k: v for k, v in summary.items() if k != "records"}
    print(json.dumps(brief, indent=2))


def cmd_perf(args):
    out = []
    for n in args.sku_counts:
        csv = Path(args.data_dir) / f"perf_{n}.csv"
        generate_dataset(n_skus=n, history_days=args.days, seed=args.seed, out_dir=csv.parent)
        renamed = Path(csv.parent) / "benchmark_sales.csv"
        renamed.replace(csv)
        tracemalloc.start()
        t0 = time.perf_counter()
        summary = run_comparison(
            csv_path=csv,
            out_path=Path(args.data_dir) / f"perf_{n}_results.json",
            horizon=args.horizon, holdout=args.horizon,
            max_skus=n, evaluate_all_models=False,
        )
        elapsed = time.perf_counter() - t0
        _, peak = tracemalloc.get_traced_memory()
        tracemalloc.stop()
        out.append({
            "n_skus": n, "runtime_s": round(elapsed, 3),
            "mean_latency_ms_per_sku": round(1000 * summary["mean_runtime_s_per_sku"], 2),
            "throughput_skus_per_s": summary["throughput_skus_per_s"],
            "peak_traced_memory_mb": round(peak / 1024 / 1024, 2),
        })
        print(json.dumps(out[-1]))
    Path(args.data_dir, "performance_summary.json").write_text(json.dumps(out, indent=2), encoding="utf-8")


def cmd_forecast(args):
    service = ForecastService(EngineConfig.from_env())
    req = ForecastRequest(
        merchant_id=args.merchant_id, shop_id=args.shop_id,
        product_id=args.product_id, variant_id=args.variant_id,
        history=[float(x) for x in args.history.split(",") if x.strip()],
        horizon_days=args.horizon,
    )
    print(json.dumps(service.forecast(req), indent=2))


def main():
    ap = argparse.ArgumentParser(prog="storeos-forecast")
    sub = ap.add_subparsers(dest="command", required=True)

    p = sub.add_parser("serve")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8000)
    p.add_argument("--log-level", default="info")
    p.set_defaults(func=cmd_serve)

    p = sub.add_parser("generate-data")
    p.add_argument("--n-skus", type=int, default=120)
    p.add_argument("--days", type=int, default=540)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--out", default="data/benchmark")
    p.set_defaults(func=cmd_generate_data)

    p = sub.add_parser("benchmark")
    p.add_argument("--csv", required=True)
    p.add_argument("--out", default="data/comparison_results.json")
    p.add_argument("--baseline-dir", default=None)
    p.add_argument("--baseline-results", default=None)
    p.add_argument("--horizon", type=int, default=28)
    p.add_argument("--holdout", type=int, default=56)
    p.add_argument("--max-skus", type=int, default=0)
    p.add_argument("--skip-all-models", action="store_true")
    p.set_defaults(func=cmd_benchmark)

    p = sub.add_parser("perf")
    p.add_argument("--data-dir", default="data/perf")
    p.add_argument("--sku-counts", type=int, nargs="+", default=[10, 25, 50, 100])
    p.add_argument("--days", type=int, default=400)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--horizon", type=int, default=28)
    p.set_defaults(func=cmd_perf)

    p = sub.add_parser("forecast")
    p.add_argument("--merchant-id", default="demo")
    p.add_argument("--shop-id", default="demo")
    p.add_argument("--product-id", default="P1")
    p.add_argument("--variant-id", default="V1")
    p.add_argument("--history", required=True, help="comma-separated daily units")
    p.add_argument("--horizon", type=int, default=28)
    p.set_defaults(func=cmd_forecast)

    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO)
    args.func(args)


if __name__ == "__main__":
    main()
