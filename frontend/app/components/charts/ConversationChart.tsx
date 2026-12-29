import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ConversationAnalyticPoint } from "~/data/types";

function ConversationTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ dataKey?: string; value?: number }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const resolved = payload.find((item) => item.dataKey === "resolved")?.value ?? 0;
  const escalated = payload.find((item) => item.dataKey === "escalated")?.value ?? 0;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-slate-900">{label}</p>
      <p className="text-slate-600">Resolved: {resolved}</p>
      <p className="text-slate-600">Escalated: {escalated}</p>
      <p className="mt-1 border-t border-slate-100 pt-1 font-medium text-slate-900">
        Total: {resolved + escalated}
      </p>
    </div>
  );
}

export function ConversationChart({
  data,
}: {
  data: ConversationAnalyticPoint[];
}) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis
            dataKey="day"
            tick={{ fontSize: 10, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
            dy={8}
            interval={1}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<ConversationTooltip />} cursor={{ fill: "#f1f5f9" }} />
          <Bar
            dataKey="resolved"
            stackId="conversations"
            fill="#4f46e5"
            radius={[0, 0, 0, 0]}
            isAnimationActive={false}
          />
          <Bar
            dataKey="escalated"
            stackId="conversations"
            fill="#cbd5e1"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
