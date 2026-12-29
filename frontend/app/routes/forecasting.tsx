import { useState } from "react";
import {
  CalendarClock,
  PackagePlus,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { Badge } from "~/components/ui/Badge";
import { Card } from "~/components/ui/Card";
import { ClientOnly } from "~/components/ui/ClientOnly";
import { Notice } from "~/components/ui/Notice";
import { PageHeader } from "~/components/ui/PageHeader";
import { Select } from "~/components/ui/Select";
import { formatNumber } from "~/components/ui/format";
import { ForecastChart } from "~/components/charts/ForecastChart";
import {
  defaultForecastSku,
  forecastScenarios,
  forecastSummary,
} from "~/data/forecasting";

const confidenceVariant = {
  High: "success" as const,
  Medium: "warning" as const,
  Low: "danger" as const,
};

export default function Forecasting() {
  const [selectedSku, setSelectedSku] = useState(defaultForecastSku);
  const scenario =
    forecastScenarios.find((item) => item.sku === selectedSku) ??
    forecastScenarios[0];

  const skuOptions = forecastScenarios.map((item) => ({
    value: item.sku,
    label: `${item.name} (${item.sku})`,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Planning"
        title="Demand Forecasting"
        description="Explore simulated weekly demand, confidence bands and indicative replenishment windows."
      />

      <Notice variant="warning" title="Simulated projections — not ML predictions">
        The historical series, forecasted demand, confidence intervals and stockout
        dates below are generated from deterministic sample formulas. No forecasting
        model, training pipeline or live sales feed is used.
      </Notice>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card bodyClassName="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Current stock</p>
            <TrendingUp className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
            {formatNumber(scenario.currentStock)} units
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {scenario.avgDailyDemand.toFixed(1)} units/day simulated demand
          </p>
        </Card>
        <Card bodyClassName="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Predicted stockout</p>
            <CalendarClock className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {scenario.predictedStockoutDate}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            ~{scenario.daysUntilStockout} days at current simulated rate
          </p>
        </Card>
        <Card bodyClassName="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">
              Suggested replenishment
            </p>
            <PackagePlus className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-indigo-700">
            +{formatNumber(scenario.suggestedReplenishment)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            45-day target cover · {scenario.leadTimeDays}d supplier lead time
          </p>
        </Card>
        <Card bodyClassName="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Simulated confidence</p>
            <ShieldAlert className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Badge variant={confidenceVariant[scenario.confidence]} dot>
              {scenario.confidence}
            </Badge>
            <span className="text-xs text-slate-500">{scenario.trend}% trend</span>
          </div>
          <p className="mt-2 text-xs text-slate-400">{scenario.confidenceLabel}</p>
        </Card>
      </div>

      <Card
        title="Historical sales & forecasted demand"
        subtitle="12 simulated weeks of history and 6 weeks of projected weekly units"
        action={<Select value={selectedSku} onChange={setSelectedSku} options={skuOptions} />}
      >
        <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-slate-800" />
            Historical sales
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-indigo-600" />
            Forecasted demand
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-sm bg-indigo-300/60" />
            Simulated confidence interval
          </span>
        </div>
        <ClientOnly
          fallback={<div className="h-80 animate-pulse rounded-lg bg-slate-50" />}
        >
          <ForecastChart data={scenario.points} />
        </ClientOnly>
        <div className="mt-4 rounded-lg bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <span className="font-semibold text-slate-900">{scenario.name}</span> ·{" "}
          <span className="font-mono">{scenario.sku}</span> — {scenario.category}.
          Confidence bounds widen across the horizon to reflect increasing sample
          uncertainty in this illustrative model.
        </div>
      </Card>

      <Card
        title="Replenishment scenarios"
        subtitle="Indicative quantities for the simulated planning window"
        bodyClassName="p-0"
        action={
          <span className="text-xs text-slate-400">
            Select a row to inspect its chart
          </span>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3 text-left">Product</th>
                <th className="px-4 py-3 text-left">SKU</th>
                <th className="px-4 py-3 text-right">Current stock</th>
                <th className="px-4 py-3 text-right">Avg. daily demand</th>
                <th className="px-4 py-3 text-left">Predicted stockout</th>
                <th className="px-4 py-3 text-center">Confidence</th>
                <th className="px-5 py-3 text-right">Suggested units</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {forecastScenarios.map((item) => {
                const active = item.sku === scenario.sku;
                return (
                  <tr
                    key={item.sku}
                    onClick={() => setSelectedSku(item.sku)}
                    className={`cursor-pointer transition-colors ${
                      active ? "bg-indigo-50/60" : "hover:bg-slate-50/70"
                    }`}
                  >
                    <td className="px-5 py-3.5 font-medium text-slate-900">
                      {item.name}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-500">
                      {item.sku}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-slate-700">
                      {formatNumber(item.currentStock)}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-slate-700">
                      {item.avgDailyDemand.toFixed(1)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      <span className="font-medium">{item.predictedStockoutDate}</span>
                      <span className="ml-1.5 text-xs text-slate-400">
                        ({item.daysUntilStockout}d)
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <Badge variant={confidenceVariant[item.confidence]}>
                        {item.confidence}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-indigo-700">
                      +{formatNumber(item.suggestedReplenishment)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-xs text-slate-500">
          {forecastSummary.simulatedScenarios} simulated scenarios ·{" "}
          {forecastSummary.atRiskCount} under 21 days of cover ·{" "}
          {formatNumber(forecastSummary.totalSuggestedUnits)} total suggested units
          across the full simulated catalogue.
        </div>
      </Card>
    </div>
  );
}
