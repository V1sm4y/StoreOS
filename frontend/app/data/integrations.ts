import type { IntegrationApp } from "./types";

export const integrationApps: IntegrationApp[] = [
  {
    id: "shopify",
    name: "Shopify",
    category: "Commerce platform",
    description:
      "Planned primary connection for products, inventory levels, orders and customers. Not available in this prototype.",
    status: "Planned",
    capabilities: ["Products", "Inventory", "Orders", "Customers"],
  },
  {
    id: "slack",
    name: "Slack",
    category: "Notifications",
    description:
      "Planned alerts for stockouts, replenishment approvals and daily summaries. Not connected.",
    status: "Not connected",
    capabilities: ["Stockout alerts", "Daily digest"],
  },
  {
    id: "klaviyo",
    name: "Klaviyo",
    category: "Marketing",
    description:
      "Planned audience sync for demand forecasting and back-in-stock campaigns. Not connected.",
    status: "Not connected",
    capabilities: ["Audience sync", "Back-in-stock"],
  },
  {
    id: "stripe",
    name: "Stripe",
    category: "Payments",
    description:
      "Planned payment reconciliation for revenue reporting. No credentials are stored in this prototype.",
    status: "Not connected",
    capabilities: ["Payouts", "Refunds"],
  },
  {
    id: "quickbooks",
    name: "QuickBooks",
    category: "Accounting",
    description:
      "Planned ledger export for inventory valuation and cost of goods sold. Not connected.",
    status: "Not connected",
    capabilities: ["Inventory valuation", "COGS export"],
  },
  {
    id: "erp",
    name: "Supplier ERP",
    category: "Fulfilment",
    description:
      "Planned supplier lead-time and purchase order sync. No API calls are made.",
    status: "Planned",
    capabilities: ["Lead times", "Purchase orders"],
  },
];
