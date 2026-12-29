import { Link, useLoaderData, useSearchParams } from "react-router";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  DollarSign,
  Lightbulb,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";
import { ClientOnly } from "~/components/ui/ClientOnly";
import { Card } from "~/components/ui/Card";
import { Badge } from "~/components/ui/Badge";
import { Notice } from "~/components/ui/Notice";
import { PageHeader } from "~/components/ui/PageHeader";
import { StatCard } from "~/components/ui/StatCard";
import { InventoryHealthChart } from "~/components/charts/InventoryHealthChart";
import { RevenueChart } from "~/components/charts/RevenueChart";
import { formatCurrency } from "~/components/ui/format";
import type { FulfillmentStatus, RevenueRange } from "~/data/types";
import { prisma } from "../.server/db/prisma";
import { resolveStoreContext } from "../.server/db/tenant";
import { toRouteError } from "../.server/errors";
import { getDashboardOverview } from "../.server/services/analytics";
import { overviewQuerySchema, parseInput } from "../.server/services/validation";

export async function loader({ request }: { request: Request }) {
  try {
    const range = parseInput(overviewQuerySchema, {
      range: new URL(request.url).searchParams.get("range") ?? undefined,
    }).range;
    const store = await resolveStoreContext(request);
    const overview = await getDashboardOverview(prisma, store, range);
    return { ok: true as const, overview };
  } catch (error) {
    return { ok: false as const, error: toRouteError(error) };
  }
}

type LoaderData = Awaited<ReturnType<typeof loader>>;

const metricIcons = [
  <DollarSign key="revenue" className="h-4 w-4" />,
  <ShoppingBag key="orders" className="h-4 w-4" />,
  <Boxes key="inventory" className="h-4 w-4" />,
  <AlertTriangle key="low" className="h-4 w-4" />,
];

const rangeOptions: { value: RevenueRange; label: string }[] = [
  { value: "30d", label: "30D" },
  { value: "90d", label: "90D" },
  { value: "12m", label: "12M" },
];

function fulfillmentVariant(status: FulfillmentStatus) {
  switch (status) {
    case "Fulfilled":
      return "success" as const;
    case "Unfulfilled":
      return "warning" as const;
    case "Partially fulfilled":
      return "info" as const;
    default:
      return "danger" as const;
  }
}

const insightStyles = {
  warning: "bg-rose-50 text-rose-600 ring-rose-100",
  opportunity: "bg-emerald-50 text-emerald-600 ring-emerald-100",
  info: "bg-sky-50 text-sky-600 ring-sky-100",
};

export default function Overview() {
  const [searchParams, setSearchParams] = useSearchParams();
  const data = useLoaderData() as LoaderData;
  const range = (searchParams.get("range") as RevenueRange) || "30d";

  function selectRange(next: RevenueRange) {
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        params.set("range", next);
        return params;
      },
      { preventScrollReset: true },
    );
  }

  if (!data.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Workspace"
          title="Overview"
          description="A single view of revenue, orders and inventory health across your simulated store."
        />
        <Notice variant="warning" title="Database unavailable">
          {data.error.message} Start PostgreSQL, then run{" "}
          <code className="font-mono">npm run db:migrate</code> and{" "}
          <code className="font-mono">npm run db:seed</code> in the frontend project.
        </Notice>
      </div>
    );
  }

  const overview = data.overview;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Overview"
        description={`${overview.store.name} · ${overview.store.slug} · deterministic simulated data`}
        actions={
          <Link
            to="/forecasting"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-700"
          >
            <TrendingUp className="h-4 w-4" />
            View forecasting
          </Link>
        }
      />

      <Notice title="Simulated store data">
        Figures, charts and insights are computed from PostgreSQL records produced by the
        deterministic seed. No Shopify store, analytics service or ML model is connected.
      </Notice>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {overview.metrics.map((metric, index) => (
          <StatCard
            key={metric.label}
            metric={metric}
            icon={metricIcons[index]}
          />
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card
          title="Revenue over time"
          subtitle="Current period compared with the prior period"
          action={
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {rangeOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => selectRange(option.value)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    range === option.value
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          }
          className="xl:col-span-2"
        >
          <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-indigo-600" />
              Current
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" />
              Prior period
            </span>
          </div>
          <ClientOnly
            fallback={
              <div className="h-72 animate-pulse rounded-lg bg-slate-50" />
            }
          >
            <RevenueChart data={overview.revenueOverTime} />
          </ClientOnly>
        </Card>

        <Card
          title="Inventory health"
          subtitle="SKUs grouped by calculated stock status"
        >
          <ClientOnly
            fallback={<div className="h-56 animate-pulse rounded-lg bg-slate-50" />}
          >
            <InventoryHealthChart data={overview.inventoryHealth} />
          </ClientOnly>
          <div className="mt-3 space-y-2">
            {overview.inventoryHealth.map((slice) => (
              <div
                key={slice.name}
                className="flex items-center justify-between text-xs"
              >
                <span className="inline-flex items-center gap-2 text-slate-600">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: slice.color }}
                  />
                  {slice.name}
                </span>
                <span className="font-medium tabular-nums text-slate-900">
                  {slice.value} SKUs
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card
          title="Recent orders"
          subtitle="Latest simulated transactions"
          action={
            <Link
              to="/orders"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
          bodyClassName="p-0"
          className="xl:col-span-2"
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3 text-left">Order</th>
                  <th className="px-4 py-3 text-left">Customer</th>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-right">Fulfillment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.recentOrders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-5 py-12 text-center text-sm text-slate-500"
                    >
                      No orders yet. Run <code className="font-mono">npm run db:seed</code> to populate this store.
                    </td>
                  </tr>
                ) : (
                  overview.recentOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium tabular-nums text-slate-900">
                        {order.orderNumber}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{order.customer}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {order.date}
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-900">
                        {formatCurrency(order.total)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Badge variant={fulfillmentVariant(order.fulfillment)} dot>
                          {order.fulfillment}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card
          title="Business insights"
          subtitle="Rule-based highlights from store data"
          action={<Lightbulb className="h-4 w-4 text-amber-500" />}
          bodyClassName="p-0"
        >
          <ul className="divide-y divide-slate-100">
            {overview.insights.map((insight) => (
              <li key={insight.id} className="p-5">
                <span
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ring-1 ring-inset ${
                    insightStyles[insight.severity]
                  }`}
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-slate-900">
                  {insight.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {insight.description}
                </p>
                <Link
                  to={insight.actionTo}
                  className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                >
                  {insight.actionLabel} <ArrowRight className="h-3 w-3" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
