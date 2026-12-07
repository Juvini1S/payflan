import { NextResponse } from "next/server";
import packageJson from "../../../../package.json";
import { checkDbHealth } from "@/db";
import { getStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await checkDbHealth();
    const storage = await getStorage();
    return NextResponse.json({
      ok: true,
      app: packageJson.name,
      version: packageJson.version,
      database: db.mode,
      storage: storage.driver,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Health check failed",
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
