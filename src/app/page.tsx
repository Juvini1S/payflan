import type { Metadata } from "next";
import { headers } from "next/headers";
import { listAllGateways } from "@/gateways/catalog";
import { requireSession } from "@/lib/auth";
import { resolveCustomDomainStore } from "@/lib/store-resolver";
import { loadStorefrontData } from "@/lib/storefront.service";
import { StorefrontView } from "@/components/StorefrontView";
import { PaymentsLanding } from "@/components/PaymentsLanding";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  try {
    const reqHeaders = await headers();
    const customStore = await resolveCustomDomainStore(reqHeaders.get("host"));
    if (customStore) {
      return {
        title: `${customStore.name} — Tienda oficial`,
        description:
          customStore.description ||
          `Tienda oficial de ${customStore.name} con entrega digital inmediata.`,
      };
    }
  } catch {
    // Fall back to default platform metadata
  }
  return {
    title: "Payments — Pasarela de pagos y comercio digital self-hosted",
    description:
      "Conecta tus pasarelas de pago, vende software, licencias y suscripciones directo desde tu servidor sin comisiones intermedias.",
  };
}

export default async function HomePage() {
  const reqHeaders = await headers();
  let customDomainStore = null;
  try {
    customDomainStore = await resolveCustomDomainStore(reqHeaders.get("host"));
  } catch {
    customDomainStore = null;
  }

  // If accessed through a verified store custom domain, render that store's Storefront directly
  if (customDomainStore) {
    const [data, auth] = await Promise.all([
      loadStorefrontData(customDomainStore),
      requireSession().catch(() => null),
    ]);
    return (
      <StorefrontView
        store={data.store}
        products={data.products}
        enabledGatewayNames={data.enabledGatewayNames}
        isOwner={Boolean(auth && auth.user.id === customDomainStore.ownerId)}
      />
    );
  }

  const auth = await requireSession().catch(() => null);
  const gateways = listAllGateways();

  return <PaymentsLanding isLoggedIn={Boolean(auth)} gateways={gateways} />;
}
