from __future__ import annotations

from dataclasses import dataclass
from math import ceil, sqrt

import numpy as np
from scipy.stats import norm

from .config import ReplenishmentConfig
from .errors import ValidationError
from .schemas import InventoryStateInput


@dataclass(frozen=True)
class InventorySnapshot:
    on_hand: float
    reserved: float
    incoming: float
    backordered: float

    @property
    def available(self) -> float:
        return max(0.0, self.on_hand - self.reserved)

    @property
    def inventory_position(self) -> float:
        return self.available + self.incoming - self.backordered

    def to_dict(self) -> dict:
        return {
            "on_hand_inventory": self.on_hand,
            "reserved_inventory": self.reserved,
            "available_inventory": self.available,
            "incoming_inventory": self.incoming,
            "backordered_inventory": self.backordered,
            "inventory_position": self.inventory_position,
        }


def round_up_to_multiple(quantity: int, multiple: int, minimum: int = 1) -> int:
    if multiple < 1 or minimum < 1:
        raise ValidationError("multiple and minimum must be positive integers")
    if quantity <= 0:
        return 0
    step = max(multiple, 1)
    return int(max(minimum, ceil(max(quantity, minimum) / step) * step))


class ReplenishmentEngine:
    def __init__(self, config: ReplenishmentConfig | None = None) -> None:
        self.config = config or ReplenishmentConfig()

    def safety_stock(
        self,
        z: float,
        lead_demand_std: float,
        lead_time: float = 0.0,
        lead_time_std: float = 0.0,
        mean_daily_demand: float = 0.0,
    ) -> float:
        variance = lead_demand_std ** 2 + (mean_daily_demand ** 2) * (lead_time_std ** 2)
        return float(z * sqrt(max(0.0, variance)))

    def calculate(
        self,
        inventory: InventoryStateInput | InventorySnapshot,
        p50: list[float],
        sigma_daily: float = 0.0,
        service_level: float | None = None,
        review_period_days: int | None = None,
        unit_cost: float | None = None,
        ordering_cost: float | None = None,
    ) -> dict:
        if isinstance(inventory, InventorySnapshot):
            snap = inventory
            lead_time = float(self.config.default_lead_time_days)
            lead_time_std = float(self.config.default_lead_time_std)
            moq = self.config.default_moq
            case_pack = self.config.default_case_pack
            unit_cost = unit_cost if unit_cost is not None else None
        else:
            snap = InventorySnapshot(
                on_hand=inventory.on_hand_inventory,
                reserved=inventory.reserved_inventory,
                incoming=inventory.incoming_inventory,
                backordered=inventory.backordered_inventory,
            )
            lead_time = float(inventory.supplier_lead_time)
            lead_time_std = float(inventory.lead_time_std)
            moq = inventory.moq
            case_pack = inventory.case_pack
            unit_cost = unit_cost if unit_cost is not None else inventory.unit_cost

        sl = service_level if service_level is not None else self.config.service_level
        if not 0.5 < sl < 1.0:
            raise ValidationError("service_level must be between 0.5 and 1.0")
        review = review_period_days if review_period_days is not None else self.config.review_period_days
        review = max(1, int(review))
        z = float(norm.ppf(sl))
        fc = np.asarray(p50, dtype=float)
        horizon = len(fc)
        L = max(0.0, lead_time)
        L_int = int(ceil(L))
        lead_demand = float(np.sum(fc[:L_int])) if L_int > 0 else 0.0
        if L > L_int and L_int < horizon:
            lead_demand += float(fc[L_int] * (L - L_int))
        mean_daily = float(np.mean(fc)) if horizon else 0.0

        raw_sigma = max(float(sigma_daily), 0.0)
        demand_hist_sigma = float(np.std(fc, ddof=1)) if horizon > 1 else 0.0
        sigma_d = max(raw_sigma, min(demand_hist_sigma, mean_daily * 0.5))
        sigma_ltd = sqrt(L * (sigma_d ** 2) + (mean_daily ** 2) * (lead_time_std ** 2))
        ss = ceil(self.safety_stock(z, sigma_ltd, L, lead_time_std, mean_daily))
        rop = ceil(lead_demand + ss)
        ip = snap.inventory_position

        cycle_days = L + review
        cycle_int = int(ceil(cycle_days))
        cycle_demand = float(np.sum(fc[:cycle_int])) if cycle_int > 0 else 0.0
        if cycle_days > cycle_int and cycle_int < horizon:
            cycle_demand += float(fc[cycle_int] * (cycle_days - cycle_int))
        if cycle_days > horizon and horizon > 0:
            cycle_demand += mean_daily * (cycle_days - horizon)
        sigma_cycle = sqrt(cycle_days * (sigma_d ** 2) + (mean_daily ** 2) * (lead_time_std ** 2))
        ss_cycle = ceil(self.safety_stock(z, sigma_cycle, cycle_days, lead_time_std, mean_daily))
        order_up_to = ceil(cycle_demand + ss_cycle)

        oc = ordering_cost if ordering_cost is not None else self.config.ordering_cost
        eoq = None
        if self.config.use_eoq and unit_cost and oc and mean_daily > 0 and self.config.annual_holding_rate > 0:
            annual_demand = mean_daily * 365.0
            holding_cost = unit_cost * self.config.annual_holding_rate
            eoq = int(ceil(sqrt(2.0 * annual_demand * oc / holding_cost)))

        target_units = max(0, order_up_to - int(ceil(ip)))
        if target_units == 0:
            recommended_order = 0
        else:
            if eoq is not None and eoq > 0:
                recommended_order = round_up_to_multiple(eoq, case_pack, moq)
            else:
                recommended_order = round_up_to_multiple(target_units, case_pack, moq)

        stockout_probability = float(1.0 - norm.cdf((ip - lead_demand) / sigma_ltd)) if sigma_ltd > 1e-9 else (
            0.0 if ip >= lead_demand else 1.0
        )
        expected_on_hand_at_delivery = ip + recommended_order - lead_demand
        overstock_units = max(0.0, expected_on_hand_at_delivery - order_up_to)
        status = "Critical" if ip <= rop else ("Low" if ip <= rop * 1.2 else "Healthy")

        reason = (
            f"Expected lead-time demand is {lead_demand:.1f} units over {L:.0f} days "
            f"and safety stock is {ss} units at a {sl * 100:.0f}% service level "
            f"(z={z:.2f}, daily forecast-error sigma={sigma_d:.2f}), giving a reorder point "
            f"of {rop} units. Inventory position is {ip:.0f} units "
            f"({snap.available:.0f} available + {snap.incoming:.0f} incoming "
            f"- {snap.backordered:.0f} backordered). "
        )
        if recommended_order == 0:
            reason += (
                f"The order-up-to target for the {cycle_days:.0f}-day protection interval is "
                f"{order_up_to} units, already covered by inventory position; do not order."
            )
        else:
            reason += (
                f"The order-up-to target for the {cycle_days:.0f}-day protection interval is "
                f"{order_up_to} units, so {target_units} units are needed; rounded to "
                f"{recommended_order} units (MOQ {moq}, case pack {case_pack}"
                + (f", EOQ {eoq}" if eoq else "") + ")."
            )

        return {
            **snap.to_dict(),
            "lead_time_days": L,
            "lead_time_std": lead_time_std,
            "lead_time_demand": round(lead_demand, 2),
            "service_level": sl,
            "service_level_z": round(z, 4),
            "daily_error_sigma": round(sigma_d, 4),
            "lead_time_demand_sigma": round(sigma_ltd, 4),
            "safety_stock": ss,
            "reorder_point": rop,
            "review_period_days": review,
            "protection_interval_days": cycle_days,
            "order_up_to_level": order_up_to,
            "moq": moq,
            "case_pack": case_pack,
            "recommended_order": int(recommended_order),
            "stockout_probability": round(stockout_probability, 4),
            "expected_on_hand_at_delivery": round(expected_on_hand_at_delivery, 2),
            "overstock_units": round(overstock_units, 2),
            "status": status,
            "explanation": reason,
        }
