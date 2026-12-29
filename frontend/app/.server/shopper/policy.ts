import { z } from "zod";
import samplePolicyJson from "./sample-store-policy.json";

export const sampleStorePolicySchema = z
  .object({
    label: z.string().min(1),
    isSamplePolicy: z.literal(true),
    storeName: z.string().min(1),
    supportContact: z
      .object({
        email: z.string().email(),
        hours: z.string().min(1),
        guidance: z.string().min(1),
      })
      .strict(),
    shipping: z
      .object({
        summary: z.string().min(1),
        options: z.array(
          z
            .object({
              name: z.string().min(1),
              rate: z.string().min(1),
              timeframe: z.string().min(1),
            })
            .strict(),
        ),
        regions: z.string().min(1),
        deliveryNote: z.string().min(1),
      })
      .strict(),
    returns: z
      .object({
        windowDays: z.number().int().positive(),
        summary: z.string().min(1),
        exclusions: z.string().min(1),
        refundTimeframe: z.string().min(1),
        howToStart: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export type SampleStorePolicy = z.infer<typeof sampleStorePolicySchema>;

const SAMPLE_STORE_POLICY: SampleStorePolicy =
  sampleStorePolicySchema.parse(samplePolicyJson);

export function getStorePolicy(): SampleStorePolicy {
  return sampleStorePolicySchema.parse(
    JSON.parse(JSON.stringify(SAMPLE_STORE_POLICY)),
  );
}
