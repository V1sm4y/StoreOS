import { useMemo, useState } from "react";
import { Package } from "lucide-react";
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
import { formatCurrency, formatNumber } from "~/components/ui/format";
import {
  productCatalogue,
  productCategories,
  type ProductCatalogueEntry,
} from "~/data/products";

const productStatusVariant = {
  Active: "success" as const,
  Draft: "warning" as const,
  Archived: "neutral" as const,
};

const columns: Column<ProductCatalogueEntry>[] = [
  {
    key: "name",
    header: "Product",
    sortValue: (product) => product.name,
    render: (product) => (
      <div>
        <p className="font-medium text-slate-900">{product.name}</p>
        <p className="text-xs text-slate-400">{product.category}</p>
      </div>
    ),
  },
  {
    key: "sku",
    header: "SKU",
    sortValue: (product) => product.sku,
    render: (product) => (
      <span className="font-mono text-xs text-slate-600">{product.sku}</span>
    ),
  },
  {
    key: "price",
    header: "Price",
    align: "right",
    sortValue: (product) => product.price,
    render: (product) => (
      <span className="font-medium tabular-nums text-slate-900">
        {formatCurrency(product.price)}
      </span>
    ),
  },
  {
    key: "availableQuantity",
    header: "Available",
    align: "right",
    sortValue: (product) => product.availableQuantity,
    render: (product) => (
      <span className="tabular-nums">{formatNumber(product.availableQuantity)}</span>
    ),
  },
  {
    key: "salesChannel",
    header: "Sales channels",
    sortValue: (product) => product.salesChannel,
    render: (product) => (
      <span className="text-xs text-slate-600">{product.salesChannel}</span>
    ),
  },
  {
    key: "status",
    header: "Status",
    sortValue: (product) => product.status,
    render: (product) => (
      <Badge variant={productStatusVariant[product.status]} dot>
        {product.status}
      </Badge>
    ),
  },
];

export default function Products() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All categories");
  const [status, setStatus] = useState("All statuses");
  const [sortKey, setSortKey] = useState("name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  const filteredRows = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const matching = productCatalogue.filter((product) => {
      const matchesQuery =
        !normalized ||
        product.name.toLowerCase().includes(normalized) ||
        product.sku.toLowerCase().includes(normalized);
      const matchesCategory =
        category === "All categories" || product.category === category;
      const matchesStatus = status === "All statuses" || product.status === status;
      return matchesQuery && matchesCategory && matchesStatus;
    });
    return sortRows(matching, columns, sortKey, sortDirection);
  }, [query, category, status, sortKey, sortDirection]);

  const activeCount = productCatalogue.filter(
    (product) => product.status === "Active",
  ).length;

  function handleSortChange(key: string) {
    if (key === sortKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Catalogue"
        title="Products"
        description="Browse the simulated product catalogue, pricing and channel availability."
      />

      <Notice>
        Product records mirror the sample inventory module. No Shopify product
        catalogue is connected and editing is not supported.
      </Notice>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card bodyClassName="flex items-center gap-3 p-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
            <Package className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs text-slate-500">Catalogue size</p>
            <p className="text-lg font-semibold tabular-nums text-slate-900">
              {productCatalogue.length} products
            </p>
          </div>
        </Card>
        <Card bodyClassName="p-5">
          <p className="text-xs text-slate-500">Active listings</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-emerald-700">
            {activeCount}
          </p>
        </Card>
        <Card bodyClassName="p-5">
          <p className="text-xs text-slate-500">Categories</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
            {productCategories.length - 1}
          </p>
        </Card>
      </div>

      <Card
        title="Product catalogue"
        subtitle={`Showing ${filteredRows.length} of ${productCatalogue.length} products`}
        bodyClassName="p-0"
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
            options={productCategories.map((item) => ({
              value: item,
              label: item,
            }))}
            label="Category"
          />
          <Select
            value={status}
            onChange={setStatus}
            options={["All statuses", "Active", "Draft", "Archived"].map((item) => ({
              value: item,
              label: item,
            }))}
            label="Status"
          />
        </div>
        <DataTable
          rows={filteredRows}
          columns={columns}
          getRowId={(product) => product.id}
          sortKey={sortKey}
          sortDirection={sortDirection}
          onSortChange={handleSortChange}
          emptyMessage="No products match the current search and filters."
        />
      </Card>
    </div>
  );
}
