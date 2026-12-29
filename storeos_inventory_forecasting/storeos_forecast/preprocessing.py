from __future__ import annotations

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd

from .errors import ValidationError

STANDARD_COLUMNS = (
    "merchant_id", "shop_id", "product_id", "variant_id", "timestamp",
    "units_sold", "on_hand_inventory", "incoming_inventory", "supplier_lead_time",
    "unit_cost",
)


def normalize_timestamp(value: datetime | str, default_tz: str = "UTC",
                        assume_tz_if_naive: bool = True) -> datetime:
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError as exc:
            raise ValidationError(f"invalid ISO-8601 timestamp: {value!r}") from exc
    if not isinstance(value, datetime):
        raise ValidationError(f"invalid timestamp type: {type(value).__name__}")
    if value.tzinfo is None:
        if not assume_tz_if_naive:
            raise ValidationError("naive timestamps are not accepted")
        value = value.replace(tzinfo=ZoneInfo(default_tz))
    return value.astimezone(timezone.utc)


def deduplicate_events(df: pd.DataFrame) -> tuple[pd.DataFrame, int]:
    if df.empty:
        return df.copy(), 0
    work = df.copy()
    if "event_id" in work.columns:
        key = ["merchant_id", "shop_id", "event_id"]
        mask = work["event_id"].notna()
    else:
        key = ["merchant_id", "shop_id", "variant_id", "timestamp", "source", "order_id"]
        for col in key:
            if col not in work.columns:
                work[col] = ""
        mask = pd.Series(True, index=work.index)
    subset = work.loc[mask, key].astype(str)
    drop_idx = subset[subset.duplicated(keep="first")].index
    cleaned = work.drop(index=drop_idx).reset_index(drop=True)
    return cleaned, len(drop_idx)


def aggregate_daily_sales(
    events: pd.DataFrame,
    default_tz: str = "UTC",
    assume_tz_if_naive: bool = True,
    fill_missing_days: bool = True,
) -> pd.DataFrame:
    required = {"merchant_id", "shop_id", "product_id", "variant_id", "timestamp", "units_sold"}
    missing = required - set(events.columns)
    if missing:
        raise ValidationError(f"missing required columns: {sorted(missing)}")
    if events.empty:
        return pd.DataFrame(columns=[
            "merchant_id", "shop_id", "product_id", "variant_id", "date",
            "units_sold", "censored", "n_events",
        ])

    work = events.copy()
    work["timestamp"] = [
        normalize_timestamp(t, default_tz, assume_tz_if_naive) for t in work["timestamp"]
    ]
    work["units_sold"] = pd.to_numeric(work["units_sold"], errors="raise").astype(float)
    if "source" not in work.columns:
        work["source"] = "shopify"
    if "order_id" not in work.columns:
        work["order_id"] = ""
    if "out_of_stock" not in work.columns:
        work["out_of_stock"] = False
    work, _ = deduplicate_events(work)
    work["date"] = pd.to_datetime([t.date() for t in work["timestamp"]])
    group_cols = ["merchant_id", "shop_id", "product_id", "variant_id", "date"]
    agg = (
        work.groupby(group_cols, as_index=False)
        .agg(
            units_sold=("units_sold", "sum"),
            censored=("out_of_stock", "any"),
            n_events=("units_sold", "size"),
        )
        .sort_values(group_cols)
        .reset_index(drop=True)
    )
    if not fill_missing_days:
        return agg
    frames = []
    for keys, grp in agg.groupby(["merchant_id", "shop_id", "product_id", "variant_id"], sort=False):
        dates = pd.date_range(grp["date"].min(), grp["date"].max(), freq="D")
        complete = pd.DataFrame({"date": dates})
        for col, val in zip(["merchant_id", "shop_id", "product_id", "variant_id"], keys):
            complete[col] = val
        complete = complete.merge(grp, on=group_cols, how="left")
        complete["units_sold"] = complete["units_sold"].fillna(0.0)
        complete["censored"] = complete["censored"].astype("boolean").fillna(False).astype(bool)
        complete["n_events"] = complete["n_events"].fillna(0).astype(int)
        frames.append(complete)
    return pd.concat(frames, ignore_index=True)[
        ["merchant_id", "shop_id", "product_id", "variant_id", "date",
         "units_sold", "censored", "n_events"]
    ]


def to_daily_series(
    events: pd.DataFrame,
    merchant_id: str,
    shop_id: str,
    variant_id: str,
    default_tz: str = "UTC",
    assume_tz_if_naive: bool = True,
) -> tuple[pd.Series, pd.Series]:
    agg = aggregate_daily_sales(events, default_tz, assume_tz_if_naive)
    if agg.empty:
        return pd.Series(dtype=float), pd.Series(dtype=bool)
    scoped = agg[
        (agg["merchant_id"] == merchant_id)
        & (agg["shop_id"] == shop_id)
        & (agg["variant_id"] == variant_id)
    ]
    if scoped.empty:
        return pd.Series(dtype=float), pd.Series(dtype=bool)
    scoped = scoped.sort_values("date")
    demand = scoped["units_sold"].reset_index(drop=True)
    demand.index = pd.DatetimeIndex(scoped["date"].values, name="date")
    censored = scoped["censored"].astype(bool).reset_index(drop=True)
    censored.index = demand.index
    return demand, censored


def align_history(
    history: list[float],
    timestamps: list[datetime] | None,
    out_of_stock_mask: list[bool] | None,
    default_tz: str = "UTC",
    assume_tz_if_naive: bool = True,
) -> tuple[pd.Series, pd.Series, pd.DatetimeIndex | None]:
    values = pd.to_numeric(pd.Series(history), errors="raise").astype(float).values
    if np.any(~np.isfinite(values)):
        raise ValidationError("history contains non-finite values")
    if timestamps is not None and len(timestamps) == len(values):
        normalized = [normalize_timestamp(t, default_tz, assume_tz_if_naive) for t in timestamps]
        index = pd.DatetimeIndex(normalized, name="timestamp").tz_convert("UTC")
        order = np.argsort(index.values)
        index = index[order]
        values = values[order]
        if out_of_stock_mask is not None:
            mask = np.asarray(out_of_stock_mask, dtype=bool)[order]
        else:
            mask = np.zeros(len(values), dtype=bool)
        demand = pd.Series(values, index=index)
        censored = pd.Series(mask, index=index)
        daily_dates = pd.date_range(index.min().date(), index.max().date(), freq="D", tz="UTC")
        daily = pd.Series(0.0, index=daily_dates)
        by_day = demand.groupby(demand.index.date).sum()
        by_day.index = pd.DatetimeIndex(by_day.index, tz="UTC")
        daily.loc[by_day.index] = by_day.values
        cens_daily = pd.Series(False, index=daily_dates)
        c_by_day = censored.groupby(censored.index.date).any()
        c_by_day.index = pd.DatetimeIndex(c_by_day.index, tz="UTC")
        cens_daily.loc[c_by_day.index] = c_by_day.values
        return daily, cens_daily, daily_dates
    demand = pd.Series(values)
    mask = (
        np.asarray(out_of_stock_mask, dtype=bool)
        if out_of_stock_mask is not None else np.zeros(len(values), dtype=bool)
    )
    return demand, pd.Series(mask), None


def shift_dates(dates: pd.DatetimeIndex | None, horizon: int) -> list[datetime] | None:
    if dates is None or len(dates) == 0:
        return None
    start = dates[-1] + timedelta(days=1)
    tz = dates.tz
    if tz is None:
        start = start.replace(tzinfo=timezone.utc)
    return [start + timedelta(days=i) for i in range(horizon)]
