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
  chatHistorySessions,
  getSimulatedReply,
  initialChatMessages,
  suggestedQuestions,
} from "~/data/merchantAi";
import type { ChatMessage } from "~/data/types";

function currentTime(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function MerchantAi() {
  const [messages, setMessages] = useState<ChatMessage[]>(initialChatMessages);
  const [input, setInput] = useState("");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const latestToolResult = [...messages]
    .reverse()
    .find((message) => message.toolResult)?.toolResult;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  function sendMessage(prompt: string) {
    const trimmed = prompt.trim();
    if (!trimmed) return;

    const timestamp = currentTime();
    const userMessage: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
      timestamp,
    };
    const reply = getSimulatedReply(trimmed);
    const assistantMessage: ChatMessage = {
      id: `a-${Date.now() + 1}`,
      role: "assistant",
      content: reply.content,
      timestamp,
      toolResult: reply.toolResult,
    };

    setMessages((current) => [...current, userMessage, assistantMessage]);
    setInput("");
    setActiveSessionId(null);
  }

  function loadSession(sessionId: string) {
    const session = chatHistorySessions.find((item) => item.id === sessionId);
    if (!session) return;
    setMessages(session.messages);
    setActiveSessionId(session.id);
    setInput("");
  }

  function startNewConversation() {
    setMessages(initialChatMessages);
    setActiveSessionId(null);
    setInput("");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assistant"
        title="Merchant AI"
        description="A conversational prototype for exploring store performance and simulated tool previews."
      />

      <Notice title="Frontend prototype only">
        Responses are matched from static sample rules. Tool calls are illustrative
        previews — no AI model is invoked, no backend operation succeeds and no
        external data is read.
      </Notice>

      <div className="grid gap-5 xl:grid-cols-12">
        <Card
          title="Chat history"
          subtitle="Sample sessions"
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
              {chatHistorySessions.map((session) => (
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
              ))}
            </ul>
          </div>
        </Card>

        <Card
          title="Conversation"
          subtitle="Simulated assistant"
          bodyClassName="flex h-[620px] flex-col p-0"
          className="xl:col-span-6"
          action={<Badge variant="indigo" dot>Simulated</Badge>}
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
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    message.role === "user"
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-200/80 bg-slate-50/70 text-slate-700"
                  }`}
                >
                  <p>{message.content}</p>
                  <div
                    className={`mt-2 flex items-center gap-2 text-[10px] ${
                      message.role === "user" ? "text-indigo-200" : "text-slate-400"
                    }`}
                  >
                    <span>{message.timestamp}</span>
                    {message.role === "assistant" && (
                      <>
                        <span>·</span>
                        <span>Simulated response</span>
                      </>
                    )}
                  </div>
                </div>
                {message.role === "user" && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                    <UserRound className="h-4 w-4" />
                  </span>
                )}
              </div>
            ))}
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
                  onClick={() => sendMessage(question)}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700"
                >
                  {question}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              sendMessage(input);
            }}
            className="flex items-center gap-2 border-t border-slate-200 p-4"
          >
            <input
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask about simulated inventory, orders or revenue..."
              aria-label="Message input"
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
            <Button type="submit" variant="primary" disabled={!input.trim()}>
              <Send className="h-4 w-4" />
              <span className="sr-only">Send message</span>
            </Button>
          </form>
        </Card>

        <Card
          title="Tool execution"
          subtitle="Preview of the tool payload"
          bodyClassName="p-5"
          className="xl:col-span-3"
          action={<Wrench className="h-4 w-4 text-slate-400" />}
        >
          {latestToolResult ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-xs font-semibold text-slate-900">
                    {latestToolResult.toolName}
                  </p>
                  <Badge variant="warning" dot>
                    Preview
                  </Badge>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {latestToolResult.description}
                </p>
              </div>

              <div>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Parameters
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(latestToolResult.parameters).map(([key, value]) => (
                    <span
                      key={key}
                      className="rounded-md bg-slate-100 px-2 py-1 font-mono text-[11px] text-slate-600"
                    >
                      {key}: {String(value)}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Simulated output
                </p>
                <pre className="max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                  {JSON.stringify(latestToolResult.simulatedOutput, null, 2)}
                </pre>
              </div>

              <p className="text-[11px] leading-relaxed text-slate-500">
                No tool was executed. This output is hard-coded sample data shown to
                illustrate a future integration surface.
              </p>
            </div>
          ) : (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                <Wrench className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-medium text-slate-800">
                No tool preview yet
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Ask a suggested question to see a simulated tool request and sample
                output structure.
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
