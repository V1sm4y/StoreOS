import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ForecastPoint } from "~/data/types";

interface ForecastTooltipItem {
  dataKey?: string;
  value?: number;
}

function ForecastTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ForecastTooltipItem[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const get = (key: string) =>
    payload.find((item) => item.dataKey === key)?.value;

  const historical = get("historical");
  const expected = get("expected");
  const lower = get("lower");
  const upper = get("upper");

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs shadow-lg">
      <p className="mb-1.5 font-semibold text-slate-900">{label}</p>
      {historical !== undefined && (
        <p className="flex justify-between gap-5 text-slate-600">
          <span>Historical units</span>
          <span className="font-semibold text-slate-900">{historical}</span>
        </p>
      )}
      {expected !== undefined && (
        <>
          <p className="flex justify-between gap-5 text-slate-600">
            <span>Forecasted units</span>
            <span className="font-semibold text-indigo-700">{expected}</span>
          </p>
          <p className="flex justify-between gap-5 text-slate-600">
            <span>Simulated interval</span>
            <span>
              {lower}–{upper}
            </span>
          </p>
        </>
      )}
    </div>
  );
}

export function ForecastChart({ data }: { data: ForecastPoint[] }) {
  return (
    <div className="h-80 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 12, right: 10, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis
            dataKey="period"
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
            dy={8}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip
            content={<ForecastTooltip />}
            cursor={{ stroke: "#cbd5e1", strokeDasharray: "4 4" }}
          />
          <ReferenceLine
            x="Today"
            stroke="#94a3b8"
            strokeDasharray="4 4"
            label={{
              value: "Today",
              position: "top",
              fill: "#64748b",
              fontSize: 10,
            }}
          />
          <Area
            type="monotone"
            dataKey="lower"
            stackId="ci"
            stroke="none"
            fill="transparent"
            isAnimationActive={false}
            legendType="none"
          />
          <Area
            type="monotone"
            dataKey="band"
            stackId="ci"
            stroke="none"
            fill="#a5b4fc"
            fillOpacity={0.42}
            isAnimationActive={false}
            name="Simulated confidence interval"
          />
          <Line
            type="monotone"
            dataKey="historical"
            stroke="#334155"
            strokeWidth={2.2}
            dot={false}
            activeDot={{ r: 4, fill: "#334155", stroke: "#fff", strokeWidth: 2 }}
            name="Historical sales"
          />
          <Line
            type="monotone"
            dataKey="expected"
            stroke="#4f46e5"
            strokeWidth={2.2}
            strokeDasharray="6 4"
            dot={{ r: 2.5, fill: "#4f46e5", strokeWidth: 0 }}
            activeDot={{ r: 4, fill: "#4f46e5", stroke: "#fff", strokeWidth: 2 }}
            name="Simulated forecast"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
