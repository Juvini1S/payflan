import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { gatewayConfigs, orders, products, storeDomains, stores } from "@/db/schema";
import { listAllGateways } from "@/gateways/catalog";
import { requireSession } from "@/lib/auth";
import { getPlatformLicenseStatus } from "@/lib/platform-license.service";
import { DashboardWorkspace } from "@/components/DashboardWorkspace";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const auth = await requireSession();
  if (!auth) {
    redirect("/login");
  }

  const db = await getDb();
  const userStores = await db.query.stores.findMany({
    where: eq(stores.ownerId, auth.user.id),
  });
  const activeStore = userStores[0] ?? null;

  const [storeProducts, storeOrders, storeGateways, domains, license] =
    await Promise.all([
      activeStore
        ? db.query.products.findMany({
            where: eq(products.storeId, activeStore.id),
            orderBy: [desc(products.createdAt)],
          })
        : Promise.resolve([]),
      activeStore
        ? db.query.orders.findMany({
            where: eq(orders.storeId, activeStore.id),
            orderBy: [desc(orders.createdAt)],
            limit: 50,
          })
        : Promise.resolve([]),
      activeStore
        ? db.query.gatewayConfigs.findMany({
            where: eq(gatewayConfigs.storeId, activeStore.id),
          })
        : Promise.resolve([]),
      activeStore
        ? db.query.storeDomains.findMany({
            where: eq(storeDomains.storeId, activeStore.id),
          })
        : Promise.resolve([]),
      getPlatformLicenseStatus(),
    ]);

  return (
    <DashboardWorkspace
      user={{ name: auth.user.name, email: auth.user.email }}
      stores={userStores}
      initialProducts={storeProducts}
      initialOrders={storeOrders}
      gatewayCatalog={listAllGateways()}
      configuredGateways={storeGateways.map((g) => ({
        id: g.id,
        provider: g.provider,
        mode: g.mode,
        enabled: g.enabled,
        displayName: g.displayName,
      }))}
      initialDomains={domains}
      initialLicense={license}
    />
  );
}
