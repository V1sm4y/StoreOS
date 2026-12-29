import { useEffect, useRef, useState } from "react";
import {
  Bot,
  History,
  Plus,
  Send,
  Sparkles,
  UserRound,
  Wrench,
} from "lucide-react";
import { Badge } from "~/components/ui/Badge";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Notice } from "~/components/ui/Notice";
import { PageHeader } from "~/components/ui/PageHeader";
import {
  initialChatMessages,
  MAX_CHAT_MESSAGE_LENGTH,
  suggestedQuestions,
  WELCOME_MESSAGE_ID,
  type ChatSession,
} from "~/data/merchantAi";
import type { ChatMessage, ChatToolResult } from "~/data/types";

let localIdCounter = 0;

function nextLocalId(prefix: string): string {
  localIdCounter += 1;
  return `${prefix}-${Date.now()}-${localIdCounter}`;
}

function currentTime(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatParameterValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return String(value);
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function MerchantAi() {
  const [messages, setMessages] = useState<ChatMessage[]>(() => initialChatMessages);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [input, setInput] = useState("");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const sendingRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const latestToolResults =
    [...messages]
      .reverse()
      .find((message) => message.toolResults && message.toolResults.length > 0)
      ?.toolResults ?? [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, isSending, error]);

  function switchSession(sessionId: string | null) {
    activeSessionIdRef.current = sessionId;
    setActiveSessionId(sessionId);
  }

  async function sendMessage(prompt: string) {
    const trimmed = prompt.trim();
    if (!trimmed || sendingRef.current) return;
    if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
      setError(`Messages must be ${MAX_CHAT_MESSAGE_LENGTH} characters or fewer.`);
      return;
    }

    sendingRef.current = true;
    const timestamp = currentTime();
    const userMessage: ChatMessage = {
      id: nextLocalId("u"),
      role: "user",
      content: trimmed,
      timestamp,
    };
    const nextMessages = [...messages, userMessage];

    let sessionId = activeSessionIdRef.current;
    if (!sessionId) {
      sessionId = nextLocalId("session");
      switchSession(sessionId);
    }
    const targetSessionId = sessionId;
    const sessionTitle =
      trimmed.length > 42 ? `${trimmed.slice(0, 42)}…` : trimmed;

    setMessages(nextMessages);
    setSessions((current) => {
      const existing = current.find((session) => session.id === targetSessionId);
      const updated: ChatSession = {
        id: targetSessionId,
        title: existing?.title ?? sessionTitle,
        updatedAt: timestamp,
        messages: nextMessages,
      };
      return existing
        ? [updated, ...current.filter((session) => session.id !== targetSessionId)]
        : [updated, ...current];
    });
    setInput("");
    setError(null);
    setIsSending(true);

    try {
      const historyPayload = nextMessages
        .filter((message) => message.id !== WELCOME_MESSAGE_ID)
        .map(({ role, content }) => ({ role, content }));

      const response = await fetch("/api/merchant-ai", {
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
            : "Merchant AI request failed. Please try again.",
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

      const assistantMessage: ChatMessage = {
        id: nextLocalId("a"),
        role: "assistant",
        content:
          typeof content === "string" && content.trim()
            ? content
            : "I couldn't generate a response for that question. Please try again.",
        timestamp: currentTime(),
        ...(Array.isArray(rawToolResults) && rawToolResults.length > 0
          ? { toolResults: rawToolResults as ChatToolResult[] }
          : {}),
      };

      setSessions((current) =>
        current.map((session) =>
          session.id === targetSessionId
            ? {
                ...session,
                updatedAt: assistantMessage.timestamp,
                messages: [...session.messages, assistantMessage],
              }
            : session,
        ),
      );
      if (activeSessionIdRef.current === targetSessionId) {
        setMessages((current) => [...current, assistantMessage]);
      }
    } catch (caught) {
      if (activeSessionIdRef.current === targetSessionId) {
        setError(
          caught instanceof Error
            ? caught.message
            : "Merchant AI request failed. Please try again.",
        );
      }
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  }

  function loadSession(sessionId: string) {
    const session = sessions.find((item) => item.id === sessionId);
    if (!session) return;
    setMessages(session.messages);
    switchSession(session.id);
    setInput("");
    setError(null);
  }

  function startNewConversation() {
    setMessages(initialChatMessages);
    switchSession(null);
    setInput("");
    setError(null);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assistant"
        title="Merchant AI"
        description="Explore stock, orders, products and revenue in the Northline Goods demo store with read-only database tools."
      />

      <Notice variant="simulated" title="Live assistant · simulated store data">
        Answers are generated by Groq using read-only tool queries against the seeded
        Northline Goods sample store. Store records remain simulated sample data; no
        records are modified and customer emails are never sent to the model.
      </Notice>

      <div className="grid gap-5 xl:grid-cols-12">
        <Card
          title="Chat history"
          subtitle="Recent conversations"
          bodyClassName="p-0"
          className="xl:col-span-3"
          action={
            <Button size="sm" variant="ghost" onClick={startNewConversation}>
              <Plus className="h-3.5 w-3.5" /> New
            </Button>
          }
        >
          <div className="p-3">
            <button
              type="button"
              onClick={startNewConversation}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                activeSessionId === null
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              New conversation
            </button>
            <p className="mt-4 mb-2 flex items-center gap-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <History className="h-3 w-3" /> Recent sessions
            </p>
            <ul className="space-y-1">
              {sessions.length === 0 ? (
                <li className="px-3 py-2 text-xs text-slate-400">
                  Conversations you start appear here.
                </li>
              ) : (
                sessions.map((session) => (
                  <li key={session.id}>
                    <button
                      type="button"
                      onClick={() => loadSession(session.id)}
                      className={`w-full rounded-lg px-3 py-2.5 text-left transition-colors ${
                        activeSessionId === session.id
                          ? "bg-indigo-50 text-indigo-800"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <p className="truncate text-xs font-medium">{session.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {session.updatedAt}
                      </p>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>
        </Card>

        <Card
          title="Conversation"
          subtitle="Read-only store tools"
          bodyClassName="flex h-[620px] flex-col p-0"
          className="xl:col-span-6"
          action={
            <Badge variant="indigo" dot>
              Database tools
            </Badge>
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
                      <div className="mt-2 flex flex-wrap gap-1">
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
                    )}
                  {(message.timestamp || message.role === "assistant") && (
                    <div
                      className={`mt-2 flex items-center gap-2 text-[10px] ${
                        message.role === "user" ? "text-indigo-200" : "text-slate-400"
                      }`}
                    >
                      {message.timestamp && <span>{message.timestamp}</span>}
                      {message.role === "assistant" && (
                        <>
                          {message.timestamp && <span>·</span>}
                          <span>
                            {message.id === WELCOME_MESSAGE_ID
                              ? "Merchant assistant"
                              : "Generated from tool results"}
                          </span>
                        </>
                      )}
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
                  Checking store data…
                </div>
              </div>
            )}
            {error && (
              <Notice variant="warning" title="Assistant request failed">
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
              {suggestedQuestions.map((question) => (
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
            className="flex items-center gap-2 border-t border-slate-200 p-4"
          >
            <input
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              maxLength={MAX_CHAT_MESSAGE_LENGTH}
              placeholder="Ask about stock, orders, products or revenue..."
              aria-label="Message input"
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
            <Button
              type="submit"
              variant="primary"
              disabled={!input.trim() || isSending}
            >
              <Send className="h-4 w-4" />
              <span className="sr-only">Send message</span>
            </Button>
          </form>
        </Card>

        <Card
          title="Tool execution"
          subtitle="Latest tool calls and results"
          bodyClassName="p-5"
          className="xl:col-span-3"
          action={<Wrench className="h-4 w-4 text-slate-400" />}
        >
          {latestToolResults.length > 0 ? (
            <div className="max-h-[560px] space-y-6 overflow-y-auto pr-1">
              {latestToolResults.map((toolResult, index) => (
                <div key={`${toolResult.toolName}-${index}`} className="space-y-4">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-xs font-semibold break-all text-slate-900">
                        {toolResult.toolName}
                      </p>
                      <Badge
                        variant={toolResult.isError ? "danger" : "success"}
                        dot
                      >
                        {toolResult.isError ? "Error" : "Executed"}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      {toolResult.description}
                    </p>
                  </div>

                  <div>
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Parameters
                    </p>
                    {Object.keys(toolResult.parameters).length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(toolResult.parameters).map(
                          ([key, value]) => (
                            <span
                              key={key}
                              className="rounded-md bg-slate-100 px-2 py-1 font-mono text-[11px] break-all text-slate-600"
                            >
                              {key}: {formatParameterValue(value)}
                            </span>
                          ),
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400">No parameters</p>
                    )}
                  </div>

                  <div>
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Tool output
                    </p>
                    <pre className="max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                      {JSON.stringify(toolResult.output, null, 2)}
                    </pre>
                  </div>
                </div>
              ))}
              <p className="text-[11px] leading-relaxed text-slate-500">
                Read-only queries against the demo store database. Customer emails are
                excluded and no store records are changed.
              </p>
            </div>
          ) : (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                <Wrench className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-medium text-slate-800">
                No tool calls yet
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Ask a question about stock, orders, products or revenue to see the
                read-only tools and database output used for the answer.
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
