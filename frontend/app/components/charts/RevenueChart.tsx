import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { RevenuePoint } from "~/data/types";
import { formatCompactCurrency, formatCurrency } from "../ui/format";

interface TooltipPayloadItem {
  dataKey?: string;
  value?: number;
  color?: string;
  name?: string;
}

function RevenueTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const current = payload.find((item) => item.dataKey === "revenue")?.value ?? 0;
  const previous =
    payload.find((item) => item.dataKey === "previousRevenue")?.value ?? 0;
  const orders = payload.find((item) => item.dataKey === "orders")?.value ?? 0;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs shadow-lg">
      <p className="mb-1.5 font-semibold text-slate-900">{label}</p>
      <div className="space-y-1 text-slate-600">
        <p className="flex items-center justify-between gap-4">
          <span>Current</span>
          <span className="font-semibold text-slate-900">
            {formatCurrency(current)}
          </span>
        </p>
        <p className="flex items-center justify-between gap-4">
          <span>Prior period</span>
          <span>{formatCurrency(previous)}</span>
        </p>
        <p className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1">
          <span>Orders</span>
          <span className="font-medium text-slate-900">{orders}</span>
        </p>
      </div>
    </div>
  );
}

export function RevenueChart({ data }: { data: RevenuePoint[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6366f1" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#6366f1" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis
            dataKey="period"
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
            dy={8}
          />
          <YAxis
            tickFormatter={formatCompactCurrency}
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
            width={54}
          />
          <Tooltip content={<RevenueTooltip />} cursor={{ stroke: "#cbd5e1", strokeDasharray: "4 4" }} />
          <Area
            type="monotone"
            dataKey="revenue"
            stroke="#4f46e5"
            strokeWidth={2.2}
            fill="url(#revenueFill)"
            activeDot={{ r: 4, fill: "#4f46e5", stroke: "#fff", strokeWidth: 2 }}
          />
          <Line
            type="monotone"
            dataKey="previousRevenue"
            stroke="#94a3b8"
            strokeWidth={1.5}
            strokeDasharray="5 4"
            dot={false}
            activeDot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
