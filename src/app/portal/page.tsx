import type { Metadata } from "next";
import { headers } from "next/headers";
import { CustomerPortalWorkspace } from "@/components/CustomerPortalWorkspace";
import { getCustomerSession } from "@/lib/auth";
import { BRAND_NAME } from "@/lib/brand";
import { isDemoMode } from "@/lib/demo-mode";
import { ensureDemoSeeded } from "@/lib/demo-seed.service";
import { getServerLocale } from "@/lib/i18n.server";
import {
  loadCustomerPortalData,
  type PortalDashboardData,
  type PortalStoreBranding,
} from "@/lib/portal-data.service";
import { resolveCustomDomainStore } from "@/lib/store-resolver";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  try {
    const reqHeaders = await headers();
    const customStore = await resolveCustomDomainStore(reqHeaders.get("host"));
    if (customStore) {
      return {
        title: `Portal de Clientes — ${customStore.name}`,
        description: `Consulta tus compras, descargas, licencias y suscripciones de ${customStore.name}.`,
      };
    }
  } catch {
    // Fall back to default metadata
  }
  return {
    title: `Portal de Clientes — ${BRAND_NAME}`,
    description:
      "Consulta tus compras confirmadas, descargas digitales, licencias y suscripciones 24/7.",
  };
}

export default async function CustomerPortalPage(props: {
  searchParams: Promise<{ email?: string; order?: string }>;
}) {
  const demoMode = isDemoMode();
  if (demoMode) {
    await ensureDemoSeeded();
  }

  const [search, reqHeaders, session, locale] = await Promise.all([
    props.searchParams,
    headers(),
    getCustomerSession().catch(() => null),
    getServerLocale(),
  ]);

  let customStoreBranding: PortalStoreBranding | null = null;
  try {
    const customStore = await resolveCustomDomainStore(reqHeaders.get("host"));
    if (customStore) {
      customStoreBranding = {
        id: customStore.id,
        name: customStore.name,
        slug: customStore.slug,
        logoUrl: customStore.logoUrl,
        primaryColor: customStore.primaryColor,
        supportEmail: customStore.supportEmail,
      };
    }
  } catch {
    customStoreBranding = null;
  }

  let initialPortal: PortalDashboardData | null = null;
  if (session) {
    try {
      // On a custom store domain, only reuse session if it belongs to this store
      if (!customStoreBranding || session.storeId === customStoreBranding.id) {
        initialPortal = await loadCustomerPortalData({
          customerId: session.customerId,
          storeId: session.storeId,
          email: session.email,
          scopeToStoreId: customStoreBranding?.id ?? null,
        });
      }
    } catch {
      initialPortal = null;
    }
  }

  return (
    <CustomerPortalWorkspace
      locale={locale}
      demoMode={demoMode}
      initialPortal={initialPortal}
      storeBranding={customStoreBranding}
      initialEmail={search.email?.trim().toLowerCase() || ""}
      initialOrder={search.order?.trim().toUpperCase() || ""}
    />
  );
}
