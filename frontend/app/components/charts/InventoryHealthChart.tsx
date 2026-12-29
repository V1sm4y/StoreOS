import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

export interface HealthSlice {
  name: string;
  value: number;
  color: string;
}

function HealthTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: HealthSlice }>;
}) {
  if (!active || !payload?.length) return null;
  const slice = payload[0]?.payload;
  if (!slice) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-slate-900">{slice.name}</p>
      <p className="mt-0.5 text-slate-600">{slice.value} SKUs</p>
    </div>
  );
}

export function InventoryHealthChart({ data }: { data: HealthSlice[] }) {
  const total = data.reduce((sum, slice) => sum + slice.value, 0);

  return (
    <div className="relative h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={62}
            outerRadius={86}
            paddingAngle={3}
            stroke="none"
          >
            {data.map((slice) => (
              <Cell key={slice.name} fill={slice.color} />
            ))}
          </Pie>
          <Tooltip content={<HealthTooltip />} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold tracking-tight text-slate-900">
          {total}
        </span>
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Total SKUs
        </span>
      </div>
    </div>
  );
}
