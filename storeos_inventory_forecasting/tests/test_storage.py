from __future__ import annotations

import pytest

from storeos_forecast.errors import NotFoundError, TenantIsolationError, ValidationError
from storeos_forecast.schemas import InventoryStateInput, SalesEvent, TenantContext


def _event(tenant, units=2, eid="e1", day="2026-01-01T10:00:00Z"):
    return SalesEvent(
        merchant_id=tenant.merchant_id, shop_id=tenant.shop_id,
        product_id="P1", variant_id="V1", timestamp=day,
        units_sold=units, event_id=eid,
    )


def test_strict_tenant_isolation_on_sales(store):
    a = TenantContext(merchant_id="mA", shop_id="sA")
    b = TenantContext(merchant_id="mB", shop_id="sA")
    store.ingest_sales_events(a, [_event(a, 7)])
    store.ingest_sales_events(b, [_event(b, 99)])
    assert store.get_sales_events(a)["units_sold"].sum() == 7
    assert store.get_sales_events(b)["units_sold"].sum() == 99
    assert store.get_sales_events(TenantContext(merchant_id="mA", shop_id="sB")).empty
    with pytest.raises(TenantIsolationError):
        store.ingest_sales_events(a, [_event(b, 1)])


def test_duplicate_event_id_deduplication(store):
    a = TenantContext(merchant_id="mA", shop_id="sA")
    assert store.ingest_sales_events(a, [_event(a, 2), _event(a, 2)]) == {
        "inserted": 1, "duplicates": 1, "rejected": 0
    }


def test_po_lifecycle_and_tenant_scope(store):
    a = TenantContext(merchant_id="mA", shop_id="sA")
    b = TenantContext(merchant_id="mB", shop_id="sA")
    po = store.create_po(a, "P1", "V1", 24)
    assert store.get_open_po_units(a, "V1") == 24
    assert store.get_open_po_units(b, "V1") == 0
    assert store.receive_po(a, po["id"], 10)["status"] == "PARTIALLY_RECEIVED"
    assert store.get_open_po_units(a, "V1") == 14
    assert store.receive_po(a, po["id"], 14)["status"] == "RECEIVED"
    assert store.get_open_po_units(a, "V1") == 0
    with pytest.raises(NotFoundError):
        store.get_po(b, po["id"])
    with pytest.raises(ValidationError):
        store.receive_po(a, po["id"], 1)


def test_inventory_upsert_scoped(store):
    a = TenantContext(merchant_id="mA", shop_id="sA")
    b = TenantContext(merchant_id="mB", shop_id="sA")
    state = InventoryStateInput(
        merchant_id=a.merchant_id, shop_id=a.shop_id, product_id="P1", variant_id="V1",
        on_hand_inventory=50, case_pack=6, moq=12,
    )
    store.upsert_inventory_state(a, state)
    assert store.get_inventory_state(a, "V1").on_hand_inventory == 50
    assert store.get_inventory_state(b, "V1") is None
    with pytest.raises(TenantIsolationError):
        store.upsert_inventory_state(b, state)
