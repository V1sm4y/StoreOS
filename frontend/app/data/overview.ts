import type { BusinessInsight, MetricSummary, RevenuePoint, RevenueRange } from "./types";
import { inventoryValue, lowStockCount } from "./inventory";
import { orders } from "./orders";

export const overviewMetrics: MetricSummary[] = [
  {
    label: "Total revenue",
    value: "$284,920",
    change: "+15.7%",
    trend: "up",
    positive: true,
    footnote: "vs. $246,310 prior 30 days",
  },
  {
    label: "Total orders",
    value: "1,284",
    change: "+16.5%",
    trend: "up",
    positive: true,
    footnote: "vs. 1,102 prior 30 days",
  },
  {
    label: "Inventory value",
    value: `$${Math.round(inventoryValue).toLocaleString("en-US")}`,
    change: "+3.6%",
    trend: "up",
    positive: true,
    footnote: "At cost across 18 SKUs",
  },
  {
    label: "Low-stock products",
    value: String(lowStockCount),
    change: "-5",
    trend: "down",
    positive: true,
    footnote: "Down from 19 last month",
  },
];

const revenue30d: RevenuePoint[] = [
  { period: "Dec 1", revenue: 8120, orders: 37, previousRevenue: 7280 },
  { period: "Dec 3", revenue: 8940, orders: 41, previousRevenue: 7610 },
  { period: "Dec 5", revenue: 9320, orders: 44, previousRevenue: 7990 },
  { period: "Dec 7", revenue: 10850, orders: 49, previousRevenue: 8420 },
  { period: "Dec 9", revenue: 9710, orders: 43, previousRevenue: 8810 },
  { period: "Dec 11", revenue: 11340, orders: 52, previousRevenue: 9050 },
  { period: "Dec 13", revenue: 12610, orders: 58, previousRevenue: 9780 },
  { period: "Dec 15", revenue: 11980, orders: 54, previousRevenue: 10240 },
  { period: "Dec 17", revenue: 13260, orders: 60, previousRevenue: 10410 },
  { period: "Dec 19", revenue: 14490, orders: 66, previousRevenue: 11230 },
  { period: "Dec 21", revenue: 13820, orders: 61, previousRevenue: 11980 },
  { period: "Dec 23", revenue: 16170, orders: 74, previousRevenue: 12460 },
  { period: "Dec 25", revenue: 15240, orders: 69, previousRevenue: 13120 },
  { period: "Dec 27", revenue: 17860, orders: 81, previousRevenue: 13790 },
];

const revenue90d: RevenuePoint[] = [
  { period: "Oct W1", revenue: 19840, orders: 91, previousRevenue: 18120 },
  { period: "Oct W2", revenue: 21320, orders: 98, previousRevenue: 19040 },
  { period: "Oct W3", revenue: 20410, orders: 93, previousRevenue: 19680 },
  { period: "Oct W4", revenue: 22960, orders: 104, previousRevenue: 20110 },
  { period: "Nov W1", revenue: 24180, orders: 110, previousRevenue: 20940 },
  { period: "Nov W2", revenue: 25610, orders: 118, previousRevenue: 21870 },
  { period: "Nov W3", revenue: 28470, orders: 129, previousRevenue: 22610 },
  { period: "Nov W4", revenue: 31890, orders: 145, previousRevenue: 23980 },
  { period: "Dec W1", revenue: 34720, orders: 158, previousRevenue: 24810 },
  { period: "Dec W2", revenue: 36940, orders: 167, previousRevenue: 26320 },
  { period: "Dec W3", revenue: 39180, orders: 178, previousRevenue: 27490 },
  { period: "Dec W4", revenue: 42610, orders: 194, previousRevenue: 29140 },
];

const revenue12m: RevenuePoint[] = [
  { period: "Jan", revenue: 142000, orders: 642, previousRevenue: 121000 },
  { period: "Feb", revenue: 151500, orders: 688, previousRevenue: 132400 },
  { period: "Mar", revenue: 168200, orders: 756, previousRevenue: 140100 },
  { period: "Apr", revenue: 162400, orders: 731, previousRevenue: 149800 },
  { period: "May", revenue: 179600, orders: 812, previousRevenue: 156200 },
  { period: "Jun", revenue: 188300, orders: 848, previousRevenue: 165900 },
  { period: "Jul", revenue: 194100, orders: 874, previousRevenue: 171300 },
  { period: "Aug", revenue: 203800, orders: 918, previousRevenue: 178600 },
  { period: "Sep", revenue: 218500, orders: 982, previousRevenue: 184900 },
  { period: "Oct", revenue: 234200, orders: 1054, previousRevenue: 196300 },
  { period: "Nov", revenue: 261800, orders: 1180, previousRevenue: 208700 },
  { period: "Dec", revenue: 284920, orders: 1284, previousRevenue: 224600 },
];

export const revenueByRange: Record<RevenueRange, RevenuePoint[]> = {
  "30d": revenue30d,
  "90d": revenue90d,
  "12m": revenue12m,
};

export const businessInsights: BusinessInsight[] = [
  {
    id: "ins-1",
    severity: "warning",
    title: "Four SKUs risk stockout within two weeks",
    description:
      "Insulated Travel Mug, Packable Rain Shell and two Home SKUs are below reorder point at current simulated demand.",
    actionLabel: "Review replenishment",
    actionTo: "/forecasting",
  },
  {
    id: "ins-2",
    severity: "opportunity",
    title: "Accessories demand is outpacing stock",
    description:
      "Simulated 30-day sell-through for Accessories is 78%. Rebalancing from overstocked hats could free working capital.",
    actionLabel: "Inspect inventory",
    actionTo: "/inventory",
  },
  {
    id: "ins-3",
    severity: "info",
    title: "Weekend order volume is trending up",
    description:
      "Simulated Saturday and Sunday orders grew 22% over the last 30 days compared with the prior period.",
    actionLabel: "View orders",
    actionTo: "/orders",
  },
  {
    id: "ins-4",
    severity: "opportunity",
    title: "Customer assistant deflection is high",
    description:
      "Simulated analytics show 74% of conversations resolved without escalation. Review knowledge gaps in Customer AI.",
    actionLabel: "Open Customer AI",
    actionTo: "/customer-ai",
  },
];

export const recentOrders = orders.slice(0, 8);
