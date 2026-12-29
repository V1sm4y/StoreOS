from __future__ import annotations

import pytest

from storeos_forecast.replenishment import ReplenishmentEngine, round_up_to_multiple
from storeos_forecast.schemas import InventoryStateInput


def _inv(**kwargs):
    base = dict(merchant_id="m", shop_id="s", product_id="p", variant_id="v",
                on_hand_inventory=20, reserved_inventory=0, incoming_inventory=0,
                backordered_inventory=0, supplier_lead_time=7, lead_time_std=0,
                unit_cost=5.0, moq=1, case_pack=1)
    base.update(kwargs)
    return InventoryStateInput(**base)


def test_inventory_buckets_and_position():
    eng = ReplenishmentEngine()
    res = eng.calculate(
        _inv(on_hand_inventory=100, reserved_inventory=30,
             incoming_inventory=20, backordered_inventory=5),
        [2.0] * 28, sigma_daily=1.0,
    )
    assert res["available_inventory"] == 70
    assert res["inventory_position"] == 85
    assert "inventory position" in res["explanation"]


def test_safety_stock_scales_with_service_level():
    eng = ReplenishmentEngine()
    low = eng.calculate(_inv(), [2.0] * 28, sigma_daily=2.0, service_level=0.90)
    high = eng.calculate(_inv(), [2.0] * 28, sigma_daily=2.0, service_level=0.99)
    assert high["safety_stock"] > low["safety_stock"]
    assert high["service_level_z"] > low["service_level_z"]


def test_reorder_point_equals_lead_demand_plus_safety_stock():
    eng = ReplenishmentEngine()
    res = eng.calculate(_inv(), [3.0] * 28, sigma_daily=1.0, service_level=0.95)
    assert res["lead_time_demand"] == pytest.approx(21.0)
    assert res["reorder_point"] == res["lead_time_demand"] + res["safety_stock"]


def test_moq_and_case_pack_respected():
    eng = ReplenishmentEngine()
    res = eng.calculate(_inv(on_hand_inventory=0, moq=24, case_pack=12),
                        [5.0] * 28, sigma_daily=1.0)
    assert res["recommended_order"] > 0
    assert res["recommended_order"] % 12 == 0
    assert res["recommended_order"] >= 24


def test_no_order_when_inventory_covers_target():
    eng = ReplenishmentEngine()
    res = eng.calculate(_inv(on_hand_inventory=5000), [2.0] * 28, sigma_daily=1.0)
    assert res["recommended_order"] == 0
    assert "do not order" in res["explanation"]


def test_lead_time_variability_increases_safety_stock():
    eng = ReplenishmentEngine()
    fixed = eng.calculate(_inv(lead_time_std=0), [5.0] * 28, sigma_daily=1.0)
    variable = eng.calculate(_inv(lead_time_std=4.0), [5.0] * 28, sigma_daily=1.0)
    assert variable["safety_stock"] > fixed["safety_stock"]


def test_round_up_to_multiple():
    assert round_up_to_multiple(13, 12) == 24
    assert round_up_to_multiple(1, 12, minimum=24) == 24
    assert round_up_to_multiple(0, 12) == 0
