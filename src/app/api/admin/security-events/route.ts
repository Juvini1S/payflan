import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { hasPlatformProFeature } from "@/lib/platform-license.service";
import {
  clearSecurityEvents,
  getSecurityEventsSummary,
  listSecurityEvents,
  type SecuritySeverity,
} from "@/lib/security-events.service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireSession();
  if (!auth || auth.user.role !== "owner") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [proEnabled, summary] = await Promise.all([
    hasPlatformProFeature("security_audit"),
    getSecurityEventsSummary(),
  ]);

  if (!proEnabled) {
    return NextResponse.json({
      proEnabled: false,
      summary,
      events: [],
    });
  }

  const url = new URL(request.url);
  const severityParam = url.searchParams.get("severity") || "";
  const severity = ["info", "warning", "critical"].includes(severityParam)
    ? (severityParam as SecuritySeverity)
    : undefined;
  const event = url.searchParams.get("event") || undefined;
  const limit = Number(url.searchParams.get("limit") || 100);

  const events = await listSecurityEvents({ severity, event, limit });
  return NextResponse.json({
    proEnabled: true,
    summary,
    events,
  });
}

export async function DELETE() {
  const auth = await requireSession();
  if (!auth || auth.user.role !== "owner") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const proEnabled = await hasPlatformProFeature("security_audit");
  if (!proEnabled) {
    return NextResponse.json(
      { error: "Esta función requiere una licencia activa de Payments Pro." },
      { status: 403 },
    );
  }

  await clearSecurityEvents();
  return NextResponse.json({ ok: true });
}
