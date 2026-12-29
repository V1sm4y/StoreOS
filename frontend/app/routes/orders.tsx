import { useMemo, useState } from "react";
import { ShoppingBag, X } from "lucide-react";
import { Badge } from "~/components/ui/Badge";
import { Card } from "~/components/ui/Card";
import {
  DataTable,
  sortRows,
  type Column,
} from "~/components/ui/DataTable";
import { Notice } from "~/components/ui/Notice";
import { PageHeader } from "~/components/ui/PageHeader";
import { SearchInput } from "~/components/ui/SearchInput";
import { Select } from "~/components/ui/Select";
import { formatCurrency } from "~/components/ui/format";
import { fulfillmentStatuses, orders } from "~/data/orders";
import type { FulfillmentStatus, Order, PaymentStatus } from "~/data/types";

const fulfillmentVariant: Record<
  FulfillmentStatus,
  "success" | "warning" | "info" | "danger"
> = {
  Fulfilled: "success",
  Unfulfilled: "warning",
  "Partially fulfilled": "info",
  Cancelled: "danger",
};

const paymentVariant: Record<PaymentStatus, "success" | "warning" | "danger"> = {
  Paid: "success",
  Pending: "warning",
  Refunded: "danger",
};

const columns: Column<Order>[] = [
  {
    key: "id",
    header: "Order",
    sortValue: (order) => order.id,
    render: (order) => (
      <span className="font-medium tabular-nums text-slate-900">{order.id}</span>
    ),
  },
  {
    key: "customer",
    header: "Customer",
    sortValue: (order) => order.customer,
    render: (order) => (
      <div>
        <p className="font-medium text-slate-900">{order.customer}</p>
        <p className="text-xs text-slate-400">{order.email}</p>
      </div>
    ),
  },
  {
    key: "date",
    header: "Date",
    sortValue: (order) => order.date,
    render: (order) => <span className="text-xs text-slate-600">{order.date}</span>,
  },
  {
    key: "items",
    header: "Items",
    align: "right",
    sortValue: (order) => order.items,
    render: (order) => <span className="tabular-nums">{order.items}</span>,
  },
  {
    key: "total",
    header: "Total",
    align: "right",
    sortValue: (order) => order.total,
    render: (order) => (
      <span className="font-semibold tabular-nums text-slate-900">
        {formatCurrency(order.total)}
      </span>
    ),
  },
  {
    key: "channel",
    header: "Channel",
    sortValue: (order) => order.channel,
    render: (order) => <span className="text-xs text-slate-600">{order.channel}</span>,
  },
  {
    key: "payment",
    header: "Payment",
    sortValue: (order) => order.payment,
    render: (order) => (
      <Badge variant={paymentVariant[order.payment]}>{order.payment}</Badge>
    ),
  },
  {
    key: "fulfillment",
    header: "Fulfillment",
    sortValue: (order) => order.fulfillment,
    render: (order) => (
      <Badge variant={fulfillmentVariant[order.fulfillment]} dot>
        {order.fulfillment}
      </Badge>
    ),
  },
];

export default function Orders() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<string>("All statuses");
  const [sortKey, setSortKey] = useState("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [selected, setSelected] = useState<Order | null>(null);

  const filteredRows = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const matching = orders.filter((order) => {
      const matchesQuery =
        !normalized ||
        order.id.toLowerCase().includes(normalized) ||
        order.customer.toLowerCase().includes(normalized) ||
        order.email.toLowerCase().includes(normalized);
      const matchesStatus = status === "All statuses" || order.fulfillment === status;
      return matchesQuery && matchesStatus;
    });
    return sortRows(matching, columns, sortKey, sortDirection);
  }, [query, status, sortKey, sortDirection]);

  const totalValue = filteredRows.reduce((sum, order) => sum + order.total, 0);
  const unfulfilled = filteredRows.filter(
    (order) => order.fulfillment === "Unfulfilled",
  ).length;

  function handleSortChange(key: string) {
    if (key === sortKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("desc");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Transactions"
        title="Orders"
        description="Review simulated order activity, payment state and fulfilment progress."
      />

      <Notice>
        Sample orders are static demonstration records. No order data is fetched or
        modified, and no fulfilment actions are available.
      </Notice>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card bodyClassName="flex items-center gap-3 p-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
            <ShoppingBag className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs text-slate-500">Matching orders</p>
            <p className="text-lg font-semibold tabular-nums text-slate-900">
              {filteredRows.length}
            </p>
          </div>
        </Card>
        <Card bodyClassName="p-5">
          <p className="text-xs text-slate-500">Filtered order value</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
            {formatCurrency(totalValue)}
          </p>
        </Card>
        <Card bodyClassName="p-5">
          <p className="text-xs text-slate-500">Awaiting fulfilment</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-amber-700">
            {unfulfilled} orders
          </p>
        </Card>
      </div>

      <Card
        title="Order list"
        subtitle="Select a row to view simulated order details"
        bodyClassName="p-0"
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-5 py-4">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search order ID or customer..."
            className="min-w-[220px] flex-1 sm:max-w-sm"
          />
          <Select
            value={status}
            onChange={setStatus}
            options={fulfillmentStatuses.map((item) => ({
              value: item,
              label: item,
            }))}
            label="Fulfillment"
          />
        </div>
        <DataTable
          rows={filteredRows}
          columns={columns}
          getRowId={(order) => order.id}
          sortKey={sortKey}
          sortDirection={sortDirection}
          onSortChange={handleSortChange}
          onRowClick={setSelected}
          emptyMessage="No orders match the current search and filter."
        />
      </Card>

      {selected && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <div
            className="absolute inset-0 bg-slate-950/30"
            onClick={() => setSelected(null)}
            aria-hidden="true"
          />
          <aside className="relative h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                  Order details
                </p>
                <h2 className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                  {selected.id}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">{selected.date}</p>
              </div>
              <button
                type="button"
                aria-label="Close details"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <dl className="mt-5 space-y-4 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Customer</dt>
                <dd className="text-right font-medium text-slate-900">
                  {selected.customer}
                  <span className="block text-xs font-normal text-slate-400">
                    {selected.email}
                  </span>
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Channel</dt>
                <dd className="font-medium text-slate-900">{selected.channel}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Items</dt>
                <dd className="tabular-nums font-medium text-slate-900">
                  {selected.items}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Total</dt>
                <dd className="tabular-nums font-semibold text-slate-900">
                  {formatCurrency(selected.total)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Payment</dt>
                <dd>
                  <Badge variant={paymentVariant[selected.payment]}>
                    {selected.payment}
                  </Badge>
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Fulfillment</dt>
                <dd>
                  <Badge variant={fulfillmentVariant[selected.fulfillment]} dot>
                    {selected.fulfillment}
                  </Badge>
                </dd>
              </div>
            </dl>

            <Notice className="mt-6" title="Read-only sample">
              Line items, customer records and fulfilment actions are not available
              in this frontend prototype.
            </Notice>
          </aside>
        </div>
      )}
    </div>
  );
}
