import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import {
  activatePlatformLicense,
  deactivatePlatformLicense,
  getPlatformLicenseStatus,
} from "@/lib/platform-license.service";

const activateSchema = z.object({
  licenseToken: z.string().min(10),
});

export async function GET() {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const license = await getPlatformLicenseStatus();
  if (auth.user.role !== "owner") {
    return NextResponse.json({
      license: {
        valid: license.valid,
        status: license.status,
        plan: license.plan,
        features: license.features,
        maxStores: license.maxStores,
      },
    });
  }
  return NextResponse.json({ license });
}

export async function POST(request: Request) {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (auth.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const body = activateSchema.parse(await request.json());
    const license = await activatePlatformLicense(body.licenseToken);
    return NextResponse.json({ license });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not activate license.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE() {
  const auth = await requireSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (auth.user.role !== "owner") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  await deactivatePlatformLicense();
  return NextResponse.json({
    license: { valid: false, status: "invalid", plan: "free", features: [], maxStores: 1 },
  });
}
