import { PrismaClient } from "@prisma/client";
import { generateSeedData } from "./seed-data";

const prisma = new PrismaClient();
const STORE_ID = "store_northline_demo";

function codeId(prefix: string, code: string): string {
  return `${prefix}_${code.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
}

function pad(index: number, length = 6): string {
  return String(index + 1).padStart(length, "0");
}

function chunks<T>(items: T[], size = 350): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

async function main(): Promise<void> {
  const data = generateSeedData(
    new Date(),
    process.env.DEMO_STORE_SLUG || "northline-goods-demo",
  );

  const locationIdByCode = new Map(
    data.locations.map((location) => [location.code, codeId("loc", location.code)]),
  );
  const supplierIdByCode = new Map(
    data.suppliers.map((supplier) => [supplier.code, codeId("sup", supplier.code)]),
  );
  const variantIdBySku = new Map(
    data.products.map((product, index) => [product.sku, `var_${pad(index, 3)}`]),
  );

  await prisma.$transaction(
    async (tx) => {
      await tx.purchaseOrderLineItem.deleteMany({ where: { storeId: STORE_ID } });
      await tx.purchaseOrder.deleteMany({ where: { storeId: STORE_ID } });
      await tx.orderLineItem.deleteMany({ where: { storeId: STORE_ID } });
      await tx.order.deleteMany({ where: { storeId: STORE_ID } });
      await tx.inventoryLevel.deleteMany({ where: { storeId: STORE_ID } });
      await tx.productVariant.deleteMany({ where: { storeId: STORE_ID } });
      await tx.product.deleteMany({ where: { storeId: STORE_ID } });
      await tx.supplier.deleteMany({ where: { storeId: STORE_ID } });
      await tx.inventoryLocation.deleteMany({ where: { storeId: STORE_ID } });
      await tx.store.deleteMany({ where: { id: STORE_ID } });

      await tx.store.create({
        data: {
          id: STORE_ID,
          slug: data.store.slug,
          name: data.store.name,
          currency: data.store.currency,
          timezone: data.store.timezone,
          isSimulated: true,
        },
      });

      await tx.inventoryLocation.createMany({
        data: data.locations.map((location) => ({
          id: locationIdByCode.get(location.code)!,
          storeId: STORE_ID,
          code: location.code,
          name: location.name,
          city: location.city,
          country: location.country,
          isActive: true,
          isSimulated: true,
        })),
      });

      await tx.supplier.createMany({
        data: data.suppliers.map((supplier) => ({
          id: supplierIdByCode.get(supplier.code)!,
          storeId: STORE_ID,
          code: supplier.code,
          name: supplier.name,
          leadTimeDays: supplier.leadTimeDays,
          country: supplier.country,
          contactEmail: supplier.contactEmail,
          isActive: true,
          isSimulated: true,
        })),
      });

      await tx.product.createMany({
        data: data.products.map((product, index) => ({
          id: `prod_${pad(index, 3)}`,
          storeId: STORE_ID,
          supplierId: supplierIdByCode.get(product.supplierCode)!,
          title: product.title,
          handle: product.handle,
          description: product.description,
          category: product.category,
          status: "ACTIVE" as const,
          isSimulated: true,
        })),
      });

      await tx.productVariant.createMany({
        data: data.products.map((product, index) => ({
          id: `var_${pad(index, 3)}`,
          storeId: STORE_ID,
          productId: `prod_${pad(index, 3)}`,
          sku: product.sku,
          title: "Standard",
          barcode: product.barcode,
          price: product.price.toFixed(2),
          cost: product.cost.toFixed(2),
          isActive: true,
          isSimulated: true,
        })),
      });

      await tx.inventoryLevel.createMany({
        data: data.inventoryLevels.map((level) => ({
          id: `inv_${level.sku}_${level.locationCode}`.toLowerCase(),
          storeId: STORE_ID,
          variantId: variantIdBySku.get(level.sku)!,
          locationId: locationIdByCode.get(level.locationCode)!,
          available: level.available,
          reserved: level.reserved,
          reorderPoint: level.reorderPoint,
          isSimulated: true,
        })),
      });

      const orderRows = data.orders.map((order, index) => ({
        id: `ord_${pad(index)}`,
        storeId: STORE_ID,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        channel: order.channel,
        placedAt: order.placedAt,
        fulfillmentStatus: order.fulfillmentStatus,
        financialStatus: order.financialStatus,
        subtotalAmount: order.subtotalAmount,
        discountAmount: order.discountAmount,
        shippingAmount: order.shippingAmount,
        taxAmount: order.taxAmount,
        totalAmount: order.totalAmount,
        currency: data.store.currency,
        isSimulated: true,
      }));

      for (const batch of chunks(orderRows)) {
        await tx.order.createMany({ data: batch });
      }

      let lineIndex = 0;
      const lineItemRows = data.orders.flatMap((order, index) =>
        order.lineItems.map((item) => ({
          id: `oli_${pad(lineIndex++)}`,
          storeId: STORE_ID,
          orderId: `ord_${pad(index)}`,
          variantId: variantIdBySku.get(item.sku)!,
          productTitle: item.productTitle,
          variantTitle: item.variantTitle,
          sku: item.sku,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice,
          unitCost: item.unitCost,
          isSimulated: true,
        })),
      );

      for (const batch of chunks(lineItemRows)) {
        await tx.orderLineItem.createMany({ data: batch });
      }

      const purchaseOrderRows = data.purchaseOrders.map((po, index) => ({
        id: `po_${pad(index, 3)}`,
        storeId: STORE_ID,
        poNumber: po.poNumber,
        supplierId: supplierIdByCode.get(po.supplierCode)!,
        locationId: locationIdByCode.get(po.locationCode)!,
        status: po.status,
        orderedAt: po.orderedAt,
        expectedAt: po.expectedAt,
        receivedAt: po.receivedAt,
        notes: po.notes,
        isSimulated: true,
      }));

      await tx.purchaseOrder.createMany({ data: purchaseOrderRows });

      await tx.purchaseOrderLineItem.createMany({
        data: data.purchaseOrders.flatMap((po, index) =>
          po.lineItems.map((item, itemIndex) => ({
            id: `pol_${pad(index * 10 + itemIndex, 3)}`,
            storeId: STORE_ID,
            purchaseOrderId: `po_${pad(index, 3)}`,
            variantId: variantIdBySku.get(item.sku)!,
            quantityOrdered: item.quantityOrdered,
            quantityReceived: item.quantityReceived,
            unitCost: item.unitCost,
            isSimulated: true,
          })),
        ),
      });
    },
    { timeout: 120_000 },
  );

  console.log(
    `[StoreOS] Seeded "${data.store.slug}": ${data.products.length} products, ${data.orders.length} orders, ${data.inventoryLevels.length} inventory levels, ${data.purchaseOrders.length} purchase orders.`,
  );
}

main()
  .catch((error) => {
    console.error("[StoreOS] Seed failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
