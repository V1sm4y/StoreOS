import { useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Clock3,
  Headset,
  MessageSquare,
  Package,
  PlugZap,
  RefreshCw,
  Star,
} from "lucide-react";
import { Badge } from "~/components/ui/Badge";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { ClientOnly } from "~/components/ui/ClientOnly";
import { Notice } from "~/components/ui/Notice";
import { PageHeader } from "~/components/ui/PageHeader";
import { Select } from "~/components/ui/Select";
import { Toggle } from "~/components/ui/Toggle";
import { ConversationChart } from "~/components/charts/ConversationChart";
import {
  conversationAnalytics,
  customerAiMetrics,
  knowledgeSources,
} from "~/data/customerAi";

export default function CustomerAi() {
  const [assistantEnabled, setAssistantEnabled] = useState(true);
  const [autoEscalate, setAutoEscalate] = useState(true);
  const [afterHoursEscalation, setAfterHoursEscalation] = useState(false);
  const [confidenceThreshold, setConfidenceThreshold] = useState("70");
  const [routingQueue, setRoutingQueue] = useState("general-support");
  const [connectionMessage, setConnectionMessage] = useState(false);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Customer experience"
        title="Customer AI"
        description="Configure the simulated customer assistant, knowledge sources and escalation rules."
        actions={
          <Badge variant={assistantEnabled ? "success" : "neutral"} dot>
            Assistant {assistantEnabled ? "enabled (preview)" : "disabled (preview)"}
          </Badge>
        }
      />

      <Notice>
        Configuration controls here are local UI state only. Changes are not saved,
        no assistant is deployed and no product catalogue or Shopify store is
        connected.
      </Notice>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card
          title="Assistant status"
          subtitle="Enable or disable the simulated assistant"
          bodyClassName="space-y-5 p-5"
        >
          <Toggle
            checked={assistantEnabled}
            onChange={setAssistantEnabled}
            label="Customer assistant"
            description="Local preview toggle — not persisted."
          />
          <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
            <div>
              <p className="text-[11px] text-slate-500">Simulated resolution</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
                {customerAiMetrics.resolutionRate}%
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Avg. response</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
                {customerAiMetrics.avgResponseSeconds}s
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-400">
            Sample metrics based on 14 days of illustrative conversations.
          </p>
        </Card>

        <Card
          title="Product catalogue connection"
          subtitle="Source of product facts for the assistant"
          bodyClassName="p-5"
        >
          <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-slate-400 ring-1 ring-slate-200">
              <Package className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900">
                Shopify catalogue
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Not connected. No credentials are stored and no product data is
                synced in this prototype.
              </p>
              <div className="mt-2.5">
                <Badge variant="neutral" dot>
                  Not connected
                </Badge>
              </div>
            </div>
          </div>
          <Button
            className="mt-4 w-full"
            onClick={() => setConnectionMessage(true)}
            disabled={connectionMessage}
          >
            <PlugZap className="h-4 w-4" />
            {connectionMessage ? "Connection unavailable" : "Connect catalogue"}
          </Button>
          {connectionMessage && (
            <p className="mt-2.5 text-xs leading-relaxed text-amber-700">
              Shopify integration is not implemented in this frontend prototype —
              no connection attempt was made.
            </p>
          )}
        </Card>

        <Card
          title="Human escalation"
          subtitle="Rules for handing off conversations"
          bodyClassName="space-y-4 p-5"
        >
          <Toggle
            checked={autoEscalate}
            onChange={setAutoEscalate}
            label="Escalate on low confidence"
            description="Preview rule when the assistant is uncertain."
          />
          <Toggle
            checked={afterHoursEscalation}
            onChange={setAfterHoursEscalation}
            label="After-hours escalation"
            description="Route urgent chats outside business hours."
          />
          <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
            <Select
              label="Min. confidence"
              value={confidenceThreshold}
              onChange={setConfidenceThreshold}
              options={[
                { value: "60", label: "60%" },
                { value: "70", label: "70%" },
                { value: "80", label: "80%" },
              ]}
            />
            <Select
              label="Queue"
              value={routingQueue}
              onChange={setRoutingQueue}
              options={[
                { value: "general-support", label: "General support" },
                { value: "orders-team", label: "Orders team" },
                { value: "returns-team", label: "Returns team" },
              ]}
            />
          </div>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-5">
        <Card
          title="Conversation analytics"
          subtitle="Simulated conversations by outcome (last 14 days)"
          action={<MessageSquare className="h-4 w-4 text-slate-400" />}
          className="xl:col-span-3"
        >
          <div className="mb-4 flex items-center gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600" />
              Resolved by assistant
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-slate-300" />
              Escalated to human
            </span>
          </div>
          <ClientOnly
            fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-50" />}
          >
            <ConversationChart data={conversationAnalytics} />
          </ClientOnly>
        </Card>

        <Card
          title="Knowledge sources"
          subtitle="Sample indexed content"
          bodyClassName="p-0"
          className="xl:col-span-2"
          action={<BookOpen className="h-4 w-4 text-slate-400" />}
        >
          <ul className="divide-y divide-slate-100">
            {knowledgeSources.map((source) => (
              <li key={source.id} className="flex items-start gap-3 px-5 py-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                  {source.status === "Simulated ready" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <RefreshCw className="h-4 w-4 text-indigo-500" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">
                    {source.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {source.type} · {source.documents} docs · {source.lastUpdated}
                  </p>
                </div>
                <Badge
                  variant={
                    source.status === "Simulated ready" ? "success" : "info"
                  }
                >
                  {source.status === "Simulated ready" ? "Ready" : "Syncing"}
                </Badge>
              </li>
            ))}
          </ul>
          <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-xs text-slate-500">
            Source statuses are illustrative. No documents are indexed or retrieved.
          </div>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card bodyClassName="flex items-center gap-3 p-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
            <Headset className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs text-slate-500">Simulated conversations</p>
            <p className="text-lg font-semibold tabular-nums text-slate-900">
              {customerAiMetrics.totalConversations.toLocaleString("en-US")}
            </p>
          </div>
        </Card>
        <Card bodyClassName="flex items-center gap-3 p-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
            <Clock3 className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs text-slate-500">Escalation rate</p>
            <p className="text-lg font-semibold tabular-nums text-slate-900">
              {customerAiMetrics.escalationRate}%
            </p>
          </div>
        </Card>
        <Card bodyClassName="flex items-center gap-3 p-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <Star className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs text-slate-500">Sample CSAT</p>
            <p className="text-lg font-semibold tabular-nums text-slate-900">
              {customerAiMetrics.csat} / 5
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
