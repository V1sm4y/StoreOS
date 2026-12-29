import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  layout("routes/layout.tsx", [
    index("routes/overview.tsx"),
    route("inventory", "routes/inventory.tsx"),
    route("forecasting", "routes/forecasting.tsx"),
    route("merchant-ai", "routes/merchant-ai.tsx"),
    route("customer-ai", "routes/customer-ai.tsx"),
    route("orders", "routes/orders.tsx"),
    route("products", "routes/products.tsx"),
    route("integrations", "routes/integrations.tsx"),
    route("settings", "routes/settings.tsx"),
  ]),
  route("api/overview", "routes/api/overview.ts"),
  route("api/metrics", "routes/api/metrics.ts"),
  route("api/products", "routes/api/products.ts"),
  route("api/products/:id", "routes/api/products.$id.ts"),
  route("api/inventory", "routes/api/inventory.ts"),
  route("api/inventory/low-stock", "routes/api/inventory.low-stock.ts"),
  route("api/inventory/by-sku", "routes/api/inventory.by-sku.ts"),
  route("api/inventory/by-location", "routes/api/inventory.by-location.ts"),
  route("api/orders", "routes/api/orders.ts"),
  route("api/orders/:id", "routes/api/orders.$id.ts"),
  route("api/sales/history", "routes/api/sales.history.ts"),
  route("api/merchant-ai", "routes/api/merchant-ai.ts"),
  route("api/customer-ai", "routes/api/customer-ai.ts"),
] satisfies RouteConfig;
