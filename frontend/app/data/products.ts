import { inventoryItems } from "./inventory";

export interface ProductCatalogueEntry {
  id: string;
  name: string;
  sku: string;
  category: string;
  price: number;
  availableQuantity: number;
  status: "Active" | "Draft" | "Archived";
  salesChannel: string;
}

const channelByCategory: Record<string, string> = {
  Apparel: "Online store, POS",
  Accessories: "Online store, POS",
  Home: "Online store",
  Outdoors: "Online store, Marketplace",
};

export const productCatalogue: ProductCatalogueEntry[] = inventoryItems.map(
  (item, index) => ({
    id: item.id,
    name: item.name,
    sku: item.sku,
    category: item.category,
    price: item.price,
    availableQuantity: item.availableQuantity,
    status: index === 17 ? "Draft" : index === 12 ? "Archived" : "Active",
    salesChannel: channelByCategory[item.category] ?? "Online store",
  }),
);

export const productCategories = [
  "All categories",
  ...new Set(productCatalogue.map((product) => product.category)),
].sort();
