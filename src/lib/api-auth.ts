import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { apiKeys } from "@/db/schema";
import { sha256Hex } from "./crypto";

export type ApiScope =
  | "products:read"
  | "products:write"
  | "orders:read"
  | "orders:write"
  | "customers:read"
  | "licenses:read"
  | "licenses:write"
  | "subscriptions:read"
  | "subscriptions:write";

export interface AuthenticatedApiKey {
  id: string;
  storeId: string;
  userId: string;
  scopes: string[];
}

export async function authenticateApiKey(
  request: Request,
  requiredScope?: ApiScope,
): Promise<AuthenticatedApiKey | null> {
  const auth = request.headers.get("authorization");
  if (!auth || !auth.toLowerCase().startsWith("bearer ")) return null;
  const rawKey = auth.slice(7).trim();
  if (!rawKey) return null;

  const keyHash = await sha256Hex(rawKey);
  const db = await getDb();
  const record = await db.query.apiKeys.findFirst({
    where: and(eq(apiKeys.keyHash, keyHash), isNull(apiKeys.revokedAt)),
  });
  if (!record) return null;

  if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) {
    return null;
  }

  let scopes: string[] = [];
  try {
    scopes = JSON.parse(record.scopesJson) as string[];
  } catch {
    scopes = [];
  }

  if (requiredScope && !scopes.includes("*") && !scopes.includes(requiredScope)) {
    return null;
  }

  await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date().toISOString() })
    .where(eq(apiKeys.id, record.id));

  return {
    id: record.id,
    storeId: record.storeId,
    userId: record.userId,
    scopes,
  };
}
