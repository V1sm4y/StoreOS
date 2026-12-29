import { useState } from "react";
import { Bell, Building2, Database, SlidersHorizontal } from "lucide-react";
import { Badge } from "~/components/ui/Badge";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Notice } from "~/components/ui/Notice";
import { PageHeader } from "~/components/ui/PageHeader";
import { Select } from "~/components/ui/Select";
import { Toggle } from "~/components/ui/Toggle";

export default function Settings() {
  const [storeName, setStoreName] = useState("Northline Goods (Demo)");
  const [currency, setCurrency] = useState("USD");
  const [timezone, setTimezone] = useState("America/New_York");
  const [lowStockAlerts, setLowStockAlerts] = useState(true);
  const [dailyDigest, setDailyDigest] = useState(false);
  const [simulatedForecasts, setSimulatedForecasts] = useState(true);
  const [saveNotice, setSaveNotice] = useState(false);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Preview the configuration surface for StoreOS. Controls are local and read-only in practice."
        actions={<Badge variant="indigo" dot>Prototype</Badge>}
      />

      <Notice>
        Settings are held in local component state for this session only. Nothing
        is persisted, transmitted or applied to a store.
      </Notice>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card
          title="Store profile"
          subtitle="Simulated merchant workspace details"
          action={<Building2 className="h-4 w-4 text-slate-400" />}
          bodyClassName="space-y-4 p-5"
        >
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700">
              Store name
            </span>
            <input
              type="text"
              value={storeName}
              onChange={(event) => setStoreName(event.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Currency"
              value={currency}
              onChange={setCurrency}
              options={[
                { value: "USD", label: "USD — US Dollar" },
                { value: "EUR", label: "EUR — Euro" },
                { value: "GBP", label: "GBP — British Pound" },
              ]}
              className="w-full justify-between"
            />
            <Select
              label="Timezone"
              value={timezone}
              onChange={setTimezone}
              options={[
                { value: "America/New_York", label: "America/New_York" },
                { value: "Europe/London", label: "Europe/London" },
                { value: "Europe/Stockholm", label: "Europe/Stockholm" },
              ]}
              className="w-full justify-between"
            />
          </div>
          <p className="text-xs text-slate-400">
            These values only label the demo interface; no store is linked.
          </p>
        </Card>

        <Card
          title="Notifications"
          subtitle="Illustrative alert preferences"
          action={<Bell className="h-4 w-4 text-slate-400" />}
          bodyClassName="space-y-5 p-5"
        >
          <Toggle
            checked={lowStockAlerts}
            onChange={setLowStockAlerts}
            label="Low-stock alerts"
            description="Example toggle for stock threshold notifications."
          />
          <Toggle
            checked={dailyDigest}
            onChange={setDailyDigest}
            label="Daily performance digest"
            description="Example toggle for scheduled summaries."
          />
        </Card>

        <Card
          title="Assistant & analytics"
          subtitle="Sample feature switches"
          action={<SlidersHorizontal className="h-4 w-4 text-slate-400" />}
          bodyClassName="space-y-5 p-5"
        >
          <Toggle
            checked={simulatedForecasts}
            onChange={setSimulatedForecasts}
            label="Show simulated forecast panels"
            description="Controls visibility of static sample projections only."
          />
          <div className="rounded-lg bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
            No model endpoints, API keys or merchant credentials are configured.
          </div>
        </Card>

        <Card
          title="Data & demo mode"
          subtitle="Environment details"
          action={<Database className="h-4 w-4 text-slate-400" />}
          bodyClassName="space-y-4 p-5"
        >
          <dl className="space-y-3 text-xs">
            <div className="flex justify-between gap-4 border-b border-slate-100 pb-3">
              <dt className="text-slate-500">Data source</dt>
              <dd className="font-medium text-slate-900">Static mock modules</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-100 pb-3">
              <dt className="text-slate-500">Shopify connection</dt>
              <dd className="font-medium text-slate-900">Not connected</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-100 pb-3">
              <dt className="text-slate-500">Backend services</dt>
              <dd className="font-medium text-slate-900">None</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Persistence</dt>
              <dd className="font-medium text-slate-900">Session state only</dd>
            </div>
          </dl>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              variant="primary"
              onClick={() => setSaveNotice(true)}
              disabled={saveNotice}
            >
              {saveNotice ? "Not saved" : "Save changes"}
            </Button>
            {saveNotice && (
              <span className="text-xs text-amber-700">
                No changes were saved — this prototype has no settings backend.
              </span>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
