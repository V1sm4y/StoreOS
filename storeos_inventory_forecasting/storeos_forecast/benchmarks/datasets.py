from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

ARCHETYPES = (
    "smooth", "erratic", "intermittent", "lumpy", "seasonal",
    "trend", "zero_demand", "short_history", "out_of_stock", "supplier_delay",
)

CATEGORY_CONFIG = {
    "smooth":         ("Beverage", 3, 12, 0.95, 0.0),
    "erratic":        ("Hardware", 10, 6, 0.95, 1.5),
    "intermittent":   ("Office", 5, 6, 0.95, 0.5),
    "lumpy":          ("MRO / Parts", 21, 1, 0.975, 4.0),
    "seasonal":       ("Seasonal", 7, 12, 0.90, 1.0),
    "trend":          ("Beverage", 4, 12, 0.95, 0.5),
    "zero_demand":    ("Office", 5, 1, 0.95, 0.0),
    "short_history":  ("Beverage", 4, 6, 0.95, 0.0),
    "out_of_stock":   ("Beverage", 3, 12, 0.95, 0.5),
    "supplier_delay": ("Hardware", 10, 6, 0.975, 2.0),
}


def generate_archetype(rng: np.random.Generator, archetype: str, n_days: int) -> np.ndarray:
    t = np.arange(n_days)
    if archetype == "zero_demand":
        return np.zeros(n_days, dtype=float)
    if archetype == "smooth":
        rate = float(rng.uniform(8, 18))
        return rng.poisson(rate, n_days).astype(float)
    if archetype == "erratic":
        rate = float(rng.uniform(4, 10))
        r = float(rng.uniform(0.5, 1.5))
        return rng.negative_binomial(r, r / (r + rate), n_days).astype(float)
    if archetype == "intermittent":
        p = float(rng.uniform(0.20, 0.40))
        active = rng.random(n_days) < p
        sizes = rng.poisson(float(rng.uniform(2, 5)), n_days)
        return np.where(active, sizes, 0.0).astype(float)
    if archetype == "lumpy":
        p = float(rng.uniform(0.04, 0.12))
        active = rng.random(n_days) < p
        sizes = rng.negative_binomial(0.6, 0.6 / (0.6 + float(rng.uniform(5, 15))), n_days)
        return np.where(active, sizes, 0.0).astype(float)
    if archetype == "seasonal":
        base = float(rng.uniform(5, 10))
        weekly = 1.0 + 0.35 * np.sin(2 * np.pi * t / 7.0)
        annual = 1.0 + 0.45 * np.sin(2 * np.pi * t / 91.0)
        rate = np.maximum(0.2, base * weekly * annual)
        return rng.poisson(rate).astype(float)
    if archetype == "trend":
        start = float(rng.uniform(3, 8))
        slope = float(rng.uniform(0.01, 0.04))
        return rng.poisson(np.maximum(0.2, start + slope * t)).astype(float)
    if archetype == "out_of_stock":
        return rng.poisson(float(rng.uniform(8, 15)), n_days).astype(float)
    if archetype == "supplier_delay":
        rate = float(rng.uniform(5, 12))
        return rng.negative_binomial(1.5, 1.5 / (1.5 + rate), n_days).astype(float)
    if archetype == "short_history":
        return rng.poisson(float(rng.uniform(6, 12)), n_days).astype(float)
    raise ValueError(f"unknown archetype: {archetype}")


def generate_dataset(
    n_skus: int = 120,
    history_days: int = 540,
    seed: int = 42,
    out_dir: str | Path = "data/benchmark",
    merchant_id: str = "merchant-benchmark",
    shop_id: str = "shop-benchmark",
) -> dict:
    rng = np.random.default_rng(seed)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    start = pd.Timestamp("2024-01-01", tz="UTC")
    dates = pd.date_range(start, periods=history_days, freq="D")
    rows = []
    meta = []
    for i in range(n_skus):
        archetype = ARCHETYPES[i % len(ARCHETYPES)]
        category, lead_time, case_pack, service_level, lead_time_std = CATEGORY_CONFIG[archetype]
        variant_id = f"VAR-{i + 1:04d}"
        demand = generate_archetype(rng, archetype, history_days)
        active_days = history_days if archetype != "short_history" else int(rng.integers(20, 45))
        censored = np.zeros(history_days, dtype=bool)
        if archetype == "out_of_stock" and history_days > 120:
            block_start = int(rng.integers(history_days - 120, history_days - 60))
            censored[block_start:block_start + int(rng.integers(7, 18))] = True
        units_sold = np.where(censored, 0.0, demand)
        units_sold[active_days:] = 0.0
        on_hand = float(np.mean(demand[-30:]) * (lead_time + 14) + 12)
        unit_cost = round(float(rng.uniform(1.5, 45.0)), 2)
        moq = int(case_pack * int(rng.integers(1, 3)))
        for d, units, is_censored in zip(dates, units_sold, censored):
            rows.append({
                "merchant_id": merchant_id,
                "shop_id": shop_id,
                "product_id": f"PROD-{i + 1:04d}",
                "variant_id": variant_id,
                "timestamp": d.isoformat(),
                "units_sold": float(units),
                "on_hand_inventory": on_hand,
                "reserved_inventory": 0.0,
                "incoming_inventory": 0.0,
                "backordered_inventory": 0.0,
                "supplier_lead_time": float(lead_time),
                "lead_time_std": float(lead_time_std),
                "unit_cost": unit_cost,
                "moq": moq,
                "case_pack": case_pack,
                "category": category,
                "archetype": archetype,
                "out_of_stock": bool(is_censored),
                "service_level": service_level,
                "active_days": active_days,
            })
        meta.append({
            "variant_id": variant_id, "product_id": f"PROD-{i + 1:04d}",
            "archetype": archetype, "category": category,
            "lead_time": lead_time, "lead_time_std": lead_time_std,
            "moq": moq, "case_pack": case_pack, "unit_cost": unit_cost,
            "service_level": service_level, "active_days": active_days,
            "total_days": history_days,
        })
    df = pd.DataFrame(rows)
    csv_path = out_dir / "benchmark_sales.csv"
    meta_path = out_dir / "benchmark_metadata.json"
    df.to_csv(csv_path, index=False)
    meta_path.write_text(json.dumps({
        "seed": seed, "n_skus": n_skus, "history_days": history_days,
        "merchant_id": merchant_id, "shop_id": shop_id, "skus": meta,
    }, indent=2), encoding="utf-8")
    return {"csv": csv_path, "metadata": meta_path, "n_rows": len(df), "n_skus": n_skus}
