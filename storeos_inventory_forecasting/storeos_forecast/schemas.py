from __future__ import annotations

import math
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class TenantContext(BaseModel):
    model_config = ConfigDict(extra="forbid")

    merchant_id: str = Field(..., min_length=1, max_length=128)
    shop_id: str = Field(..., min_length=1, max_length=128)


class SalesEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    merchant_id: str = Field(..., min_length=1, max_length=128)
    shop_id: str = Field(..., min_length=1, max_length=128)
    product_id: str = Field(..., min_length=1, max_length=128)
    variant_id: str = Field(..., min_length=1, max_length=128)
    timestamp: datetime
    units_sold: float = Field(..., ge=-100000, le=100000)
    event_id: str | None = Field(None, max_length=256)
    source: str = Field("shopify", max_length=64)
    order_id: str | None = Field(None, max_length=128)
    out_of_stock: bool = False
    on_hand_inventory: float | None = Field(None, ge=0)
    incoming_inventory: float | None = Field(None, ge=0)
    supplier_lead_time: float | None = Field(None, ge=0, le=3650)
    unit_cost: float | None = Field(None, ge=0)

    @field_validator("timestamp")
    @classmethod
    def check_timestamp(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            raise ValueError("timestamp must be timezone-aware (ISO-8601 with offset or Z)")
        return v


class InventoryStateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    merchant_id: str
    shop_id: str
    product_id: str
    variant_id: str
    on_hand_inventory: float = Field(..., ge=0)
    reserved_inventory: float = Field(0, ge=0)
    incoming_inventory: float = Field(0, ge=0)
    backordered_inventory: float = Field(0, ge=0)
    supplier_lead_time: float = Field(7, ge=0, le=3650)
    lead_time_std: float = Field(0, ge=0, le=365)
    unit_cost: float | None = Field(None, ge=0)
    moq: int = Field(1, ge=1)
    case_pack: int = Field(1, ge=1)
    category: str | None = None


class ForecastRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    merchant_id: str = Field(..., min_length=1)
    shop_id: str = Field(..., min_length=1)
    product_id: str = Field(..., min_length=1)
    variant_id: str = Field(..., min_length=1)
    history: list[float] = Field(..., min_length=0)
    timestamps: list[datetime] | None = None
    horizon_days: int | None = None
    service_level: float | None = Field(None, gt=0.5, lt=1.0)
    review_period_days: int | None = Field(None, ge=1, le=365)
    inventory: InventoryStateInput | None = None
    category: str | None = None
    out_of_stock_mask: list[bool] | None = None
    force_model: str | None = None
    sources: list[str] | None = None

    @field_validator("history")
    @classmethod
    def check_finite_history(cls, v: list[float]) -> list[float]:
        if any(not math.isfinite(x) for x in v):
            raise ValueError("history must contain only finite numbers")
        return v

    @field_validator("timestamps")
    @classmethod
    def check_timestamps(cls, v: list[datetime] | None) -> list[datetime] | None:
        if v is not None and any(t.tzinfo is None for t in v):
            raise ValueError("timestamps must be timezone-aware (ISO-8601 with offset or Z)")
        return v

    @model_validator(mode="after")
    def check_lengths(self) -> "ForecastRequest":
        if self.timestamps is not None and len(self.timestamps) != len(self.history):
            raise ValueError("timestamps length must equal history length")
        if self.out_of_stock_mask is not None and len(self.out_of_stock_mask) != len(self.history):
            raise ValueError("out_of_stock_mask length must equal history length")
        if self.inventory is not None:
            if self.inventory.merchant_id != self.merchant_id or self.inventory.shop_id != self.shop_id:
                raise ValueError("inventory tenant must match request tenant")
            if self.inventory.variant_id != self.variant_id:
                raise ValueError("inventory variant_id must match request variant_id")
        return self


class BatchForecastRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    merchant_id: str
    shop_id: str
    requests: list[ForecastRequest]

    @model_validator(mode="after")
    def check_tenant(self) -> "BatchForecastRequest":
        for r in self.requests:
            if r.merchant_id != self.merchant_id or r.shop_id != self.shop_id:
                raise ValueError("batch contains request from another tenant")
        return self


class ShopifyIngestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    merchant_id: str = Field(..., min_length=1)
    shop_id: str = Field(..., min_length=1)
    source: Literal["mock", "sqlite"] = "mock"
    sales_events: list[dict[str, Any]] = Field(default_factory=list)
    inventory_events: list[dict[str, Any]] = Field(default_factory=list)
