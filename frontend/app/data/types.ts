export type StockStatus = "Healthy" | "Low stock" | "Critical" | "Overstock";

export type FulfillmentStatus =
  | "Fulfilled"
  | "Unfulfilled"
  | "Partially fulfilled"
  | "Cancelled";

export type PaymentStatus = "Paid" | "Pending" | "Refunded";

export type OrderFinancialStatus = "PAID" | "PENDING" | "REFUNDED";

export type DbProductStatus = "ACTIVE" | "DRAFT" | "ARCHIVED";

export type ProductStatus = "Active" | "Draft" | "Archived";

export interface MetricSummary {
  label: string;
  value: string;
  change: string;
  trend: "up" | "down" | "flat";
  positive: boolean;
  footnote: string;
}

export interface RevenuePoint {
  period: string;
  revenue: number;
  orders: number;
  previousRevenue: number;
}

export type RevenueRange = "30d" | "90d" | "12m";

export interface InventoryItem {
  id: string;
  name: string;
  sku: string;
  category: string;
  availableQuantity: number;
  unitsSold30d: number;
  avgDailyDemand: number;
  reorderPoint: number;
  unitCost: number;
  price: number;
  supplierLeadTimeDays: number;
  daysOfCover: number;
  stockStatus: StockStatus;
  replenishmentRecommendation: number;
}

export interface Order {
  id: string;
  customer: string;
  email: string;
  date: string;
  items: number;
  total: number;
  fulfillment: FulfillmentStatus;
  payment: PaymentStatus;
  channel: string;
}

export interface BusinessInsight {
  id: string;
  severity: "opportunity" | "warning" | "info";
  title: string;
  description: string;
  actionLabel: string;
  actionTo: string;
}

export interface ForecastPoint {
  period: string;
  historical?: number;
  expected?: number;
  lower?: number;
  upper?: number;
  band?: number;
}

export interface ForecastScenario {
  sku: string;
  name: string;
  category: string;
  currentStock: number;
  avgDailyDemand: number;
  confidence: "High" | "Medium" | "Low";
  confidenceLabel: string;
  predictedStockoutDate: string;
  daysUntilStockout: number;
  suggestedReplenishment: number;
  leadTimeDays: number;
  trend: number;
  points: ForecastPoint[];
}

export interface ChatToolResult {
  toolName: string;
  description: string;
  parameters: Record<string, string | number | boolean>;
  simulatedOutput: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  toolResult?: ChatToolResult;
}

export interface KnowledgeSource {
  id: string;
  name: string;
  type: string;
  documents: number;
  lastUpdated: string;
  status: "Simulated ready" | "Simulated syncing";
}

export interface ConversationAnalyticPoint {
  day: string;
  conversations: number;
  resolved: number;
  escalated: number;
}

export interface IntegrationApp {
  id: string;
  name: string;
  category: string;
  description: string;
  status: "Not connected" | "Planned";
  capabilities: string[];
}
