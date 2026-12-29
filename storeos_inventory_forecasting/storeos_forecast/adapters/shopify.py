from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import ValidationError as PydanticValidationError

from ..errors import TenantIsolationError, ValidationError
from ..preprocessing import normalize_timestamp
from ..schemas import InventoryStateInput, SalesEvent, TenantContext
from ..storage import TenantStore


def _short_id(value: Any) -> str:
    text = str(value)
    return text.rsplit("/", 1)[-1] if "/" in text else text


class ShopifyAdapter:
    def __init__(self, store: TenantStore | None = None, default_timezone: str = "UTC",
                 assume_tz_if_naive: bool = True) -> None:
        self.store = store
        self.default_timezone = default_timezone
        self.assume_tz_if_naive = assume_tz_if_naive

    def _check_payload_tenant(self, payload: dict, tenant: TenantContext) -> None:
        for field in ("merchant_id", "shop_id"):
            if field in payload and payload[field] != getattr(tenant, field):
                raise TenantIsolationError(f"payload {field} does not match authenticated tenant")

    def parse_sales_events(self, payload: dict, tenant: TenantContext) -> list[SalesEvent]:
        self._check_payload_tenant(payload, tenant)
        events: list[SalesEvent] = []
        raw = payload.get("sales_events") or payload.get("events") or []
        for i, item in enumerate(raw):
            try:
                events.append(SalesEvent(
                    merchant_id=tenant.merchant_id,
                    shop_id=tenant.shop_id,
                    product_id=_short_id(item["product_id"]),
                    variant_id=_short_id(item["variant_id"]),
                    timestamp=normalize_timestamp(
                        item["timestamp"], self.default_timezone, self.assume_tz_if_naive
                    ),
                    units_sold=float(item["units_sold"]),
                    event_id=item.get("event_id") or f"flat-{i}-{item.get('order_id', '')}-{_short_id(item['variant_id'])}",
                    source=str(item.get("source", "shopify")),
                    order_id=item.get("order_id"),
                    out_of_stock=bool(item.get("out_of_stock", False)),
                    on_hand_inventory=item.get("on_hand_inventory"),
                    incoming_inventory=item.get("incoming_inventory"),
                    supplier_lead_time=item.get("supplier_lead_time"),
                    unit_cost=item.get("unit_cost"),
                ))
            except (KeyError, TypeError, ValueError, PydanticValidationError) as exc:
                raise ValidationError(f"invalid sales event at index {i}: {exc}") from exc

        variant_lookup = {}
        for product in payload.get("products", []):
            pid = _short_id(product.get("id", ""))
            for variant in product.get("variants", []):
                variant_lookup[_short_id(variant.get("id", ""))] = pid

        for order in payload.get("orders", []):
            order_id = str(order.get("id", ""))
            try:
                ts = normalize_timestamp(
                    order["created_at"], self.default_timezone, self.assume_tz_if_naive
                )
            except (KeyError, ValidationError) as exc:
                raise ValidationError(f"order {order_id} missing valid created_at: {exc}") from exc
            for idx, line in enumerate(order.get("line_items", [])):
                vid = _short_id(line.get("variant_id", ""))
                pid = _short_id(line.get("product_id", variant_lookup.get(vid, vid)))
                qty = float(line.get("quantity", 0))
                try:
                    events.append(SalesEvent(
                        merchant_id=tenant.merchant_id,
                        shop_id=tenant.shop_id,
                        product_id=pid,
                        variant_id=vid,
                        timestamp=ts,
                        units_sold=qty,
                        event_id=f"order:{order_id}:{vid}:{idx}",
                        source="shopify_order",
                        order_id=order_id,
                        out_of_stock=bool(line.get("out_of_stock", False)),
                        on_hand_inventory=line.get("on_hand_inventory"),
                        incoming_inventory=line.get("incoming_inventory"),
                        supplier_lead_time=line.get("supplier_lead_time"),
                        unit_cost=line.get("unit_cost"),
                    ))
                except PydanticValidationError as exc:
                    raise ValidationError(f"invalid line item {idx} in order {order_id}: {exc}") from exc
            for idx, refund in enumerate(order.get("refunds", [])):
                for j, line in enumerate(refund.get("refund_line_items", [])):
                    vid = _short_id(line.get("variant_id", ""))
                    qty = -abs(float(line.get("quantity", 0)))
                    try:
                        events.append(SalesEvent(
                            merchant_id=tenant.merchant_id,
                            shop_id=tenant.shop_id,
                            product_id=_short_id(line.get("product_id", variant_lookup.get(vid, vid))),
                            variant_id=vid,
                            timestamp=normalize_timestamp(
                                refund.get("created_at", order["created_at"]),
                                self.default_timezone, self.assume_tz_if_naive,
                            ),
                            units_sold=qty,
                            event_id=f"refund:{order_id}:{vid}:{idx}:{j}",
                            source="shopify_refund",
                            order_id=order_id,
                        ))
                    except (KeyError, ValidationError, PydanticValidationError) as exc:
                        raise ValidationError(f"invalid refund line in order {order_id}: {exc}") from exc
        return events

    def parse_inventory_events(self, payload: dict, tenant: TenantContext) -> list[InventoryStateInput]:
        self._check_payload_tenant(payload, tenant)
        states: list[InventoryStateInput] = []
        raw = payload.get("inventory_events", [])
        for i, item in enumerate(raw):
            try:
                states.append(InventoryStateInput(
                    merchant_id=tenant.merchant_id,
                    shop_id=tenant.shop_id,
                    product_id=_short_id(item["product_id"]),
                    variant_id=_short_id(item["variant_id"]),
                    on_hand_inventory=float(item.get("on_hand_inventory", item.get("on_hand", 0))),
                    reserved_inventory=float(item.get("reserved_inventory", 0)),
                    incoming_inventory=float(item.get("incoming_inventory", item.get("incoming", 0))),
                    backordered_inventory=float(item.get("backordered_inventory", 0)),
                    supplier_lead_time=float(item.get("supplier_lead_time", 7)),
                    lead_time_std=float(item.get("lead_time_std", 0)),
                    unit_cost=item.get("unit_cost"),
                    moq=int(item.get("moq", 1)),
                    case_pack=int(item.get("case_pack", 1)),
                    category=item.get("category"),
                ))
            except (KeyError, TypeError, ValueError, PydanticValidationError) as exc:
                raise ValidationError(f"invalid inventory event at index {i}: {exc}") from exc
        for level in payload.get("inventory_levels", []):
            vid = _short_id(level.get("variant_id", level.get("inventory_item_id", "")))
            try:
                states.append(InventoryStateInput(
                    merchant_id=tenant.merchant_id,
                    shop_id=tenant.shop_id,
                    product_id=_short_id(level.get("product_id", vid)),
                    variant_id=vid,
                    on_hand_inventory=float(level.get("on_hand", level.get("available", 0))),
                    reserved_inventory=float(level.get("reserved", 0)),
                    incoming_inventory=float(level.get("incoming", 0)),
                    backordered_inventory=float(level.get("backordered", 0)),
                    supplier_lead_time=float(level.get("lead_time_days", 7)),
                    lead_time_std=float(level.get("lead_time_std", 0)),
                    unit_cost=level.get("unit_cost"),
                    moq=int(level.get("moq", 1)),
                    case_pack=int(level.get("case_pack", 1)),
                    category=level.get("category"),
                ))
            except (KeyError, TypeError, ValueError, PydanticValidationError) as exc:
                raise ValidationError(f"invalid inventory level for {vid}: {exc}") from exc
        return states

    def ingest(self, payload: dict, tenant: TenantContext) -> dict:
        sales = self.parse_sales_events(payload, tenant)
        inventory = self.parse_inventory_events(payload, tenant)
        result = {"sales_events_parsed": len(sales), "inventory_events_parsed": len(inventory)}
        if self.store is not None:
            result["sales"] = self.store.ingest_sales_events(tenant, sales)
            for state in inventory:
                self.store.upsert_inventory_state(tenant, state)
            result["inventory_upserted"] = len(inventory)
        return result

    def load_history(self, tenant: TenantContext, variant_id: str):
        if self.store is None:
            raise ValidationError("adapter requires a TenantStore for history loading")
        df = self.store.get_sales_events(tenant, variant_id)
        if df.empty:
            return None, None
        from ..preprocessing import to_daily_series
        return to_daily_series(
            df, tenant.merchant_id, tenant.shop_id, variant_id,
            self.default_timezone, self.assume_tz_if_naive,
        )
