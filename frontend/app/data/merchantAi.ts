import type { ChatMessage, ChatToolResult } from "./types";

export const initialChatMessages: ChatMessage[] = [
  {
    id: "msg-1",
    role: "assistant",
    content:
      "Hello — I'm the Merchant AI prototype for StoreOS. I can walk through simulated inventory, sales and replenishment scenarios. Nothing here connects to a live store or executes tools; all figures are illustrative sample data.",
    timestamp: "09:41",
  },
];

export const suggestedQuestions = [
  "Which products are at risk of stocking out?",
  "Summarize revenue trends for the last 30 days",
  "Draft a replenishment plan for critical SKUs",
  "Identify slow-moving or overstocked items",
];

interface SimulatedReply {
  content: string;
  toolResult?: ChatToolResult;
}

const stockoutReply: SimulatedReply = {
  content:
    "In the simulated catalogue, four SKUs fall below their reorder point. Insulated Travel Mug and Packable Rain Shell have the shortest cover at 2.1 and 4.6 days. These figures come from static sample data, not a live demand model.",
  toolResult: {
    toolName: "inventory.get_stockout_risks",
    description: "Simulated tool preview — no backend connected",
    parameters: { threshold_days: 21, scope: "all_skus" },
    simulatedOutput: {
      at_risk_skus: 4,
      items: [
        { sku: "OUT-ITM-236", days_of_cover: 2.1, suggested_units: 918 },
        { sku: "OUT-PRS-401", days_of_cover: 4.6, suggested_units: 527 },
        { sku: "HOM-SEC-312", days_of_cover: 7.0, suggested_units: 740 },
        { sku: "APP-MWS-041", days_of_cover: 10.2, suggested_units: 1008 },
      ],
    },
  },
};

const revenueReply: SimulatedReply = {
  content:
    "Simulated revenue rose from $8,120 on Dec 1 to $17,860 on Dec 27, with order volume moving from 37 to 81 in the same window. The prior-period comparison shows consistent growth, though this is illustrative data only.",
  toolResult: {
    toolName: "analytics.get_revenue_summary",
    description: "Simulated tool preview — no backend connected",
    parameters: { range: "30d", compare_previous: true },
    simulatedOutput: {
      revenue: 284920,
      orders: 1284,
      change_pct: 15.7,
      currency: "USD",
    },
  },
};

const replenishmentReply: SimulatedReply = {
  content:
    "A simulated replenishment plan targeting 45 days of cover prioritizes four critical SKUs. Total suggested units are shown below for review only — no purchase orders are created and no supplier data is queried.",
  toolResult: {
    toolName: "inventory.draft_replenishment_plan",
    description: "Simulated tool preview — no backend connected",
    parameters: { target_cover_days: 45, include_critical_only: true },
    simulatedOutput: {
      draft_line_items: 4,
      total_units: 3193,
      status: "preview_only",
    },
  },
};

const overstockReply: SimulatedReply = {
  content:
    "Three sample SKUs are above 75 days of cover: Brass Keyring, Wide-Brim Wool Hat and Scented Soy Candle — Cedar. Consider bundling or markdowns; these are simulated recommendations based on static inventory figures.",
  toolResult: {
    toolName: "inventory.get_overstock",
    description: "Simulated tool preview — no backend connected",
    parameters: { min_days_of_cover: 75 },
    simulatedOutput: {
      sku_count: 3,
      items: ["ACC-BKR-019", "ACC-WBH-092", "HOM-SSC-088"],
      status: "preview_only",
    },
  },
};

const defaultReply: SimulatedReply = {
  content:
    "This prototype runs entirely on simulated data and does not call any model or backend tool. Try asking about stockout risks, 30-day revenue, replenishment or overstock to see an example simulated tool preview.",
};

export interface ChatSession {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export const chatHistorySessions: ChatSession[] = [
  {
    id: "session-stockout",
    title: "Stockout risk review",
    updatedAt: "Today, 09:41",
    messages: [
      {
        id: "s1-u1",
        role: "user",
        content: "Which products are at risk of stocking out?",
        timestamp: "09:41",
      },
      { id: "s1-a1", role: "assistant", ...stockoutReply, timestamp: "09:41" },
    ],
  },
  {
    id: "session-revenue",
    title: "30-day revenue trends",
    updatedAt: "Yesterday, 16:12",
    messages: [
      {
        id: "s2-u1",
        role: "user",
        content: "Summarize revenue trends for the last 30 days",
        timestamp: "16:12",
      },
      { id: "s2-a1", role: "assistant", ...revenueReply, timestamp: "16:12" },
    ],
  },
  {
    id: "session-replenishment",
    title: "Replenishment draft",
    updatedAt: "Dec 26, 11:05",
    messages: [
      {
        id: "s3-u1",
        role: "user",
        content: "Draft a replenishment plan for critical SKUs",
        timestamp: "11:05",
      },
      {
        id: "s3-a1",
        role: "assistant",
        ...replenishmentReply,
        timestamp: "11:05",
      },
    ],
  },
];

export function getSimulatedReply(prompt: string): SimulatedReply {
  const text = prompt.toLowerCase();
  if (text.includes("stockout") || text.includes("risk") || text.includes("low")) {
    return stockoutReply;
  }
  if (text.includes("revenue") || text.includes("sales") || text.includes("trend")) {
    return revenueReply;
  }
  if (text.includes("replenish") || text.includes("restock") || text.includes("order")) {
    return replenishmentReply;
  }
  if (text.includes("overstock") || text.includes("slow") || text.includes("excess")) {
    return overstockReply;
  }
  return defaultReply;
}
