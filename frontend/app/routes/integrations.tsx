import { useState } from "react";
import { Check, Lock, Plug } from "lucide-react";
import { Badge } from "~/components/ui/Badge";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Notice } from "~/components/ui/Notice";
import { PageHeader } from "~/components/ui/PageHeader";
import { integrationApps } from "~/data/integrations";

export default function Integrations() {
  const [attemptedId, setAttemptedId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Connections"
        title="Integrations"
        description="A roadmap of planned connections for commerce, messaging and accounting systems."
        actions={
          <Badge variant="neutral" dot>
            0 connected
          </Badge>
        }
      />

      <Notice variant="warning" title="No integrations are active">
        This prototype does not connect to Shopify or any third-party service.
        No OAuth flows, webhooks, credentials or API keys are present.
      </Notice>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {integrationApps.map((app) => (
          <Card key={app.id} bodyClassName="flex h-full flex-col p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                  <Plug className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    {app.name}
                  </h2>
                  <p className="text-xs text-slate-400">{app.category}</p>
                </div>
              </div>
              <Badge variant="neutral" dot>
                {app.status}
              </Badge>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-slate-600">
              {app.description}
            </p>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {app.capabilities.map((capability) => (
                <span
                  key={capability}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-1 text-[11px] text-slate-600 ring-1 ring-inset ring-slate-100"
                >
                  <Check className="h-3 w-3 text-slate-400" />
                  {capability}
                </span>
              ))}
            </div>

            <div className="mt-auto pt-5">
              <Button
                className="w-full"
                disabled={attemptedId === app.id}
                onClick={() => setAttemptedId(app.id)}
              >
                <Lock className="h-3.5 w-3.5" />
                {attemptedId === app.id
                  ? "Unavailable in prototype"
                  : "Connect (unavailable)"}
              </Button>
              {attemptedId === app.id && (
                <p className="mt-2 text-[11px] text-amber-700">
                  No connection attempt was made — backend integration is not
                  implemented.
                </p>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
