from __future__ import annotations

import logging
import time
from typing import Sequence

import numpy as np

from .classification import classify_demand, profile_to_dict
from .config import EngineConfig
from .errors import TenantIsolationError
from .models import make_forecaster
from .preprocessing import align_history, shift_dates
from .replenishment import InventorySnapshot, ReplenishmentEngine
from .schemas import ForecastRequest, InventoryStateInput, TenantContext
from .selection import select_model
from .storage import TenantStore
from .uncertainty import causal_conformal_evaluation

logger = logging.getLogger("storeos.forecast")


class ForecastService:
    def __init__(self, config: EngineConfig | None = None, store: TenantStore | None = None) -> None:
        self.config = config or EngineConfig.from_env()
        self.store = store
        self.replenishment = ReplenishmentEngine(self.config.replenishment)

    def _resolve_history(self, req: ForecastRequest):
        tenant = TenantContext(merchant_id=req.merchant_id, shop_id=req.shop_id)
        if req.history:
            return align_history(
                req.history, req.timestamps, req.out_of_stock_mask,
                self.config.default_timezone, self.config.assume_tz_if_naive,
            )
        if self.store is not None:
            events = self.store.get_sales_events(tenant, req.variant_id)
            if not events.empty:
                from .preprocessing import to_daily_series
                demand, censored = to_daily_series(
                    events, req.merchant_id, req.shop_id, req.variant_id,
                    self.config.default_timezone, self.config.assume_tz_if_naive,
                )
                dates = pd_dates(demand)
                return demand, censored, dates
        return align_history([], None, None)

    def forecast(self, req: ForecastRequest) -> dict:
        started = time.perf_counter()
        tenant = TenantContext(merchant_id=req.merchant_id, shop_id=req.shop_id)
        if req.inventory and (
            req.inventory.merchant_id != tenant.merchant_id
            or req.inventory.shop_id != tenant.shop_id
        ):
            raise TenantIsolationError("inventory belongs to another tenant")
        demand, censored, dates = self._resolve_history(req)
        y = demand.values.astype(float)
        horizon = req.horizon_days or self.config.backtest.horizon
        if horizon < 1 or horizon > 365:
            raise ValueError("horizon_days must be between 1 and 365")
        profile = classify_demand(demand, censored)
        selection = select_model(
            y, profile.demand_class, self.config, dates=dates, force_model=req.force_model
        )
        d_train = list(dates) if dates is not None else None
        calibrator, cal_coverage = causal_conformal_evaluation(
            selection.selected_model, y, self.config.backtest, self.config.uncertainty, dates
        )
        future_dates = shift_dates(dates, horizon)
        estimator = make_forecaster(selection.selected_model).fit(y, d_train)
        p50 = estimator.predict(horizon, future_dates)
        p10, p90 = calibrator.predict_intervals(p50)

        if req.inventory is not None:
            inv = req.inventory
        elif self.store is not None:
            stored = self.store.get_inventory_state(tenant, req.variant_id)
            inv = stored or InventoryStateInput(
                merchant_id=tenant.merchant_id, shop_id=tenant.shop_id,
                product_id=req.product_id, variant_id=req.variant_id,
                on_hand_inventory=float(y[-1]) if len(y) else 0.0,
                supplier_lead_time=self.config.replenishment.default_lead_time_days,
                moq=self.config.replenishment.default_moq,
                case_pack=self.config.replenishment.default_case_pack,
                category=req.category,
            )
        else:
            inv = InventoryStateInput(
                merchant_id=tenant.merchant_id, shop_id=tenant.shop_id,
                product_id=req.product_id, variant_id=req.variant_id,
                on_hand_inventory=0.0,
                supplier_lead_time=self.config.replenishment.default_lead_time_days,
                moq=self.config.replenishment.default_moq,
                case_pack=self.config.replenishment.default_case_pack,
                category=req.category,
            )
        inventory_snapshot = InventorySnapshot(
            on_hand=inv.on_hand_inventory, reserved=inv.reserved_inventory,
            incoming=inv.incoming_inventory, backordered=inv.backordered_inventory,
        )
        if self.store is not None:
            po_units = self.store.get_open_po_units(tenant, inv.variant_id)
            if po_units > 0:
                inventory_snapshot = InventorySnapshot(
                    on_hand=inv.on_hand_inventory, reserved=inv.reserved_inventory,
                    incoming=inv.incoming_inventory + po_units,
                    backordered=inv.backordered_inventory,
                )
        replenishment = self.replenishment.calculate(
            inventory_snapshot, p50.tolist(), sigma_daily=calibrator.sigma_daily_,
            service_level=req.service_level,
            review_period_days=req.review_period_days,
            unit_cost=inv.unit_cost,
        )
        return {
            "merchant_id": tenant.merchant_id,
            "shop_id": tenant.shop_id,
            "product_id": req.product_id,
            "variant_id": req.variant_id,
            "category": req.category or inv.category,
            "history_days": len(y),
            "demand_class": profile.demand_class,
            "demand_profile": profile_to_dict(profile),
            "model_selection": {
                "selected_model": selection.selected_model,
                "justification": selection.justification,
                "fallback": selection.fallback,
                "n_origins": selection.n_origins,
                "n_eval_points": selection.n_eval_points,
                "eval_demand": selection.eval_demand,
                "candidates": selection.results,
            },
            "forecast": {
                "horizon_days": horizon,
                "dates": [d.isoformat() for d in future_dates] if future_dates else None,
                "P10": [round(float(v), 3) for v in p10],
                "P50": [round(float(v), 3) for v in p50],
                "P90": [round(float(v), 3) for v in p90],
            },
            "uncertainty": {
                "method": "split-conformal-residuals",
                "target_coverage": self.config.uncertainty.target_coverage,
                "n_calibration_residuals": calibrator.n_calibration_,
                "q_low": round(calibrator.q_low_, 4),
                "q_high": round(calibrator.q_high_, 4),
                "sigma_daily": round(calibrator.sigma_daily_, 4),
                "causal_rolling_origin_coverage": cal_coverage,
            },
            "replenishment": replenishment,
            "runtime_ms": round((time.perf_counter() - started) * 1000, 2),
        }

    def forecast_batch(self, tenant: TenantContext, requests: Sequence[ForecastRequest]) -> dict:
        out = []
        for req in requests:
            if req.merchant_id != tenant.merchant_id or req.shop_id != tenant.shop_id:
                raise TenantIsolationError("batch request belongs to another tenant")
            out.append(self.forecast(req))
        return {"merchant_id": tenant.merchant_id, "shop_id": tenant.shop_id,
                "count": len(out), "forecasts": out}


def pd_dates(series):
    import pandas as pd
    idx = series.index
    if isinstance(idx, pd.DatetimeIndex):
        if idx.tz is None:
            return idx.tz_localize("UTC")
        return idx.tz_convert("UTC")
    return None
