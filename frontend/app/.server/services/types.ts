import type { StoreContext } from "../db/tenant";
import type {
  BusinessInsight,
  FulfillmentStatus,
  MetricSummary,
  PaymentStatus,
  ProductStatus,
  RevenuePoint,
  RevenueRange,
  StockStatus,
} from "~/data/types";

export interface HealthSlice {
  name: StockStatus;
  value: number;
  color: string;
}

export interface InventoryRow {
  id: string;
  name: string;
  sku: string;
  category: string;
  availableQuantity: number;
  unitsSold30d: number;
  avgDailyDemand: number;
  reorderPoint: number;
  daysOfCover: number;
  stockStatus: StockStatus;
  replenishmentRecommendation: number;
  unitCost: number;
  price: number;
  supplierLeadTimeDays: number;
  inventoryValue: number;
}

export interface InventoryOverview {
  rows: InventoryRow[];
  total: number;
  categories: string[];
  locations: Array<{ id: string; name: string; code: string }>;
  inventoryValue: number;
  lowStockCount: number;
  totalReplenishment: number;
  health: HealthSlice[];
}

export interface OrderRow {
  id: string;
  orderNumber: string;
  customer: string;
  email: string;
  date: string;
  items: number;
  total: number;
  fulfillment: FulfillmentStatus;
  payment: PaymentStatus;
  channel: string;
}

export interface VariantSummary {
  id: string;
  sku: string;
  title: string;
  price: number;
  cost: number;
  available: number;
  reserved: number;
  reorderPoint: number;
  locations: Array<{
    locationId: string;
    name: string;
    code: string;
    available: number;
    reserved: number;
  }>;
}

export interface ProductSummary {
  id: string;
  title: string;
  handle: string;
  description: string | null;
  category: string;
  status: ProductStatus;
  supplierName: string | null;
  supplierLeadTimeDays: number | null;
  variantCount: number;
  totalAvailable: number;
  inventoryValue: number;
  variants: VariantSummary[];
}

export interface ProductDetailDto extends ProductSummary {
  recentSales: Array<{
    orderNumber: string;
    placedAt: string;
    sku: string;
    quantity: number;
    totalPrice: number;
  }>;
}

export interface SkuSalesPoint {
  sku: string;
  productTitle: string;
  variantTitle: string;
  unitsSold: number;
  revenue: number;
  avgDailyDemand: number;
}

export interface SalesHistoryBucket {
  period: string;
  units: number;
  revenue: number;
}

export interface SalesHistoryResponse {
  granularity: "day" | "week" | "month";
  from: string;
  to: string;
  buckets: SalesHistoryBucket[];
  bySku: SkuSalesPoint[];
}

export interface DashboardOverview {
  store: StoreContext;
  range: RevenueRange;
  metrics: MetricSummary[];
  revenueOverTime: RevenuePoint[];
  inventoryHealth: HealthSlice[];
  recentOrders: OrderRow[];
  insights: BusinessInsight[];
  totalRevenue: number;
  totalOrders: number;
  inventoryValue: number;
  lowStockCount: number;
}
