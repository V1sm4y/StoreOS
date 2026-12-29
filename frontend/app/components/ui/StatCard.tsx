import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { MetricSummary } from "~/data/types";
import { Card } from "./Card";

interface StatCardProps {
  metric: MetricSummary;
  icon: React.ReactNode;
}

export function StatCard({ metric, icon }: StatCardProps) {
  const TrendIcon =
    metric.trend === "up"
      ? ArrowUpRight
      : metric.trend === "down"
        ? ArrowDownRight
        : Minus;
  const changeColor =
    metric.trend === "flat"
      ? "text-slate-600 bg-slate-100"
      : metric.positive
        ? "text-emerald-700 bg-emerald-50"
        : "text-rose-700 bg-rose-50";

  return (
    <Card bodyClassName="p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium text-slate-500">{metric.label}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-50 text-slate-500 ring-1 ring-inset ring-slate-100">
          {icon}
        </span>
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">
        {metric.value}
      </p>
      <div className="mt-3 flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-medium ${changeColor}`}
        >
          <TrendIcon className="h-3.5 w-3.5" />
          {metric.change}
        </span>
        <span className="truncate text-[11px] text-slate-400">{metric.footnote}</span>
      </div>
    </Card>
  );
}
