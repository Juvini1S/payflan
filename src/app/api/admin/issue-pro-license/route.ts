import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { generateLicenseKey } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import {
  PLATFORM_PRO_FEATURES,
  signPlatformLicense,
  type PlatformProFeature,
} from "@/lib/platform-license";

const issueSchema = z.object({
  email: z.string().email(),
  maxStores: z.number().int().min(1).nullable().default(null),
  expiresAt: z.string().datetime().nullable().default(null),
  features: z
    .array(
      z.enum([
        "multi_store",
        "custom_domains",
        "white_label",
        "security_audit",
        "multichannel_alerts",
        "email_templates",
      ]),
    )
    .min(1)
    .default([...PLATFORM_PRO_FEATURES]),
});

/**
 * Vendor-only Pro License Issuer endpoint.
 * Active ONLY on deployments where `LICENSE_ISSUER_PRIVATE_KEY` is configured in env
 * AND only accessible to authenticated `owner` users.
 */
export async function POST(request: Request) {
  const auth = await requireSession();
  if (!auth || auth.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const privateKey = await getEnv("LICENSE_ISSUER_PRIVATE_KEY");
  if (!privateKey) {
    return NextResponse.json(
      {
        error:
          "This instance is not configured as a License Issuer (missing LICENSE_ISSUER_PRIVATE_KEY).",
      },
      { status: 403 },
    );
  }

  try {
    const body = issueSchema.parse(await request.json());
    const key = generateLicenseKey("PRO");
    const token = await signPlatformLicense(
      {
        key,
        plan: "pro",
        email: body.email.trim().toLowerCase(),
        features: body.features as PlatformProFeature[],
        maxStores: body.maxStores,
        issuedAt: new Date().toISOString(),
        expiresAt: body.expiresAt,
      },
      privateKey,
    );

    return NextResponse.json({
      key,
      token,
      email: body.email.trim().toLowerCase(),
      maxStores: body.maxStores,
      expiresAt: body.expiresAt,
      features: body.features,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not issue license.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
