import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";
import { loadStorefrontData } from "@/lib/storefront.service";
import { StorefrontView } from "@/components/StorefrontView";

export const dynamic = "force-dynamic";

export default async function StoreBySlugPage(props: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await props.params;
  const db = await getDb();
  const store = await db.query.stores.findFirst({
    where: eq(stores.slug, slug.toLowerCase()),
  });
  if (!store) notFound();

  const data = await loadStorefrontData(store);
  return (
    <StorefrontView
      store={data.store}
      products={data.products}
      enabledGatewayNames={data.enabledGatewayNames}
      explicitStoreSlug={store.slug}
    />
  );
}
