import type { InventoryItem, StockStatus } from "./types";

interface RawInventoryItem {
  id: string;
  name: string;
  sku: string;
  category: string;
  availableQuantity: number;
  unitsSold30d: number;
  unitCost: number;
  price: number;
  supplierLeadTimeDays: number;
}

const TARGET_COVER_DAYS = 45;

const rawInventory: RawInventoryItem[] = [
  {
    id: "inv-01",
    name: "Merino Wool Crew Sweater",
    sku: "APP-MWS-041",
    category: "Apparel",
    availableQuantity: 84,
    unitsSold30d: 246,
    unitCost: 34.5,
    price: 89,
    supplierLeadTimeDays: 14,
  },
  {
    id: "inv-02",
    name: "Everyday Canvas Tote",
    sku: "ACC-CTV-118",
    category: "Accessories",
    availableQuantity: 412,
    unitsSold30d: 198,
    unitCost: 11.2,
    price: 38,
    supplierLeadTimeDays: 10,
  },
  {
    id: "inv-03",
    name: "Ceramic Pour-Over Set",
    sku: "HOM-CPO-203",
    category: "Home",
    availableQuantity: 36,
    unitsSold30d: 141,
    unitCost: 22.8,
    price: 64,
    supplierLeadTimeDays: 21,
  },
  {
    id: "inv-04",
    name: "Linen Relaxed Shirt",
    sku: "APP-LRS-076",
    category: "Apparel",
    availableQuantity: 268,
    unitsSold30d: 172,
    unitCost: 26.0,
    price: 72,
    supplierLeadTimeDays: 12,
  },
  {
    id: "inv-05",
    name: "Stainless Steel Water Bottle",
    sku: "OUT-SSB-310",
    category: "Outdoors",
    availableQuantity: 54,
    unitsSold30d: 288,
    unitCost: 14.4,
    price: 42,
    supplierLeadTimeDays: 16,
  },
  {
    id: "inv-06",
    name: "Scented Soy Candle — Cedar",
    sku: "HOM-SSC-088",
    category: "Home",
    availableQuantity: 690,
    unitsSold30d: 132,
    unitCost: 8.6,
    price: 28,
    supplierLeadTimeDays: 7,
  },
  {
    id: "inv-07",
    name: "Minimal Leather Cardholder",
    sku: "ACC-LCH-052",
    category: "Accessories",
    availableQuantity: 29,
    unitsSold30d: 161,
    unitCost: 18.9,
    price: 58,
    supplierLeadTimeDays: 18,
  },
  {
    id: "inv-08",
    name: "Ribbed Cotton Socks (3-Pack)",
    sku: "APP-RCS-129",
    category: "Apparel",
    availableQuantity: 520,
    unitsSold30d: 310,
    unitCost: 7.1,
    price: 24,
    supplierLeadTimeDays: 9,
  },
  {
    id: "inv-09",
    name: "Desk Organizer Tray",
    sku: "HOM-DOT-244",
    category: "Home",
    availableQuantity: 148,
    unitsSold30d: 94,
    unitCost: 12.3,
    price: 36,
    supplierLeadTimeDays: 14,
  },
  {
    id: "inv-10",
    name: "Packable Rain Shell",
    sku: "OUT-PRS-401",
    category: "Outdoors",
    availableQuantity: 18,
    unitsSold30d: 118,
    unitCost: 42.0,
    price: 118,
    supplierLeadTimeDays: 24,
  },
  {
    id: "inv-11",
    name: "Organic Cotton Throw Blanket",
    sku: "HOM-OCT-165",
    category: "Home",
    availableQuantity: 97,
    unitsSold30d: 105,
    unitCost: 29.4,
    price: 84,
    supplierLeadTimeDays: 15,
  },
  {
    id: "inv-12",
    name: "Wide-Brim Wool Hat",
    sku: "ACC-WBH-092",
    category: "Accessories",
    availableQuantity: 760,
    unitsSold30d: 62,
    unitCost: 19.7,
    price: 62,
    supplierLeadTimeDays: 12,
  },
  {
    id: "inv-13",
    name: "Trail Daypack 22L",
    sku: "OUT-TDP-278",
    category: "Outdoors",
    availableQuantity: 63,
    unitsSold30d: 154,
    unitCost: 38.5,
    price: 109,
    supplierLeadTimeDays: 20,
  },
  {
    id: "inv-14",
    name: "Stoneware Espresso Cups (Set of 2)",
    sku: "HOM-SEC-312",
    category: "Home",
    availableQuantity: 41,
    unitsSold30d: 175,
    unitCost: 16.2,
    price: 48,
    supplierLeadTimeDays: 19,
  },
  {
    id: "inv-15",
    name: "Lightweight Merino Beanie",
    sku: "APP-MBE-034",
    category: "Apparel",
    availableQuantity: 225,
    unitsSold30d: 189,
    unitCost: 13.8,
    price: 44,
    supplierLeadTimeDays: 11,
  },
  {
    id: "inv-16",
    name: "Insulated Travel Mug",
    sku: "OUT-ITM-236",
    category: "Outdoors",
    availableQuantity: 14,
    unitsSold30d: 203,
    unitCost: 17.5,
    price: 52,
    supplierLeadTimeDays: 17,
  },
  {
    id: "inv-17",
    name: "Cotton Canvas Apron",
    sku: "HOM-CCA-147",
    category: "Home",
    availableQuantity: 186,
    unitsSold30d: 78,
    unitCost: 15.1,
    price: 46,
    supplierLeadTimeDays: 10,
  },
  {
    id: "inv-18",
    name: "Brass Keyring",
    sku: "ACC-BKR-019",
    category: "Accessories",
    availableQuantity: 845,
    unitsSold30d: 71,
    unitCost: 5.4,
    price: 19,
    supplierLeadTimeDays: 8,
  },
];

function deriveStatus(daysOfCover: number, leadTimeDays: number): StockStatus {
  if (daysOfCover < Math.max(10, leadTimeDays * 0.6)) return "Critical";
  if (daysOfCover < Math.max(24, leadTimeDays + 7)) return "Low stock";
  if (daysOfCover > 75) return "Overstock";
  return "Healthy";
}

export const inventoryItems: InventoryItem[] = rawInventory.map((item) => {
  const avgDailyDemand = Number((item.unitsSold30d / 30).toFixed(1));
  const daysOfCover = Number((item.availableQuantity / avgDailyDemand).toFixed(1));
  const reorderPoint = Math.ceil(avgDailyDemand * (item.supplierLeadTimeDays + 7));
  const replenishmentRecommendation = Math.max(
    0,
    Math.ceil(avgDailyDemand * TARGET_COVER_DAYS - item.availableQuantity),
  );

  return {
    id: item.id,
    name: item.name,
    sku: item.sku,
    category: item.category,
    availableQuantity: item.availableQuantity,
    unitsSold30d: item.unitsSold30d,
    avgDailyDemand,
    reorderPoint,
    unitCost: item.unitCost,
    price: item.price,
    supplierLeadTimeDays: item.supplierLeadTimeDays,
    daysOfCover,
    stockStatus: deriveStatus(daysOfCover, item.supplierLeadTimeDays),
    replenishmentRecommendation,
  };
});

export const inventoryCategories = [
  ...new Set(inventoryItems.map((item) => item.category)),
].sort();

export const inventoryValue = inventoryItems.reduce(
  (total, item) => total + item.availableQuantity * item.unitCost,
  0,
);

export const stockStatusCounts: Record<StockStatus, number> = {
  Healthy: 0,
  "Low stock": 0,
  Critical: 0,
  Overstock: 0,
};

for (const item of inventoryItems) {
  stockStatusCounts[item.stockStatus] += 1;
}

export const lowStockCount =
  stockStatusCounts["Low stock"] + stockStatusCounts.Critical;

export const inventoryHealthBreakdown = [
  { name: "Healthy", value: stockStatusCounts.Healthy, color: "#10b981" },
  { name: "Low stock", value: stockStatusCounts["Low stock"], color: "#f59e0b" },
  { name: "Critical", value: stockStatusCounts.Critical, color: "#f43f5e" },
  { name: "Overstock", value: stockStatusCounts.Overstock, color: "#6366f1" },
];
