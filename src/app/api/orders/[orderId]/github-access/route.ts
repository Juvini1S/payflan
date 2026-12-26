import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { orders, products } from "@/db/schema";
import {
  inviteGitHubCollaborator,
  normalizeGitHubUsername,
} from "@/lib/github-delivery.service";
import { hasPlatformProFeature } from "@/lib/platform-license.service";

const claimSchema = z.object({
  username: z.string().min(1).max(60),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const canGitHub = await hasPlatformProFeature("github_delivery").catch(
      () => false,
    );
    if (!canGitHub) {
      return NextResponse.json(
        { error: "La entrega de repositorios GitHub requiere PayFlan Pro." },
        { status: 403 },
      );
    }

    const { orderId } = await context.params;
    const body = claimSchema.parse(await request.json());
    const cleanUser = normalizeGitHubUsername(body.username);
    if (!cleanUser) {
      return NextResponse.json(
        { error: "Ingresa un usuario válido de GitHub (sin espacios ni URL)." },
        { status: 400 },
      );
    }

    const db = await getDb();
    const order = await db.query.orders.findFirst({
      where: eq(orders.id, orderId),
    });
    if (!order || order.status !== "paid") {
      return NextResponse.json(
        { error: "Esta orden no tiene un pago confirmado." },
        { status: 404 },
      );
    }

    const product = await db.query.products.findFirst({
      where: eq(products.id, order.productId),
    });
    if (!product?.githubRepo) {
      return NextResponse.json(
        { error: "Este producto no incluye acceso a un repositorio de GitHub." },
        { status: 400 },
      );
    }

    // Enforce 1 unique GitHub username per paid order (idempotent re-send allowed for same user)
    let meta: Record<string, unknown> = {};
    try {
      meta = JSON.parse(order.customDataJson || "{}") as Record<string, unknown>;
    } catch {
      meta = {};
    }
    const existingGrantedUser =
      typeof meta.github_username === "string"
        ? meta.github_username.trim()
        : "";
    if (
      existingGrantedUser &&
      existingGrantedUser.toLowerCase() !== cleanUser.toLowerCase()
    ) {
      return NextResponse.json(
        {
          error: `El acceso a este repositorio ya fue otorgado a @${existingGrantedUser} para esta orden.`,
        },
        { status: 409 },
      );
    }

    const result = await inviteGitHubCollaborator({
      repo: product.githubRepo,
      username: cleanUser,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.message },
        { status: result.status >= 400 && result.status < 600 ? result.status : 400 },
      );
    }

    // Record granted GitHub username on the order metadata
    meta.github_username = cleanUser;
    meta.github_repo = product.githubRepo;
    meta.github_invited_at = new Date().toISOString();

    await db
      .update(orders)
      .set({
        customDataJson: JSON.stringify(meta),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(orders.id, order.id));

    return NextResponse.json({
      ok: true,
      username: cleanUser,
      repo: product.githubRepo,
      message: result.message,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "No se pudo enviar la invitación de GitHub.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
