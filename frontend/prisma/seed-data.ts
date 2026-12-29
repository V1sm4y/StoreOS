export type DemandProfile = "fast" | "steady" | "slow" | "seasonal";
export type Season = "none" | "winter" | "summer" | "holiday";
export type StockBucket = "Critical" | "Low stock" | "Healthy" | "Overstock";
export type PurchaseOrderStatus = "DRAFT" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED";
export type OrderFulfillmentStatus =
  | "FULFILLED"
  | "UNFULFILLED"
  | "PARTIALLY_FULFILLED"
  | "CANCELLED";
export type OrderFinancialStatus = "PAID" | "PENDING" | "REFUNDED";

export interface SeedSupplier {
  code: string;
  name: string;
  leadTimeDays: number;
  country: string;
  contactEmail: string;
}

export interface SeedLocation {
  code: string;
  name: string;
  city: string;
  country: string;
}

export interface SeedProductSpec {
  title: string;
  category: string;
  price: number;
  cost: number;
  profile: DemandProfile;
  season: Season;
  weight: number;
  supplierCode: string;
  bucket: StockBucket;
}

export interface SeedProduct extends SeedProductSpec {
  handle: string;
  sku: string;
  barcode: string;
  description: string;
}

export interface SeedOrderLineItem {
  sku: string;
  productTitle: string;
  variantTitle: string;
  quantity: number;
  unitPrice: string;
  totalPrice: string;
  unitCost: string;
}

export interface SeedOrder {
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  channel: string;
  placedAt: Date;
  fulfillmentStatus: OrderFulfillmentStatus;
  financialStatus: OrderFinancialStatus;
  subtotalAmount: string;
  discountAmount: string;
  shippingAmount: string;
  taxAmount: string;
  totalAmount: string;
  lineItems: SeedOrderLineItem[];
}

export interface SeedInventoryLevel {
  sku: string;
  locationCode: string;
  available: number;
  reserved: number;
  reorderPoint: number;
}

export interface SeedPurchaseOrder {
  poNumber: string;
  supplierCode: string;
  locationCode: string;
  status: PurchaseOrderStatus;
  orderedAt: Date;
  expectedAt: Date;
  receivedAt: Date | null;
  notes: string;
  lineItems: Array<{
    sku: string;
    quantityOrdered: number;
    quantityReceived: number;
    unitCost: string;
  }>;
}

export interface SeedData {
  store: {
    slug: string;
    name: string;
    currency: string;
    timezone: string;
  };
  suppliers: SeedSupplier[];
  locations: SeedLocation[];
  products: SeedProduct[];
  orders: SeedOrder[];
  inventoryLevels: SeedInventoryLevel[];
  purchaseOrders: SeedPurchaseOrder[];
  meta: {
    anchor: string;
    daysOfHistory: number;
    orderCount: number;
    skuCount: number;
  };
}

const SUPPLIERS: SeedSupplier[] = [
  {
    code: "SUP-ATL",
    name: "Atlantic Textile Works",
    leadTimeDays: 10,
    country: "US",
    contactEmail: "orders@atlantic-textile.example",
  },
  {
    code: "SUP-PAC",
    name: "Pacific Ceramics Co.",
    leadTimeDays: 18,
    country: "US",
    contactEmail: "sales@pacific-ceramics.example",
  },
  {
    code: "SUP-NORD",
    name: "Nordic Home Supply",
    leadTimeDays: 24,
    country: "SE",
    contactEmail: "trade@nordic-home.example",
  },
  {
    code: "SUP-KIN",
    name: "Kinfolk Paper & Goods",
    leadTimeDays: 7,
    country: "US",
    contactEmail: "hello@kinfolk-goods.example",
  },
  {
    code: "SUP-RIDGE",
    name: "Ridgeway Outdoor Gear",
    leadTimeDays: 28,
    country: "CA",
    contactEmail: "wholesale@ridgeway.example",
  },
];

const LOCATIONS: SeedLocation[] = [
  { code: "MAIN-WH", name: "Main Warehouse", city: "Portland", country: "US" },
  { code: "EAST-DC", name: "East Distribution", city: "Newark", country: "US" },
  { code: "WEST-STORE", name: "West Retail", city: "Oakland", country: "US" },
];

const CATALOGUE: SeedProductSpec[] = [
  { title: "Linen Throw Blanket", category: "Home & Living", price: 68, cost: 28, profile: "seasonal", season: "winter", weight: 3.2, supplierCode: "SUP-ATL", bucket: "Low stock" },
  { title: "Stoneware Mug Set", category: "Kitchen", price: 42, cost: 16, profile: "fast", season: "none", weight: 2.8, supplierCode: "SUP-PAC", bucket: "Critical" },
  { title: "Merino Wool Crew Sock", category: "Accessories", price: 24, cost: 8, profile: "steady", season: "winter", weight: 2.4, supplierCode: "SUP-ATL", bucket: "Healthy" },
  { title: "Walnut Serving Board", category: "Kitchen", price: 54, cost: 22, profile: "seasonal", season: "holiday", weight: 2.6, supplierCode: "SUP-NORD", bucket: "Low stock" },
  { title: "Desk Pad - Slate", category: "Desk & Office", price: 38, cost: 13, profile: "fast", season: "none", weight: 2.2, supplierCode: "SUP-KIN", bucket: "Healthy" },
  { title: "Canvas Weekender Bag", category: "Accessories", price: 112, cost: 46, profile: "steady", season: "none", weight: 1.4, supplierCode: "SUP-ATL", bucket: "Overstock" },
  { title: "Insulated Trail Bottle", category: "Outdoor", price: 36, cost: 12, profile: "seasonal", season: "summer", weight: 2.5, supplierCode: "SUP-RIDGE", bucket: "Healthy" },
  { title: "Beeswax Taper Candles", category: "Home & Living", price: 22, cost: 7, profile: "seasonal", season: "holiday", weight: 2.9, supplierCode: "SUP-NORD", bucket: "Critical" },
  { title: "Linen Table Runner", category: "Home & Living", price: 48, cost: 19, profile: "seasonal", season: "holiday", weight: 2.1, supplierCode: "SUP-ATL", bucket: "Low stock" },
  { title: "Cast Iron Skillet 10in", category: "Kitchen", price: 78, cost: 34, profile: "steady", season: "none", weight: 1.3, supplierCode: "SUP-PAC", bucket: "Healthy" },
  { title: "Recycled Notebook Set", category: "Desk & Office", price: 18, cost: 5, profile: "fast", season: "none", weight: 3.0, supplierCode: "SUP-KIN", bucket: "Low stock" },
  { title: "Felt Laptop Sleeve 14in", category: "Desk & Office", price: 44, cost: 16, profile: "steady", season: "none", weight: 1.7, supplierCode: "SUP-KIN", bucket: "Healthy" },
  { title: "Ceramic Pour-Over Dripper", category: "Kitchen", price: 34, cost: 12, profile: "fast", season: "none", weight: 2.3, supplierCode: "SUP-PAC", bucket: "Healthy" },
  { title: "Wool Felt Slippers", category: "Accessories", price: 64, cost: 25, profile: "seasonal", season: "winter", weight: 2.0, supplierCode: "SUP-NORD", bucket: "Low stock" },
  { title: "Packable Daypack 18L", category: "Outdoor", price: 88, cost: 36, profile: "seasonal", season: "summer", weight: 1.5, supplierCode: "SUP-RIDGE", bucket: "Overstock" },
  { title: "Brass Desk Lamp", category: "Desk & Office", price: 124, cost: 52, profile: "slow", season: "none", weight: 0.7, supplierCode: "SUP-NORD", bucket: "Overstock" },
  { title: "Cotton Dish Towel Set", category: "Kitchen", price: 26, cost: 9, profile: "steady", season: "none", weight: 2.1, supplierCode: "SUP-ATL", bucket: "Healthy" },
  { title: "Trail Headlamp", category: "Outdoor", price: 32, cost: 11, profile: "seasonal", season: "winter", weight: 1.8, supplierCode: "SUP-RIDGE", bucket: "Critical" },
  { title: "Leather Cardholder", category: "Accessories", price: 46, cost: 17, profile: "steady", season: "holiday", weight: 1.5, supplierCode: "SUP-ATL", bucket: "Healthy" },
  { title: "Glass Apothecary Jar", category: "Home & Living", price: 30, cost: 10, profile: "slow", season: "none", weight: 0.8, supplierCode: "SUP-PAC", bucket: "Overstock" },
  { title: "Bamboo Cutlery Kit", category: "Outdoor", price: 20, cost: 6, profile: "fast", season: "summer", weight: 2.4, supplierCode: "SUP-KIN", bucket: "Healthy" },
  { title: "Soy Wax Candle - Cedar", category: "Home & Living", price: 28, cost: 9, profile: "seasonal", season: "winter", weight: 2.7, supplierCode: "SUP-NORD", bucket: "Low stock" },
  { title: "Mechanical Pencil Set", category: "Desk & Office", price: 16, cost: 4, profile: "fast", season: "none", weight: 2.6, supplierCode: "SUP-KIN", bucket: "Healthy" },
  { title: "Camp Fire Starter Kit", category: "Outdoor", price: 24, cost: 8, profile: "seasonal", season: "summer", weight: 1.2, supplierCode: "SUP-RIDGE", bucket: "Low stock" },
  { title: "Porcelain Espresso Cups", category: "Kitchen", price: 38, cost: 14, profile: "steady", season: "none", weight: 1.9, supplierCode: "SUP-PAC", bucket: "Healthy" },
  { title: "Organic Cotton Tote", category: "Accessories", price: 22, cost: 7, profile: "fast", season: "none", weight: 2.8, supplierCode: "SUP-ATL", bucket: "Critical" },
  { title: "Foldable Standing Desk Mat", category: "Desk & Office", price: 72, cost: 29, profile: "slow", season: "none", weight: 0.6, supplierCode: "SUP-KIN", bucket: "Healthy" },
  { title: "Cedar Storage Box", category: "Home & Living", price: 58, cost: 23, profile: "seasonal", season: "holiday", weight: 1.6, supplierCode: "SUP-NORD", bucket: "Low stock" },
  { title: "Ultralight Camp Towel", category: "Outdoor", price: 29, cost: 10, profile: "seasonal", season: "summer", weight: 1.7, supplierCode: "SUP-RIDGE", bucket: "Healthy" },
  { title: "Speckled Ceramic Vase", category: "Home & Living", price: 52, cost: 20, profile: "slow", season: "none", weight: 0.9, supplierCode: "SUP-PAC", bucket: "Healthy" },
];

const FIRST_NAMES = ["Avery", "Morgan", "Riley", "Casey", "Jordan", "Quinn", "Skyler", "Harper", "Drew", "Emerson", "Finley", "Sage"];
const LAST_NAMES = ["Bennett", "Carter", "Hayes", "Mitchell", "Brooks", "Reed", "Sullivan", "Parker", "Ellis", "Turner", "Cooper", "Foster"];
const CHANNELS = ["Online store", "Online store", "Online store", "POS", "Marketplace"];

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function money(value: number): string {
  return (Math.round((value + Number.EPSILON) * 100) / 100).toFixed(2);
}

function utcMidnight(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function seasonMultiplier(season: Season, date: Date): number {
  const month = date.getUTCMonth() + 1;
  const holidayBoost = month === 11 || month === 12 ? 1.22 : month === 1 ? 0.82 : 1;
  if (season === "winter") {
    return holidayBoost * ([11, 12, 1, 2].includes(month) ? 1.55 : 0.68);
  }
  if (season === "summer") {
    return holidayBoost * ([6, 7, 8].includes(month) ? 1.6 : 0.72);
  }
  if (season === "holiday") {
    return holidayBoost * ([11, 12].includes(month) ? 1.85 : 0.62);
  }
  return holidayBoost;
}

function profileMultiplier(profile: DemandProfile): number {
  switch (profile) {
    case "fast":
      return 1.45;
    case "slow":
      return 0.45;
    case "seasonal":
      return 1.1;
    default:
      return 1;
  }
}

function pickWeighted<T>(items: T[], weights: number[], random: () => number): T {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let cursor = random() * total;
  for (let index = 0; index < items.length; index++) {
    cursor -= weights[index];
    if (cursor <= 0) return items[index];
  }
  return items[items.length - 1];
}

export function generateSeedData(
  anchorInput: Date = new Date(),
  slug = "northline-goods-demo",
): SeedData {
  const anchor = utcMidnight(anchorInput);
  const random = mulberry32(20261229);
  const daysOfHistory = 180;
  const historyStart = addDays(anchor, -daysOfHistory);
  const demandStart = addDays(anchor, -30);

  const products: SeedProduct[] = CATALOGUE.map((spec, index) => ({
    ...spec,
    handle: slugify(spec.title),
    sku: `NLG-${String(index + 1).padStart(3, "0")}`,
    barcode: `890${String(index + 1).padStart(9, "0")}`,
    description: `${spec.title} from the StoreOS simulated ${spec.category.toLowerCase()} assortment.`,
  }));

  const productBySku = new Map(products.map((product) => [product.sku, product]));
  const supplierByCode = new Map(SUPPLIERS.map((supplier) => [supplier.code, supplier]));
  const orders: SeedOrder[] = [];
  const salesBySku = new Map<string, number>();

  function addLineItem(order: SeedOrder, product: SeedProduct, quantity: number) {
    const unitPrice = product.price;
    const totalPrice = money(unitPrice * quantity);
    order.lineItems.push({
      sku: product.sku,
      productTitle: product.title,
      variantTitle: "Standard",
      quantity,
      unitPrice: money(unitPrice),
      totalPrice,
      unitCost: money(product.cost),
    });
    order.subtotalAmount = money(Number(order.subtotalAmount) + unitPrice * quantity);
    const inDemandWindow =
      order.placedAt >= demandStart && order.placedAt < anchor && order.financialStatus === "PAID";
    if (inDemandWindow) {
      salesBySku.set(product.sku, (salesBySku.get(product.sku) ?? 0) + quantity);
    }
  }

  for (let dayIndex = 0; dayIndex < daysOfHistory; dayIndex++) {
    const day = addDays(historyStart, dayIndex);
    const weekday = day.getUTCDay();
    const weekendFactor = weekday === 0 || weekday === 6 ? 0.86 : 1.1;
    const growthFactor = 1 + (dayIndex / daysOfHistory) * 0.14;
    const seasonFactor = seasonMultiplier("none", day);
    const orderCount = Math.max(
      3,
      Math.round((4 + random() * 5) * weekendFactor * growthFactor * seasonFactor),
    );

    for (let orderIndex = 0; orderIndex < orderCount; orderIndex++) {
      const statusRoll = random();
      const financialStatus: OrderFinancialStatus =
        statusRoll < 0.88 ? "PAID" : statusRoll < 0.95 ? "PENDING" : "REFUNDED";
      const fulfillmentStatus: OrderFulfillmentStatus =
        financialStatus === "PAID"
          ? random() < 0.9
            ? "FULFILLED"
            : "PARTIALLY_FULFILLED"
          : financialStatus === "PENDING"
            ? "UNFULFILLED"
            : "CANCELLED";

      const firstName = FIRST_NAMES[Math.floor(random() * FIRST_NAMES.length)];
      const lastName = LAST_NAMES[Math.floor(random() * LAST_NAMES.length)];
      const placedAt = new Date(
        day.getTime() + (8 + Math.floor(random() * 14)) * 3600 * 1000 + Math.floor(random() * 3600000),
      );

      const order: SeedOrder = {
        orderNumber: `SO-${100000 + orders.length + 1}`,
        customerName: `${firstName} ${lastName}`,
        customerEmail: `${firstName.toLowerCase()}.${lastName.toLowerCase()}${100 + orders.length}@example.com`,
        channel: CHANNELS[Math.floor(random() * CHANNELS.length)],
        placedAt,
        fulfillmentStatus,
        financialStatus,
        subtotalAmount: "0.00",
        discountAmount: "0.00",
        shippingAmount: "0.00",
        taxAmount: "0.00",
        totalAmount: "0.00",
        lineItems: [],
      };

      const itemCount = 1 + Math.floor(random() * 3);
      const weights = products.map(
        (product) =>
          product.weight *
          profileMultiplier(product.profile) *
          seasonMultiplier(product.season, day),
      );

      for (let item = 0; item < itemCount; item++) {
        const product = pickWeighted(products, weights, random);
        const maxQuantity = product.profile === "fast" ? 3 : 2;
        const quantity = 1 + Math.floor(random() * maxQuantity);
        addLineItem(order, product, quantity);
      }

      const subtotal = Number(order.subtotalAmount);
      const discount = random() < 0.14 ? money(subtotal * 0.1) : "0.00";
      const shipping = subtotal >= 75 ? "0.00" : "7.95";
      const tax = money((subtotal - Number(discount)) * 0.08);
      order.discountAmount = discount;
      order.shippingAmount = shipping;
      order.taxAmount = tax;
      order.totalAmount = money(
        subtotal - Number(discount) + Number(shipping) + Number(tax),
      );
      orders.push(order);
    }
  }

  for (const product of products) {
    const recentUnits = salesBySku.get(product.sku) ?? 0;
    if (recentUnits >= 6) continue;
    const quantity = 6 - recentUnits;
    const day = addDays(demandStart, Math.floor(random() * 25));
    const firstName = FIRST_NAMES[Math.floor(random() * FIRST_NAMES.length)];
    const lastName = LAST_NAMES[Math.floor(random() * LAST_NAMES.length)];
    const order: SeedOrder = {
      orderNumber: `SO-${100000 + orders.length + 1}`,
      customerName: `${firstName} ${lastName}`,
      customerEmail: `${firstName.toLowerCase()}.${lastName.toLowerCase()}${100 + orders.length}@example.com`,
      channel: "Online store",
      placedAt: new Date(day.getTime() + 12 * 3600 * 1000),
      fulfillmentStatus: "FULFILLED",
      financialStatus: "PAID",
      subtotalAmount: "0.00",
      discountAmount: "0.00",
      shippingAmount: "0.00",
      taxAmount: "0.00",
      totalAmount: "0.00",
      lineItems: [],
    };
    addLineItem(order, product, quantity);
    order.shippingAmount = Number(order.subtotalAmount) >= 75 ? "0.00" : "7.95";
    order.taxAmount = money(Number(order.subtotalAmount) * 0.08);
    order.totalAmount = money(
      Number(order.subtotalAmount) + Number(order.shippingAmount) + Number(order.taxAmount),
    );
    orders.push(order);
  }

  const inventoryLevels: SeedInventoryLevel[] = [];
  const locationRatios = [0.55, 0.3, 0.15];
  const replenishmentBySku = new Map<string, number>();

  for (const product of products) {
    const leadTimeDays = supplierByCode.get(product.supplierCode)?.leadTimeDays ?? 14;
    const avgDailyDemand = (salesBySku.get(product.sku) ?? 0) / 30;
    const criticalUpper = Math.max(10, leadTimeDays * 0.6);
    const lowUpper = Math.max(24, leadTimeDays + 7);

    let coverDays: number;
    switch (product.bucket) {
      case "Critical":
        coverDays = Math.max(3, Math.floor(criticalUpper * 0.55));
        break;
      case "Low stock":
        coverDays = Math.min(lowUpper - 4, criticalUpper + 4 + random() * 3);
        break;
      case "Overstock":
        coverDays = 86 + Math.floor(random() * 24);
        break;
      default:
        coverDays = Math.min(68, lowUpper + 12 + random() * 10);
        break;
    }

    const targetAvailable = Math.max(1, Math.round(avgDailyDemand * coverDays));
    replenishmentBySku.set(
      product.sku,
      Math.max(0, Math.ceil(Math.max(45, leadTimeDays + 7) * avgDailyDemand - targetAvailable)),
    );

    let remaining = targetAvailable;
    LOCATIONS.forEach((location, index) => {
      const available =
        index === LOCATIONS.length - 1
          ? remaining
          : Math.min(remaining, Math.round(targetAvailable * locationRatios[index]));
      remaining -= available;
      inventoryLevels.push({
        sku: product.sku,
        locationCode: location.code,
        available,
        reserved: Math.min(available, Math.floor(available * 0.04)),
        reorderPoint: Math.ceil(avgDailyDemand * leadTimeDays * locationRatios[index]),
      });
    });
  }

  const purchaseCandidates = products.filter(
    (product) => product.bucket === "Critical" || product.bucket === "Low stock",
  );
  const purchaseStatuses: PurchaseOrderStatus[] = [
    "ORDERED",
    "PARTIALLY_RECEIVED",
    "DRAFT",
    "RECEIVED",
    "ORDERED",
    "DRAFT",
  ];
  const purchaseOrders: SeedPurchaseOrder[] = purchaseStatuses.map((status, index) => {
    const product = purchaseCandidates[index % purchaseCandidates.length];
    const supplier = supplierByCode.get(product.supplierCode)!;
    const location = LOCATIONS[index % LOCATIONS.length];
    const orderedAt = addDays(anchor, -(3 + index * 4));
    const expectedAt = addDays(orderedAt, supplier.leadTimeDays);
    const quantityOrdered = Math.max(20, replenishmentBySku.get(product.sku) ?? 20);
    const quantityReceived =
      status === "RECEIVED"
        ? quantityOrdered
        : status === "PARTIALLY_RECEIVED"
          ? Math.floor(quantityOrdered / 2)
          : 0;

    return {
      poNumber: `PO-${2001 + index}`,
      supplierCode: supplier.code,
      locationCode: location.code,
      status,
      orderedAt,
      expectedAt,
      receivedAt: status === "RECEIVED" ? addDays(expectedAt, -1) : null,
      notes: `Simulated replenishment for ${product.title}.`,
      lineItems: [
        {
          sku: product.sku,
          quantityOrdered,
          quantityReceived,
          unitCost: money(product.cost),
        },
      ],
    };
  });

  return {
    store: {
      slug,
      name: "Northline Goods (Simulated)",
      currency: "USD",
      timezone: "UTC",
    },
    suppliers: SUPPLIERS,
    locations: LOCATIONS,
    products,
    orders,
    inventoryLevels,
    purchaseOrders,
    meta: {
      anchor: anchor.toISOString(),
      daysOfHistory,
      orderCount: orders.length,
      skuCount: products.length,
    },
  };
}

export function getSeedLineItemCount(data: SeedData): number {
  return data.orders.reduce((sum, order) => sum + order.lineItems.length, 0);
}

export function getProductBySku(data: SeedData, sku: string): SeedProduct {
  const product = data.products.find((entry) => entry.sku === sku);
  if (!product) throw new Error(`Unknown seed SKU: ${sku}`);
  return product;
}
