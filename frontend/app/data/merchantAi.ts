import type { ChatMessage } from "./types";

export const MAX_CHAT_MESSAGE_LENGTH = 2000;
export const MAX_CHAT_HISTORY_MESSAGES = 12;

export const WELCOME_MESSAGE_ID = "msg-welcome";

export const initialChatMessages: ChatMessage[] = [
  {
    id: WELCOME_MESSAGE_ID,
    role: "assistant",
    content:
      "Hi — I'm your StoreOS merchant assistant. I can look up stock levels, orders, products and revenue for the Northline Goods demo store using read-only database tools. The store records are seeded sample data; answers are generated live from database queries rather than static scripts.",
    timestamp: "",
  },
];

export const suggestedQuestions = [
  "Which SKUs are below their reorder point right now?",
  "Summarize revenue and orders for the last 30 days",
  "What are the top 5 selling SKUs over the last 30 days?",
  "Show the 10 most recent orders and their fulfillment status",
];

export interface ChatSession {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}
