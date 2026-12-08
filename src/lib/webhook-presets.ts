import { z } from "zod";

const presetVariantSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(400).optional().default(""),
  priceCents: z.number().int().min(0),
  currency: z.string().length(3).optional(),
  billingInterval: z.enum(["month", "year"]).nullable().optional(),
  seatLimit: z.number().int().min(1).nullable().optional(),
});

const presetItemSchema = z.object({
  id: z.string().min(1).max(80),
  buttonLabel: z.string().min(1).max(60),
  name: z.string().min(1).max(120),
  slug: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/),
  category: z.string().max(60).optional().default("Software"),
  description: z.string().max(2000).optional().default(""),
  deliveryContent: z.string().max(4000).optional().default(""),
  pricingModel: z
    .enum(["one_time", "subscription", "pwyw"])
    .optional()
    .default("one_time"),
  billingInterval: z.enum(["month", "year"]).nullable().optional().default(null),
  basePriceCents: z.number().int().min(0),
  currency: z.string().length(3).optional().default("USD"),
  licenseEnabled: z.boolean().optional().default(true),
  licensePrefix: z.string().min(1).max(12).optional().default("PAY"),
  externalProductId: z.string().max(120).nullable().optional().default(null),
  licensePlan: z.string().max(40).nullable().optional().default(null),
  licenseFeatures: z.array(z.string().max(80)).max(30).optional().default([]),
  baseSeatLimit: z.number().int().min(1).nullable().optional().default(null),
  allowExtraSeats: z.boolean().optional().default(false),
  maxExtraSeats: z.number().int().min(1).nullable().optional().default(null),
  extraSeatPriceCents: z.number().int().min(0).optional().default(0),
  extraSeatLabel: z.string().max(80).optional().default("Extra seat"),
  variants: z.array(presetVariantSchema).max(12).optional().default([]),
});

const presetsResponseSchema = z.object({
  providerName: z.string().min(1).max(80),
  installAllLabel: z.string().max(80).optional(),
  presets: z.array(presetItemSchema).min(1).max(12),
});

export type WebhookProductPresetVariant = z.infer<typeof presetVariantSchema>;
export type WebhookProductPreset = z.infer<typeof presetItemSchema>;

export interface WebhookCatalogProvider {
  providerName: string;
  installAllLabel?: string;
  sourceEndpointId: string;
  presets: WebhookProductPreset[];
}

export function parseWebhookPresetsPayload(
  raw: unknown,
  sourceEndpointId: string,
): WebhookCatalogProvider | null {
  const parsed = presetsResponseSchema.safeParse(raw);
  if (!parsed.success) return null;
  return {
    providerName: parsed.data.providerName,
    installAllLabel: parsed.data.installAllLabel,
    sourceEndpointId,
    presets: parsed.data.presets,
  };
}
