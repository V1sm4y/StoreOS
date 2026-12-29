import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Bot,
  CheckCircle2,
  Clock3,
  Headset,
  MessageSquare,
  Package,
  PlugZap,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Star,
  UserRound,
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
  initialShopperMessages,
  knowledgeSources,
  SHOPPER_MAX_HISTORY_MESSAGES,
  SHOPPER_MAX_MESSAGE_LENGTH,
  SHOPPER_WELCOME_MESSAGE_ID,
  shopperSuggestedQuestions,
  type ShopperChatMessage,
  type ShopperToolResult,
} from "~/data/customerAi";

let localIdCounter = 0;

function nextLocalId(prefix: string): string {
  localIdCounter += 1;
  return `shopper-${prefix}-${Date.now()}-${localIdCounter}`;
}

function currentTime(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function CustomerAi() {
  const [messages, setMessages] = useState<ShopperChatMessage[]>(
    () => initialShopperMessages,
  );
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sendingRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const [assistantEnabled, setAssistantEnabled] = useState(true);
  const [autoEscalate, setAutoEscalate] = useState(true);
  const [afterHoursEscalation, setAfterHoursEscalation] = useState(false);
  const [confidenceThreshold, setConfidenceThreshold] = useState("70");
  const [routingQueue, setRoutingQueue] = useState("general-support");
  const [connectionMessage, setConnectionMessage] = useState(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, isSending, error]);

  async function sendMessage(prompt: string) {
    const trimmed = prompt.trim();
    if (!trimmed || sendingRef.current) return;
    if (trimmed.length > SHOPPER_MAX_MESSAGE_LENGTH) {
      setError(
        `Messages must be ${SHOPPER_MAX_MESSAGE_LENGTH} characters or fewer.`,
      );
      return;
    }

    sendingRef.current = true;
    const userMessage: ShopperChatMessage = {
      id: nextLocalId("u"),
      role: "user",
      content: trimmed,
      timestamp: currentTime(),
    };
    const nextMessages = [...messages, userMessage];

    setMessages(nextMessages);
    setInput("");
    setError(null);
    setIsSending(true);

    try {
      const historyPayload = nextMessages
        .filter((message) => message.id !== SHOPPER_WELCOME_MESSAGE_ID)
        .slice(-SHOPPER_MAX_HISTORY_MESSAGES)
        .map(({ role, content }) => ({ role, content }));

      const response = await fetch("/api/customer-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: historyPayload }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const serverMessage =
          payload && typeof payload === "object" && "error" in payload
            ? (payload as { error?: unknown }).error
            : undefined;
        throw new Error(
          typeof serverMessage === "string" && serverMessage
            ? serverMessage
            : "Shopper assistant request failed. Please try again.",
        );
      }

      const data =
        payload && typeof payload === "object" && "data" in payload
          ? (payload as { data?: unknown }).data
          : undefined;
      const content =
        data && typeof data === "object" && "content" in data
          ? (data as { content?: unknown }).content
          : undefined;
      const rawToolResults =
        data && typeof data === "object" && "toolResults" in data
          ? (data as { toolResults?: unknown }).toolResults
          : undefined;

      const assistantMessage: ShopperChatMessage = {
        id: nextLocalId("a"),
        role: "assistant",
        content:
          typeof content === "string" && content.trim()
            ? content
            : "I couldn't generate a response right now. Please try again in a moment.",
        timestamp: currentTime(),
        ...(Array.isArray(rawToolResults) && rawToolResults.length > 0
          ? { toolResults: rawToolResults as ShopperToolResult[] }
          : {}),
      };
      setMessages((current) => [...current, assistantMessage]);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Shopper assistant request failed. Please try again.",
      );
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  }

  function startNewConversation() {
    setMessages(initialShopperMessages);
    setInput("");
    setError(null);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Customer experience"
        title="Customer AI"
        description="Live shopper assistant for the Northline Goods demo store, grounded in active product records and one sample store policy file."
        actions={
          <Badge variant="success" dot>
            Live shopper assistant
          </Badge>
        }
      />

      <Notice variant="simulated" title="Live assistant · sample store data and sample policy">
        Replies come from Groq using separate, read-only shopper tools scoped to the
        Northline Goods demo store. Product answers use active products only and
        expose only title, description, variant, price and in-stock yes/no. Shipping
        and return answers come only from the sample store policy file. No order
        lookup or customer data is available — order questions are directed to the
        support contact in the policy.
      </Notice>

      <div className="grid gap-5 xl:grid-cols-12">
        <Card
          title="Shopper conversation"
          subtitle="Active products and store policy only"
          bodyClassName="flex h-[620px] flex-col p-0"
          className="xl:col-span-8"
          action={
            <div className="flex items-center gap-2">
              <Badge variant="indigo" dot>
                Read-only shopper tools
              </Badge>
              <Button
                size="sm"
                variant="ghost"
                onClick={startNewConversation}
                disabled={isSending}
              >
                <Plus className="h-3.5 w-3.5" /> New
              </Button>
            </div>
          }
        >
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex gap-3 ${message.role === "user" ? "justify-end" : ""}`}
              >
                {message.role === "assistant" && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-100">
                    <Bot className="h-4 w-4" />
                  </span>
                )}
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    message.role === "user"
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-200/80 bg-slate-50/70 text-slate-700"
                  }`}
                >
                  <p>{message.content}</p>
                  {message.role === "assistant" &&
                    message.toolResults &&
                    message.toolResults.length > 0 && (
                      <div className="mt-2.5 space-y-1.5">
                        <div className="flex flex-wrap gap-1">
                          {message.toolResults.map((result, index) => (
                            <span
                              key={`${result.toolName}-${index}`}
                              className={`rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] ${
                                result.isError ? "text-rose-700" : "text-slate-600"
                              }`}
                            >
                              {result.toolName}
                            </span>
                          ))}
                        </div>
                        <details className="text-[11px] text-slate-500">
                          <summary className="cursor-pointer select-none hover:text-slate-700">
                            View tool results
                          </summary>
                          <div className="mt-2 space-y-2">
                            {message.toolResults.map((result, index) => (
                              <pre
                                key={`detail-${result.toolName}-${index}`}
                                className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[10px] leading-relaxed whitespace-pre-wrap text-slate-700"
                              >
                                {JSON.stringify(
                                  {
                                    toolName: result.toolName,
                                    parameters: result.parameters,
                                    output: result.output,
                                  },
                                  null,
                                  2,
                                )}
                              </pre>
                            ))}
                          </div>
                        </details>
                      </div>
                    )}
                  {message.role === "assistant" && (
                    <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-400">
                      {message.timestamp && (
                        <>
                          <span>{message.timestamp}</span>
                          <span>·</span>
                        </>
                      )}
                      <span>
                        {message.id === SHOPPER_WELCOME_MESSAGE_ID
                          ? "Shopper assistant"
                          : "Generated from shopper tool results"}
                      </span>
                    </div>
                  )}
                </div>
                {message.role === "user" && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                    <UserRound className="h-4 w-4" />
                  </span>
                )}
              </div>
            ))}
            {isSending && (
              <div className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-100">
                  <Bot className="h-4 w-4" />
                </span>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-sm text-slate-500">
                  Checking products and store policy…
                </div>
              </div>
            )}
            {error && (
              <Notice variant="warning" title="Shopper assistant request failed">
                {error}
              </Notice>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="border-t border-slate-100 px-5 py-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Suggested questions
            </p>
            <div className="flex flex-wrap gap-1.5">
              {shopperSuggestedQuestions.map((question) => (
                <button
                  key={question}
                  type="button"
                  disabled={isSending}
                  onClick={() => void sendMessage(question)}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {question}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void sendMessage(input);
            }}
            className="border-t border-slate-200 p-4"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                maxLength={SHOPPER_MAX_MESSAGE_LENGTH}
                placeholder="Ask about products, shipping or returns..."
                aria-label="Shopper message input"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
              <Button
                type="submit"
                variant="primary"
                disabled={!input.trim() || isSending}
              >
                <Send className="h-4 w-4" />
                <span className="sr-only">Send shopper message</span>
              </Button>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              Up to {SHOPPER_MAX_MESSAGE_LENGTH} characters per message · last{" "}
              {SHOPPER_MAX_HISTORY_MESSAGES} messages of history sent.
            </p>
          </form>
        </Card>

        <Card
          title="Shopper guardrails"
          subtitle="Enforced on the server, separate from Merchant AI"
          bodyClassName="space-y-4 p-5"
          className="xl:col-span-4"
          action={<ShieldCheck className="h-4 w-4 text-slate-400" />}
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <p className="text-sm font-medium text-slate-900">
                Fixed demo store
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Store scope is resolved on the server. Store IDs supplied in
                requests or tool arguments are ignored or rejected.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Package className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <div>
              <p className="text-sm font-medium text-slate-900">
                Active products, allow-listed fields
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Draft and archived products are never returned. Only title,
                description, variant, price and in-stock yes/no are exposed —
                never cost, quantities, supplier or sales data.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <div>
              <p className="text-sm font-medium text-slate-900">
                One sample policy file
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Shipping and return answers come only from the clearly labelled
                sample store policy file. Discounts, stock, delivery dates and
                policies are never invented.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Headset className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <div>
              <p className="text-sm font-medium text-slate-900">
                Orders go to store support
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                No order lookup or customer data access. Order questions are
                directed to the support contact listed in the policy file.
              </p>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-600">
            <p className="font-medium text-slate-800">Abuse &amp; cost limits</p>
            <p className="mt-1">
              Short messages (max {SHOPPER_MAX_MESSAGE_LENGTH} characters),
              capped history ({SHOPPER_MAX_HISTORY_MESSAGES} turns), per-IP rate
              limit (15 requests/minute) plus a global backstop cap (60
              requests/minute), and a shared 30-second total retry wait budget on
              Groq rate limits. Forwarded IP headers are trusted only from
              configured trusted proxies.
            </p>
          </div>
        </Card>
      </div>

      <div className="space-y-4 border-t border-slate-200 pt-6">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Preview configuration &amp; analytics
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Simulated prototype panels below — separate from the live shopper
            chat above.
          </p>
        </div>

        <Notice>
          The settings, knowledge source statuses, connection card and analytics
          below are illustrative local UI state only. They are not saved and do
          not change how the live shopper assistant above behaves.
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
            subtitle="Shopify integration preview"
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
                  Not connected. The live shopper assistant reads the seeded
                  Northline Goods demo database directly.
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
                Shopify integration is not implemented in this prototype — no
                connection attempt was made.
              </p>
            )}
          </Card>

          <Card
            title="Human escalation"
            subtitle="Preview rules for handing off conversations"
            bodyClassName="space-y-4 p-5"
          >
            <Toggle
              checked={autoEscalate}
              onChange={setAutoEscalate}
              label="Escalate on low confidence"
              description="Preview rule — not wired to live chat."
            />
            <Toggle
              checked={afterHoursEscalation}
              onChange={setAfterHoursEscalation}
              label="After-hours escalation"
              description="Preview rule — not wired to live chat."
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
            subtitle="Illustrative preview sources"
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
              Illustrative preview only. Live policy answers come from the single
              sample store policy file, not these preview sources.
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
    </div>
  );
}
