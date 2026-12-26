import { NextResponse } from "next/server";
import { z } from "zod";
import {
  clearPortalOtpCookie,
  createCustomerSessionCookie,
  getPortalOtpCookie,
  setPortalOtpCookie,
} from "@/lib/auth";
import { sha256Hex, timingSafeEqualHex } from "@/lib/crypto";
import { requireEnv } from "@/lib/env";
import { loadCustomerPortalData } from "@/lib/portal-data.service";
import {
  burnOtpHash,
  checkOtpHashAllowed,
  recordOtpHashFailure,
} from "@/lib/security";
import { resolveCustomDomainStore } from "@/lib/store-resolver";

const verifySchema = z.object({
  email: z.string().email(),
  code: z.string().regex(/^\d{6}$/, "Ingresa un código de 6 dígitos."),
});

const MAX_ATTEMPTS = 5;

export async function POST(request: Request) {
  try {
    const body = verifySchema.parse(await request.json());
    const email = body.email.trim().toLowerCase();
    const code = body.code.trim();

    const challenge = await getPortalOtpCookie();
    if (!challenge || challenge.email !== email) {
      return NextResponse.json(
        {
          error:
            "El código expiró o no corresponde a este correo. Solicita uno nuevo.",
        },
        { status: 401 },
      );
    }

    const serverState = checkOtpHashAllowed(challenge.codeHash, MAX_ATTEMPTS);
    if (!serverState.allowed || challenge.attempts >= MAX_ATTEMPTS) {
      await clearPortalOtpCookie();
      return NextResponse.json(
        {
          error:
            "Demasiados intentos fallidos o código ya utilizado. Solicita un nuevo código de acceso.",
        },
        { status: 429 },
      );
    }

    const authSecret = await requireEnv("AUTH_SECRET");
    const candidateHash = await sha256Hex(
      `${authSecret}:portal-otp:${email}:${code}`,
    );

    if (!timingSafeEqualHex(candidateHash, challenge.codeHash)) {
      const updated = recordOtpHashFailure(challenge.codeHash, MAX_ATTEMPTS);
      if (updated.burned) {
        await clearPortalOtpCookie();
      } else {
        await setPortalOtpCookie({
          ...challenge,
          attempts: Math.max(challenge.attempts + 1, updated.attempts),
        });
      }
      return NextResponse.json(
        {
          error: "Código incorrecto. Verifica los 6 dígitos e intenta de nuevo.",
        },
        { status: 401 },
      );
    }

    burnOtpHash(challenge.codeHash);
    await clearPortalOtpCookie();
    await createCustomerSessionCookie({
      customerId: challenge.customerId,
      storeId: challenge.storeId,
      email: challenge.email,
    });

    const customStore = await resolveCustomDomainStore(
      request.headers.get("host"),
    ).catch(() => null);

    const data = await loadCustomerPortalData({
      customerId: challenge.customerId,
      storeId: challenge.storeId,
      email: challenge.email,
      scopeToStoreId: customStore?.id ?? null,
    });

    return NextResponse.json({ ok: true, portal: data });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo verificar el código.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
