"""Run a paired head-to-head comparison on the original demo dataset.

Baseline is executed from a user-supplied unmodified checkout (--baseline-dir);
no baseline source code is stored or redistributed in this package.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pandas as pd

from storeos_forecast.adapters.demo import load_original_demo_csv
from storeos_forecast.benchmarks.runner import _baseline_predictions, run_comparison


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--baseline-dir", type=Path, required=True)
    ap.add_argument("--demo-csv", type=Path, required=True)
    ap.add_argument("--out", type=Path, default=Path("data/direct_comparison.json"))
    ap.add_argument("--horizon", type=int, default=28)
    ap.add_argument("--holdout", type=int, default=56)
    ap.add_argument("--max-skus", type=int, default=0)
    args = ap.parse_args()

    standardized = load_original_demo_csv(args.demo_csv)
    raw = pd.read_csv(args.demo_csv)
    for col in ("Current Stock", "Lead Time Days", "Pack Size", "Category", "Unit Price"):
        if col in raw.columns:
            standardized[col] = raw[col].values
    std_path = Path("data/demo_standardized.csv")
    std_path.parent.mkdir(parents=True, exist_ok=True)
    standardized.to_csv(std_path, index=False)

    print("Running original baseline pipeline (unmodified)...", flush=True)
    baseline = _baseline_predictions(
        args.baseline_dir, args.demo_csv, args.horizon, args.holdout, args.max_skus
    )
    Path("data/baseline_holdout_predictions.json").write_text(
        json.dumps(baseline, indent=2), encoding="utf-8"
    )
    print(f"Baseline done for {len(baseline)} SKUs; running improved engine...", flush=True)
    summary = run_comparison(
        csv_path=std_path, out_path=args.out,
        baseline_records=baseline, horizon=args.horizon,
        holdout=args.holdout, max_skus=args.max_skus,
        evaluate_all_models=True,
    )
    brief = {k: v for k, v in summary.items() if k != "records"}
    print(json.dumps(brief, indent=2))


if __name__ == "__main__":
    main()
