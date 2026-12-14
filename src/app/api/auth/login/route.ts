import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { createSessionCookie, verifyPassword } from "@/lib/auth";
import { getClientIp } from "@/lib/security";
import { recordSecurityEvent } from "@/lib/security-events.service";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(128),
});

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  try {
    const body = loginSchema.parse(await request.json());
    const db = await getDb();
    const email = body.email.trim().toLowerCase();

    const user = await db.query.users.findFirst({
      where: eq(users.email, email),
    });
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      void recordSecurityEvent({
        event: "login_failed",
        ip: clientIp,
        path: "/api/auth/login",
        detail: "Invalid credentials",
      });
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 },
      );
    }

    await createSessionCookie({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    void recordSecurityEvent({
      event: "login_succeeded",
      ip: clientIp,
      path: "/api/auth/login",
      meta: { userId: user.id },
    });

    return NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
  } catch {
    return NextResponse.json(
      { error: "Correo o contraseña con formato inválido." },
      { status: 400 },
    );
  }
}
