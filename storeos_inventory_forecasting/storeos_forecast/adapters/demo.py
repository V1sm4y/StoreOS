from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from ..errors import ValidationError


def load_standardized_csv(path: str | Path) -> pd.DataFrame:
    df = pd.read_csv(path)
    required = {
        "merchant_id", "shop_id", "product_id", "variant_id", "timestamp",
        "units_sold", "on_hand_inventory", "incoming_inventory", "supplier_lead_time",
    }
    missing = required - set(df.columns)
    if missing:
        raise ValidationError(f"standardized CSV missing columns: {sorted(missing)}")
    df["timestamp"] = pd.to_datetime(df["timestamp"], utc=True)
    return df


def load_original_demo_csv(path: str | Path, merchant_id: str = "demo-merchant",
                           shop_id: str = "demo-shop") -> pd.DataFrame:
    raw = pd.read_csv(path, parse_dates=["Date"])
    raw["timestamp"] = pd.to_datetime(raw["Date"], utc=True)
    raw["merchant_id"] = merchant_id
    raw["shop_id"] = shop_id
    raw["product_id"] = raw["Product ID"]
    raw["variant_id"] = raw["Product ID"]
    raw["units_sold"] = raw["Units Sold"].astype(float)
    raw["on_hand_inventory"] = raw["Current Stock"].astype(float)
    raw["incoming_inventory"] = 0.0
    raw["supplier_lead_time"] = raw["Lead Time Days"].astype(float)
    raw["unit_cost"] = raw["Unit Price"].astype(float) if "Unit Price" in raw.columns else np.nan
    raw["case_pack"] = raw["Pack Size"].astype(int) if "Pack Size" in raw.columns else 1
    raw["category"] = raw["Category"] if "Category" in raw.columns else None
    return raw
