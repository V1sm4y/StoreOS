from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

import pandas as pd

from .errors import NotFoundError, TenantIsolationError, ValidationError
from .preprocessing import normalize_timestamp
from .schemas import InventoryStateInput, SalesEvent, TenantContext

SCHEMA = """
CREATE TABLE IF NOT EXISTS sales_events (
    merchant_id TEXT NOT NULL,
    shop_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    variant_id TEXT NOT NULL,
    event_id TEXT NOT NULL,
    timestamp_utc TEXT NOT NULL,
    units_sold REAL NOT NULL,
    source TEXT NOT NULL,
    order_id TEXT,
    out_of_stock INTEGER NOT NULL DEFAULT 0,
    on_hand_inventory REAL,
    incoming_inventory REAL,
    supplier_lead_time REAL,
    unit_cost REAL,
    PRIMARY KEY (merchant_id, shop_id, event_id)
);
CREATE INDEX IF NOT EXISTS idx_sales_variant ON sales_events
    (merchant_id, shop_id, variant_id, timestamp_utc);
CREATE TABLE IF NOT EXISTS inventory_state (
    merchant_id TEXT NOT NULL,
    shop_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    variant_id TEXT NOT NULL,
    on_hand_inventory REAL NOT NULL,
    reserved_inventory REAL NOT NULL DEFAULT 0,
    incoming_inventory REAL NOT NULL DEFAULT 0,
    backordered_inventory REAL NOT NULL DEFAULT 0,
    supplier_lead_time REAL NOT NULL DEFAULT 7,
    lead_time_std REAL NOT NULL DEFAULT 0,
    unit_cost REAL,
    moq INTEGER NOT NULL DEFAULT 1,
    case_pack INTEGER NOT NULL DEFAULT 1,
    category TEXT,
    updated_at_utc TEXT NOT NULL,
    PRIMARY KEY (merchant_id, shop_id, variant_id)
);
CREATE TABLE IF NOT EXISTS purchase_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    merchant_id TEXT NOT NULL,
    shop_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    variant_id TEXT NOT NULL,
    qty_ordered INTEGER NOT NULL CHECK (qty_ordered > 0),
    qty_received INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    notes TEXT,
    created_at_utc TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_po_scope ON purchase_orders
    (merchant_id, shop_id, variant_id, status);
"""

OPEN_STATUSES = ("CONFIRMED", "PARTIALLY_RECEIVED")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class TenantStore:
    def __init__(self, db_path: str | Path = ":memory:") -> None:
        self.db_path = str(db_path)
        self._mem_conn: sqlite3.Connection | None = None
        if self.db_path != ":memory:":
            Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        else:
            self._mem_conn = sqlite3.connect(":memory:", check_same_thread=False)
            self._mem_conn.row_factory = sqlite3.Row
        with self.connect() as conn:
            conn.executescript(SCHEMA)

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = self._mem_conn
        if conn is None:
            conn = sqlite3.connect(self.db_path, timeout=30.0)
            conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            if self._mem_conn is None:
                conn.close()

    def close(self) -> None:
        if self._mem_conn is not None:
            self._mem_conn.close()
            self._mem_conn = None

    @staticmethod
    def _where(tenant: TenantContext, columns: list[str] | None = None) -> tuple[str, tuple]:
        cols = columns or []
        clause = "merchant_id = ? AND shop_id = ?"
        params: list = [tenant.merchant_id, tenant.shop_id]
        for col in cols:
            clause += f" AND {col} = ?"
        return clause, tuple(params)

    def ingest_sales_events(self, tenant: TenantContext, events: list[SalesEvent]) -> dict:
        inserted = 0
        duplicates = 0
        rows = []
        seen = set()
        for e in events:
            if e.merchant_id != tenant.merchant_id or e.shop_id != tenant.shop_id:
                raise TenantIsolationError("event tenant does not match authenticated tenant")
            eid = e.event_id or (
                f"{e.source}|{e.order_id or ''}|{e.variant_id}|"
                f"{normalize_timestamp(e.timestamp).isoformat()}|{e.units_sold}"
            )
            key = (tenant.merchant_id, tenant.shop_id, eid)
            if key in seen:
                duplicates += 1
                continue
            seen.add(key)
            rows.append((
                tenant.merchant_id, tenant.shop_id, e.product_id, e.variant_id,
                eid, normalize_timestamp(e.timestamp).isoformat(), e.units_sold,
                e.source, e.order_id, int(e.out_of_stock),
                e.on_hand_inventory, e.incoming_inventory,
                e.supplier_lead_time, e.unit_cost,
            ))
        if rows:
            with self.connect() as conn:
                before = conn.total_changes
                conn.executemany(
                    "INSERT OR IGNORE INTO sales_events VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    rows,
                )
                inserted = conn.total_changes - before
                duplicates += len(rows) - inserted
        return {"inserted": inserted, "duplicates": duplicates, "rejected": 0}

    def get_sales_events(
        self, tenant: TenantContext, variant_id: str | None = None,
        start: datetime | None = None, end: datetime | None = None,
    ) -> pd.DataFrame:
        cols = []
        params: list = []
        if variant_id is not None:
            cols.append("variant_id")
            params.append(variant_id)
        clause, base_params = self._where(tenant, cols)
        sql = f"SELECT * FROM sales_events WHERE {clause}"
        params = list(base_params) + params
        if start is not None:
            sql += " AND timestamp_utc >= ?"
            params.append(normalize_timestamp(start).isoformat())
        if end is not None:
            sql += " AND timestamp_utc <= ?"
            params.append(normalize_timestamp(end).isoformat())
        sql += " ORDER BY timestamp_utc ASC"
        with self.connect() as conn:
            df = pd.read_sql_query(sql, conn, params=params)
        if not df.empty:
            df["timestamp"] = pd.to_datetime(df["timestamp_utc"], utc=True)
            df["out_of_stock"] = df["out_of_stock"].astype(bool)
        return df

    def upsert_inventory_state(self, tenant: TenantContext, state: InventoryStateInput) -> None:
        if state.merchant_id != tenant.merchant_id or state.shop_id != tenant.shop_id:
            raise TenantIsolationError("inventory tenant does not match authenticated tenant")
        with self.connect() as conn:
            conn.execute(
                """INSERT INTO inventory_state VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                   ON CONFLICT(merchant_id, shop_id, variant_id) DO UPDATE SET
                   product_id=excluded.product_id,
                   on_hand_inventory=excluded.on_hand_inventory,
                   reserved_inventory=excluded.reserved_inventory,
                   incoming_inventory=excluded.incoming_inventory,
                   backordered_inventory=excluded.backordered_inventory,
                   supplier_lead_time=excluded.supplier_lead_time,
                   lead_time_std=excluded.lead_time_std,
                   unit_cost=excluded.unit_cost, moq=excluded.moq,
                   case_pack=excluded.case_pack, category=excluded.category,
                   updated_at_utc=excluded.updated_at_utc""",
                (
                    tenant.merchant_id, tenant.shop_id, state.product_id, state.variant_id,
                    state.on_hand_inventory, state.reserved_inventory, state.incoming_inventory,
                    state.backordered_inventory, state.supplier_lead_time, state.lead_time_std,
                    state.unit_cost, state.moq, state.case_pack, state.category, _now_iso(),
                ),
            )

    def get_inventory_state(self, tenant: TenantContext, variant_id: str) -> InventoryStateInput | None:
        clause, params = self._where(tenant, ["variant_id"])
        with self.connect() as conn:
            row = conn.execute(f"SELECT * FROM inventory_state WHERE {clause}",
                               (*params, variant_id)).fetchone()
        if row is None:
            return None
        return InventoryStateInput(
            merchant_id=row["merchant_id"], shop_id=row["shop_id"],
            product_id=row["product_id"], variant_id=row["variant_id"],
            on_hand_inventory=row["on_hand_inventory"],
            reserved_inventory=row["reserved_inventory"],
            incoming_inventory=row["incoming_inventory"],
            backordered_inventory=row["backordered_inventory"],
            supplier_lead_time=row["supplier_lead_time"],
            lead_time_std=row["lead_time_std"], unit_cost=row["unit_cost"],
            moq=row["moq"], case_pack=row["case_pack"], category=row["category"],
        )

    def create_po(self, tenant: TenantContext, product_id: str, variant_id: str,
                  quantity: int, notes: str | None = None) -> dict:
        if quantity <= 0:
            raise ValidationError("PO quantity must be positive")
        now = _now_iso()
        with self.connect() as conn:
            cur = conn.execute(
                "INSERT INTO purchase_orders VALUES (NULL,?,?,?,?,?,?,?,?,?,?)",
                (tenant.merchant_id, tenant.shop_id, product_id, variant_id,
                 quantity, 0, "CONFIRMED", notes, now, now),
            )
            po_id = cur.lastrowid
        return self.get_po(tenant, po_id)

    def get_po(self, tenant: TenantContext, po_id: int) -> dict:
        clause, params = self._where(tenant, ["id"])
        with self.connect() as conn:
            row = conn.execute(f"SELECT * FROM purchase_orders WHERE {clause}",
                               (*params, po_id)).fetchone()
        if row is None:
            raise NotFoundError(f"PO {po_id} not found for this tenant")
        return dict(row)

    def receive_po(self, tenant: TenantContext, po_id: int, quantity: int) -> dict:
        if quantity <= 0:
            raise ValidationError("received quantity must be positive")
        po = self.get_po(tenant, po_id)
        if po["status"] not in OPEN_STATUSES:
            raise ValidationError(f"PO {po_id} is not open")
        remaining = po["qty_ordered"] - po["qty_received"]
        if quantity > remaining:
            raise ValidationError(f"received quantity exceeds remaining {remaining}")
        new_received = po["qty_received"] + quantity
        status = "RECEIVED" if new_received >= po["qty_ordered"] else "PARTIALLY_RECEIVED"
        with self.connect() as conn:
            conn.execute(
                "UPDATE purchase_orders SET qty_received=?, status=?, updated_at_utc=? WHERE id=?",
                (new_received, status, _now_iso(), po_id),
            )
        return self.get_po(tenant, po_id)

    def cancel_po(self, tenant: TenantContext, po_id: int) -> dict:
        po = self.get_po(tenant, po_id)
        if po["status"] not in OPEN_STATUSES:
            raise ValidationError(f"PO {po_id} is not open")
        with self.connect() as conn:
            conn.execute(
                "UPDATE purchase_orders SET status='CANCELLED', updated_at_utc=? WHERE id=?",
                (_now_iso(), po_id),
            )
        return self.get_po(tenant, po_id)

    def get_open_po_units(self, tenant: TenantContext, variant_id: str) -> int:
        clause, params = self._where(tenant, ["variant_id"])
        sql = (f"SELECT COALESCE(SUM(qty_ordered - qty_received), 0) AS units "
               f"FROM purchase_orders WHERE {clause} AND status IN (?,?)")
        with self.connect() as conn:
            row = conn.execute(sql, (*params, variant_id, *OPEN_STATUSES)).fetchone()
        return int(row["units"])

    def list_pos(self, tenant: TenantContext, variant_id: str | None = None) -> list[dict]:
        cols = ["variant_id"] if variant_id is not None else []
        clause, params = self._where(tenant, cols)
        sql = f"SELECT * FROM purchase_orders WHERE {clause} ORDER BY id DESC"
        if variant_id is not None:
            params = (*params, variant_id)
        with self.connect() as conn:
            return [dict(r) for r in conn.execute(sql, params).fetchall()]

    def summary(self) -> dict:
        with self.connect() as conn:
            out = {}
            for table in ("sales_events", "inventory_state", "purchase_orders"):
                out[table] = int(conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0])
        return out
