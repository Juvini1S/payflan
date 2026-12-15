import "server-only";

import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getAppUrl, requireEnv } from "./env";

const SESSION_COOKIE = "payments_session";
const CUSTOMER_COOKIE = "payments_customer_session";
const PORTAL_OTP_COOKIE = "payflan_portal_otp";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const PORTAL_OTP_TTL_SECONDS = 60 * 15;

export interface SessionPayload {
  userId: string;
  email: string;
  role: string;
}

export interface CustomerSessionPayload {
  customerId: string;
  storeId: string;
  email: string;
}

async function getJwtKey(): Promise<Uint8Array> {
  const secret = await requireEnv("AUTH_SECRET");
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createSessionCookie(payload: SessionPayload): Promise<void> {
  const token = await new SignJWT({
    email: payload.email,
    role: payload.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(await getJwtKey());

  const cookieStore = await cookies();
  const isHttps = (await getAppUrl()).startsWith("https://");
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function getSession(): Promise<SessionPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, await getJwtKey());
    if (!payload.sub || typeof payload.email !== "string") return null;
    return {
      userId: payload.sub,
      email: payload.email,
      role: typeof payload.role === "string" ? payload.role : "owner",
    };
  } catch {
    return null;
  }
}

export async function requireSession() {
  const session = await getSession();
  if (!session) return null;
  const db = await getDb();
  const user = await db.query.users.findFirst({
    where: eq(users.id, session.userId),
  });
  if (!user) return null;
  return { session, user };
}

export async function createCustomerSessionCookie(
  payload: CustomerSessionPayload,
): Promise<void> {
  const token = await new SignJWT({
    storeId: payload.storeId,
    email: payload.email,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.customerId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(await getJwtKey());

  const cookieStore = await cookies();
  const isHttps = (await getAppUrl()).startsWith("https://");
  cookieStore.set(CUSTOMER_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearCustomerSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(CUSTOMER_COOKIE);
}

export interface PortalOtpChallenge {
  email: string;
  storeId: string;
  customerId: string;
  codeHash: string;
  attempts: number;
}

export async function setPortalOtpCookie(
  challenge: PortalOtpChallenge,
): Promise<void> {
  const token = await new SignJWT({
    email: challenge.email,
    storeId: challenge.storeId,
    customerId: challenge.customerId,
    codeHash: challenge.codeHash,
    attempts: challenge.attempts,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("portal-otp")
    .setIssuedAt()
    .setExpirationTime(`${PORTAL_OTP_TTL_SECONDS}s`)
    .sign(await getJwtKey());

  const cookieStore = await cookies();
  const isHttps = (await getAppUrl()).startsWith("https://");
  cookieStore.set(PORTAL_OTP_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: PORTAL_OTP_TTL_SECONDS,
  });
}

export async function getPortalOtpCookie(): Promise<PortalOtpChallenge | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(PORTAL_OTP_COOKIE)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, await getJwtKey());
    if (
      payload.sub !== "portal-otp" ||
      typeof payload.email !== "string" ||
      typeof payload.storeId !== "string" ||
      typeof payload.customerId !== "string" ||
      typeof payload.codeHash !== "string"
    ) {
      return null;
    }
    return {
      email: payload.email,
      storeId: payload.storeId,
      customerId: payload.customerId,
      codeHash: payload.codeHash,
      attempts: typeof payload.attempts === "number" ? payload.attempts : 0,
    };
  } catch {
    return null;
  }
}

export async function clearPortalOtpCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(PORTAL_OTP_COOKIE);
}

export async function getCustomerSession(): Promise<CustomerSessionPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(CUSTOMER_COOKIE)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, await getJwtKey());
    if (
      !payload.sub ||
      typeof payload.storeId !== "string" ||
      typeof payload.email !== "string"
    ) {
      return null;
    }
    return {
      customerId: payload.sub,
      storeId: payload.storeId,
      email: payload.email,
    };
  } catch {
    return null;
  }
}
