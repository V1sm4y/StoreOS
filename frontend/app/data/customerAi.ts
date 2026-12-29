import type { ConversationAnalyticPoint, KnowledgeSource } from "./types";

export const SHOPPER_MAX_MESSAGE_LENGTH = 400;
export const SHOPPER_MAX_HISTORY_MESSAGES = 8;
export const SHOPPER_MAX_REQUEST_MESSAGES = 24;
export const SHOPPER_MAX_TOOL_ROUNDS = 3;
export const SHOPPER_MAX_TOOL_CALLS_PER_ROUND = 4;
export const SHOPPER_MAX_TOTAL_RETRY_WAIT_MS = 30_000;
export const SHOPPER_RATE_LIMIT_WINDOW_MS = 60_000;
export const SHOPPER_RATE_LIMIT_MAX_REQUESTS = 15;
export const SHOPPER_GLOBAL_RATE_LIMIT_MAX_REQUESTS = 60;

export interface ShopperToolResult {
  toolName: string;
  description: string;
  parameters: Record<string, unknown>;
  output: unknown;
  isError?: boolean;
}

export interface ShopperChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  toolResults?: ShopperToolResult[];
}

export const SHOPPER_WELCOME_MESSAGE_ID = "shopper-msg-welcome";

export const initialShopperMessages: ShopperChatMessage[] = [
  {
    id: SHOPPER_WELCOME_MESSAGE_ID,
    role: "assistant",
    content:
      "Hi! I'm the shopper assistant for the Northline Goods demo store. I can help you browse active products, check price and in-stock availability, and answer shipping or return questions from our sample policy. For questions about an existing order, I can direct you to store support.",
    timestamp: "",
  },
];

export const shopperSuggestedQuestions = [
  "What outdoor gear do you have in stock?",
  "What are your shipping options and timeframes?",
  "What is your return policy?",
  "Where is my order?",
];

export const knowledgeSources: KnowledgeSource[] = [
  {
    id: "ks-1",
    name: "Shipping & delivery FAQ",
    type: "Help centre collection",
    documents: 18,
    lastUpdated: "Dec 24, 2026",
    status: "Simulated ready",
  },
  {
    id: "ks-2",
    name: "Returns & exchanges policy",
    type: "Policy document",
    documents: 3,
    lastUpdated: "Dec 18, 2026",
    status: "Simulated ready",
  },
  {
    id: "ks-3",
    name: "Sizing & care guides",
    type: "Help centre collection",
    documents: 11,
    lastUpdated: "Dec 12, 2026",
    status: "Simulated syncing",
  },
  {
    id: "ks-4",
    name: "Product care library",
    type: "Curated articles",
    documents: 24,
    lastUpdated: "Dec 20, 2026",
    status: "Simulated ready",
  },
];

export const conversationAnalytics: ConversationAnalyticPoint[] = [
  { day: "Dec 15", conversations: 92, resolved: 67, escalated: 25 },
  { day: "Dec 16", conversations: 104, resolved: 75, escalated: 29 },
  { day: "Dec 17", conversations: 98, resolved: 72, escalated: 26 },
  { day: "Dec 18", conversations: 118, resolved: 86, escalated: 32 },
  { day: "Dec 19", conversations: 131, resolved: 97, escalated: 34 },
  { day: "Dec 20", conversations: 126, resolved: 94, escalated: 32 },
  { day: "Dec 21", conversations: 112, resolved: 82, escalated: 30 },
  { day: "Dec 22", conversations: 145, resolved: 109, escalated: 36 },
  { day: "Dec 23", conversations: 158, resolved: 119, escalated: 39 },
  { day: "Dec 24", conversations: 139, resolved: 104, escalated: 35 },
  { day: "Dec 25", conversations: 88, resolved: 66, escalated: 22 },
  { day: "Dec 26", conversations: 152, resolved: 115, escalated: 37 },
  { day: "Dec 27", conversations: 164, resolved: 123, escalated: 41 },
  { day: "Dec 28", conversations: 141, resolved: 106, escalated: 35 },
];

export const customerAiMetrics = {
  totalConversations: 1768,
  resolutionRate: 74.2,
  escalationRate: 25.8,
  avgResponseSeconds: 1.4,
  csat: 4.6,
};
