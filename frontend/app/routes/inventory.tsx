import { useMemo, useState } from "react";
import { useLoaderData, useSearchParams } from "react-router";
import { Boxes, PackagePlus, TrendingDown } from "lucide-react";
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
import { formatNumber } from "~/components/ui/format";
import type { InventoryItem, StockStatus } from "~/data/types";
import { prisma } from "../.server/db/prisma";
import { resolveStoreContext } from "../.server/db/tenant";
import { toRouteError } from "../.server/errors";
import { getInventoryLevels } from "../.server/services/inventory";
import { inventoryQuerySchema, parseInput } from "../.server/services/validation";

export async function loader({ request }: { request: Request }) {
  try {
    const query = parseInput(inventoryQuerySchema, {
      locationId: new URL(request.url).searchParams.get("locationId") ?? undefined,
      limit: 200,
    });
    const store = await resolveStoreContext(request);
    const inventory = await getInventoryLevels(prisma, store.storeId, query);
    return { ok: true as const, inventory };
  } catch (error) {
    return { ok: false as const, error: toRouteError(error) };
  }
}

type LoaderData = Awaited<ReturnType<typeof loader>>;

const statusVariant: Record<StockStatus, "success" | "warning" | "danger" | "indigo"> = {
  Healthy: "success",
  "Low stock": "warning",
  Critical: "danger",
  Overstock: "indigo",
};

const statusRank: Record<StockStatus, number> = {
  Critical: 0,
  "Low stock": 1,
  Healthy: 2,
  Overstock: 3,
};

const statusOptions = [
  { value: "all", label: "All statuses" },
  ...(["Critical", "Low stock", "Healthy", "Overstock"] as StockStatus[]).map(
    (status) => ({ value: status, label: status }),
  ),
];

const sortOptions = [
  { value: "name", label: "Product name" },
  { value: "availableQuantity", label: "Available quantity" },
  { value: "unitsSold30d", label: "Units sold" },
  { value: "avgDailyDemand", label: "Avg. daily demand" },
  { value: "daysOfCover", label: "Days of cover" },
  { value: "stockStatus", label: "Stock status" },
  { value: "replenishmentRecommendation", label: "Replenishment" },
];

const columns: Column<InventoryItem>[] = [
  {
    key: "name",
    header: "Product",
    sortValue: (item) => item.name,
    render: (item) => (
      <div>
        <p className="font-medium text-slate-900">{item.name}</p>
        <p className="text-xs text-slate-400">{item.category}</p>
      </div>
    ),
  },
  {
    key: "sku",
    header: "SKU",
    sortValue: (item) => item.sku,
    render: (item) => (
      <span className="font-mono text-xs text-slate-600">{item.sku}</span>
    ),
  },
  {
    key: "availableQuantity",
    header: "Available",
    align: "right",
    sortValue: (item) => item.availableQuantity,
    render: (item) => (
      <span className="font-medium tabular-nums text-slate-900">
        {formatNumber(item.availableQuantity)}
      </span>
    ),
  },
  {
    key: "unitsSold30d",
    header: "Units sold (30d)",
    align: "right",
    sortValue: (item) => item.unitsSold30d,
    render: (item) => (
      <span className="tabular-nums">{formatNumber(item.unitsSold30d)}</span>
    ),
  },
  {
    key: "avgDailyDemand",
    header: "Avg. daily demand",
    align: "right",
    sortValue: (item) => item.avgDailyDemand,
    render: (item) => (
      <span className="tabular-nums">{item.avgDailyDemand.toFixed(1)} / day</span>
    ),
  },
  {
    key: "daysOfCover",
    header: "Days of cover",
    align: "right",
    sortValue: (item) => item.daysOfCover,
    render: (item) => (
      <span className="tabular-nums text-slate-600">
        {item.daysOfCover.toFixed(1)} d
      </span>
    ),
  },
  {
    key: "stockStatus",
    header: "Stock status",
    sortValue: (item) => statusRank[item.stockStatus],
    render: (item) => (
      <Badge variant={statusVariant[item.stockStatus]} dot>
        {item.stockStatus}
      </Badge>
    ),
  },
  {
    key: "replenishmentRecommendation",
    header: "Replenishment",
    align: "right",
    sortValue: (item) => item.replenishmentRecommendation,
    render: (item) =>
      item.replenishmentRecommendation > 0 ? (
        <span className="font-medium tabular-nums text-indigo-700">
          +{formatNumber(item.replenishmentRecommendation)} units
        </span>
      ) : (
        <span className="text-xs text-slate-400">None</span>
      ),
  },
];

export default function Inventory() {
  const [searchParams, setSearchParams] = useSearchParams();
  const data = useLoaderData() as LoaderData;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [sortKey, setSortKey] = useState("replenishmentRecommendation");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  const locationId = searchParams.get("locationId") ?? "all";

  const filteredRows = useMemo(() => {
    if (!data.ok) return [];
    const normalized = query.trim().toLowerCase();
    const matching = data.inventory.rows.filter((item) => {
      const matchesQuery =
        !normalized ||
        item.name.toLowerCase().includes(normalized) ||
        item.sku.toLowerCase().includes(normalized) ||
        item.category.toLowerCase().includes(normalized);
      const matchesCategory = category === "all" || item.category === category;
      const matchesStatus = status === "all" || item.stockStatus === status;
      return matchesQuery && matchesCategory && matchesStatus;
    });
    return sortRows(matching, columns, sortKey, sortDirection);
  }, [data, query, category, status, sortKey, sortDirection]);

  function handleSortChange(key: string) {
    if (key === sortKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection(key === "name" || key === "sku" ? "asc" : "desc");
    }
  }

  function handleLocationChange(next: string) {
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        if (next === "all") params.delete("locationId");
        else params.set("locationId", next);
        return params;
      },
      { preventScrollReset: true },
    );
  }

  if (!data.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Stock control"
          title="Inventory"
          description="Track availability, sell-through and calculated replenishment across the simulated catalogue."
        />
        <Notice variant="warning" title="Database unavailable">
          {data.error.message} Start PostgreSQL, then run{" "}
          <code className="font-mono">npm run db:migrate</code> and{" "}
          <code className="font-mono">npm run db:seed</code> in the frontend project.
        </Notice>
      </div>
    );
  }

  const inventory = data.inventory;
  const categoryOptions = [
    { value: "all", label: "All categories" },
    ...inventory.categories.map((entry) => ({ value: entry, label: entry })),
  ];
  const locationOptions = [
    { value: "all", label: "All locations" },
    ...inventory.locations.map((location) => ({
      value: location.id,
      label: `${location.name} (${location.code})`,
    })),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Stock control"
        title="Inventory"
        description="Track availability, sell-through and calculated replenishment across the simulated catalogue."
      />

      <Notice>
        Stock status and replenishment figures are calculated from PostgreSQL inventory
        levels and 30-day paid order demand (45-day target cover). No live inventory sync
        or purchase orders exist.
      </Notice>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card bodyClassName="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Tracked SKUs</p>
            <Boxes className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
            {inventory.rows.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {inventory.categories.length} categories
          </p>
        </Card>
        <Card bodyClassName="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Inventory value at cost</p>
            <TrendingDown className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
            ${formatNumber(Math.round(inventory.inventoryValue))}
          </p>
          <p className="mt-1 text-xs text-slate-400">Simulated unit costs</p>
        </Card>
        <Card bodyClassName="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Suggested replenishment</p>
            <PackagePlus className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-indigo-700">
            {formatNumber(inventory.totalReplenishment)} units
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Across {inventory.lowStockCount} low-stock or critical SKUs
          </p>
        </Card>
      </div>

      <Card
        title="Stock levels & recommendations"
        subtitle={`Showing ${filteredRows.length} of ${inventory.rows.length} simulated SKUs`}
        bodyClassName="p-0"
        action={
          <span className="text-xs text-slate-400">Click a column to sort</span>
        }
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-5 py-4">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search product or SKU..."
            className="min-w-[220px] flex-1 sm:max-w-xs"
          />
          <Select
            value={category}
            onChange={setCategory}
            options={categoryOptions}
            label="Category"
          />
          <Select
            value={status}
            onChange={setStatus}
            options={statusOptions}
            label="Status"
          />
          <Select
            value={locationId}
            onChange={handleLocationChange}
            options={locationOptions}
            label="Location"
          />
          <Select
            value={sortKey}
            onChange={(value) => {
              setSortKey(value);
              setSortDirection(value === "name" || value === "sku" ? "asc" : "desc");
            }}
            options={sortOptions}
            label="Sort"
          />
        </div>
        <DataTable
          rows={filteredRows}
          columns={columns}
          getRowId={(item) => item.id}
          sortKey={sortKey}
          sortDirection={sortDirection}
          onSortChange={handleSortChange}
          emptyMessage="No SKUs match the current search and filters."
        />
      </Card>
    </div>
  );
}
