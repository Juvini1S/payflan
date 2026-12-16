import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { generateLicenseKey } from "@/lib/crypto";
import { buildCsv } from "@/lib/csv";
import { getEnv } from "@/lib/env";
import {
  listIssuedProLicenses,
  recordIssuedProLicense,
} from "@/lib/issued-pro-licenses.service";
import {
  PLATFORM_PRO_FEATURES,
  signPlatformLicense,
  type PlatformProFeature,
} from "@/lib/platform-license";

const issueSchema = z.object({
  email: z.string().email(),
  holderName: z.string().trim().max(100).optional().default(""),
  note: z.string().trim().max(240).optional().default(""),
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
        "github_delivery",
      ]),
    )
    .min(1)
    .default([...PLATFORM_PRO_FEATURES]),
});

/**
 * List all issued PayFlan Pro tokens (manual + checkout) or export as CSV.
 * Restricted to authenticated `owner` users on instances with `LICENSE_ISSUER_PRIVATE_KEY`.
 */
export async function GET(request: Request) {
  const auth = await requireSession();
  if (!auth || auth.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const privateKey = await getEnv("LICENSE_ISSUER_PRIVATE_KEY");
  if (!privateKey) {
    return NextResponse.json(
      { error: "This instance is not configured as a License Issuer." },
      { status: 403 },
    );
  }

  const url = new URL(request.url);
  const query = url.searchParams.get("q") || "";
  const format = url.searchParams.get("format") || "json";

  const licenses = await listIssuedProLicenses({
    query,
    limit: format === "csv" ? 500 : 100,
  });

  if (format === "csv") {
    const csv = buildCsv(
      [
        "ID",
        "Clave",
        "Correo",
        "Nombre",
        "Origen",
        "Orden",
        "Nota",
        "Max Tiendas",
        "Expira",
        "Emitida",
        "Token",
      ],
      licenses.map((l) => [
        l.id,
        l.licenseKey,
        l.holderEmail,
        l.holderName,
        l.source,
        l.orderId || "",
        l.note,
        l.maxStores === null ? "Ilimitadas" : String(l.maxStores),
        l.expiresAt || "Vitalicia",
        l.createdAt,
        l.token,
      ]),
    );
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="payflan-pro-licenses-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  return NextResponse.json({ licenses });
}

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
    const key = generateLicenseKey("PROFLAN");
    const email = body.email.trim().toLowerCase();
    const issuedAt = new Date().toISOString();

    const token = await signPlatformLicense(
      {
        key,
        plan: "pro",
        email,
        features: body.features as PlatformProFeature[],
        maxStores: body.maxStores,
        issuedAt,
        expiresAt: body.expiresAt,
      },
      privateKey,
    );

    await recordIssuedProLicense({
      licenseKey: key,
      holderEmail: email,
      holderName: body.holderName,
      note: body.note,
      source: "manual",
      orderId: null,
      token,
      maxStores: body.maxStores,
      features: body.features,
      expiresAt: body.expiresAt,
      issuedAt,
    });

    return NextResponse.json({
      key,
      token,
      email,
      holderName: body.holderName,
      note: body.note,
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
