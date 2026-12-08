import { NextResponse } from "next/server";
import { checkDbHealth } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await checkDbHealth();
    return NextResponse.json({
      ok: true,
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
