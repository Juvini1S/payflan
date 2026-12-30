"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { GatewayMetadata } from "@/gateways/types";
import type { VerifiedLicenseResult } from "@/lib/platform-license";
import { formatMoney } from "@/lib/pricing";
import {
  detectDefaultFeeRegion,
  FEE_REGION_OPTIONS,
  getGatewayFeePreset,
  type FeeRegionId,
} from "@/lib/gateway-fee-presets";
import type {
  WebhookCatalogProvider,
  WebhookProductPreset,
} from "@/lib/webhook-presets";
import { SalesChart } from "./SalesChart";
import { ThemeToggle } from "./ThemeToggle";
import {
  PLATFORM_PRO_FEATURE_LABELS,
  PLATFORM_PRO_FEATURES,
} from "@/lib/platform-license";
import { CustomSelect } from "./CustomSelect";
import { BrandLogo } from "./BrandLogo";
import { LanguageToggle } from "./LanguageToggle";
import type { AppLocale } from "@/lib/i18n";
import { IssuedProLedgerPanel } from "./IssuedProLedgerPanel";
import { SecurityAuditPanel } from "./SecurityAuditPanel";
import { StoreProSettingsPanel } from "./StoreProSettingsPanel";
import { CustomersPanel, type CrmCustomerRow } from "./CustomersPanel";
import { ReviewsModerationPanel } from "./ReviewsModerationPanel";
import { OrderDetailDrawer, type DrawerOrderData } from "./OrderDetailDrawer";
import {
  SetupChecklistPanel,
  type SetupChecklistStep,
  type SetupRuntimeDiagnostic,
} from "./SetupChecklistPanel";
import { SetupWizard } from "./SetupWizard";

interface StoreItem {
  id: string;
  slug: string;
  name: string;
  storeType?: string;
  description: string;
  logoUrl: string | null;
  primaryColor: string;
  defaultCurrency: string;
  supportEmail: string | null;
  whatsappNumber?: string | null;
  whatsappGreeting?: string | null;
  licenseApiUrl: string | null;
  allowedRedirectDomainsJson: string;
  currencyRatesJson: string;
  telegramChatId: string | null;
  telegramAlertsEnabled: boolean;
  hasTelegramBotToken: boolean;
  whiteLabelEnabled: boolean;
  hasDiscordWebhook: boolean;
  hasSlackWebhook: boolean;
  emailCustomizationJson: string;
  applePayDomainAssociation: string | null;
  metaPixelId?: string | null;
  ga4MeasurementId?: string | null;
  tiktokPixelId?: string | null;
  abandonedRecoveryEnabled?: boolean;
  collectTaxId?: boolean;
  freeShippingThresholdCents?: number | null;
  isDefault: boolean;
}

interface VariantItem {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  currency: string;
  billingInterval?: string | null;
}

interface FileItem {
  id: string;
  filename: string;
  sizeBytes: number;
  mimeType: string;
}

interface ProductItem {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  coverUrl: string | null;
  deliveryContent: string;
  deliveryType?: string;
  stockQuantity?: number | null;
  shippingCents?: number;
  githubRepo?: string | null;
  pricingModel: string;
  basePriceCents: number;
  compareAtPriceCents?: number | null;
  currency: string;
  status: string;
  licenseEnabled: boolean;
  licensePrefix: string;
  licenseFormat: string;
  externalProductId: string | null;
  licensePlan: string | null;
  baseSeatLimit: number | null;
  allowExtraSeats: boolean;
  maxExtraSeats: number | null;
  extraSeatPriceCents: number;
  extraSeatLabel: string;
  orderBumpProductId?: string | null;
  orderBumpPriceCents?: number | null;
  orderBumpHeadline?: string | null;
  orderBumpDescription?: string | null;
  variants: VariantItem[];
  files: FileItem[];
}

interface OrderItem {
  id: string;
  productId?: string;
  orderNumber: string;
  customerEmail: string;
  customerName?: string;
  gatewayProvider: string;
  gatewayMode?: string;
  status: string;
  totalCents: number;
  refundedCents: number;
  currency: string;
  proofReference: string | null;
  proofFileKey?: string | null;
  quantity?: number;
  shippingCents?: number;
  shippingAddressJson?: string | null;
  shippingStatus?: string | null;
  trackingCarrier?: string | null;
  trackingNumber?: string | null;
  customDataJson?: string;
  createdAt: string;
}

interface CouponItem {
  id: string;
  code: string;
  type: string;
  value: number;
  currency: string | null;
  maxUses: number | null;
  usedCount: number;
  active: boolean;
}

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  createdAt: string;
}

interface WebhookItem {
  id: string;
  name: string;
  url: string;
  events: string[];
  active: boolean;
  createdAt: string;
}

interface DeliveryItem {
  id: string;
  eventType: string;
  statusCode: number | null;
  responseBody?: string | null;
  attemptCount: number;
  deliveredAt: string | null;
  createdAt: string;
}

interface ConfiguredGatewayItem {
  id: string;
  provider: string;
  mode: string;
  enabled: boolean;
  displayName: string;
  feePercent?: number;
  feeFixedCents?: number;
}

interface DomainItem {
  id: string;
  hostname: string;
  verificationToken: string;
  verifiedAt: string | null;
}

interface LicenseItem {
  id: string;
  licenseKey: string;
  status: string;
  seatLimit: number | null;
  expiresAt: string | null;
  createdAt: string;
  productId: string;
  productName: string;
  licensePlan: string | null;
  externalProductId: string | null;
  customerEmail: string;
  customerName: string;
  orderNumber: string;
  activeInstances: number;
}

type DashboardTab =
  | "orders"
  | "products"
  | "customers"
  | "licenses"
  | "coupons"
  | "gateways"
  | "developers"
  | "settings"
  | "security"
  | "setup"
  | "pro";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DashboardWorkspace(props: {
  locale?: AppLocale;
  demoMode?: boolean;
  user: { name: string; email: string };
  appUrl: string;
  defaultExternalLicenseApiUrl?: string;
  activeStoreId: string;
  initialTab?: string;
  stores: StoreItem[];
  initialProducts: ProductItem[];
  initialOrders: OrderItem[];
  initialLicenses: LicenseItem[];
  initialCoupons: CouponItem[];
  initialApiKeys: ApiKeyItem[];
  initialWebhooks: WebhookItem[];
  initialDeliveries: DeliveryItem[];
  gatewayCatalog: GatewayMetadata[];
  configuredGateways: ConfiguredGatewayItem[];
  initialDomains: DomainItem[];
  initialLicense: VerifiedLicenseResult;
  isLicenseIssuer: boolean;
  webhookCatalogProviders: WebhookCatalogProvider[];
  crmCustomers?: CrmCustomerRow[];
  activeMrrCents?: number;
  setupDiagnostics?: SetupRuntimeDiagnostic[];
  multiStoreSummary?: {
    storeCount: number;
    totalPaidOrders: number;
    netByCurrency: Record<
      string,
      { grossCents: number; feeCents: number; netCents: number }
    >;
    perStore: Array<{
      id: string;
      name: string;
      slug: string;
      paidOrders: number;
      netByCurrency: Record<string, number>;
    }>;
  } | null;
}) {
  const isEs = props.locale === "es";
  const router = useRouter();
  const validTabs: DashboardTab[] = [
    "orders",
    "products",
    "customers",
    "licenses",
    "coupons",
    "gateways",
    "developers",
    "settings",
    "security",
    "setup",
    "pro",
  ];
  const initialTab = validTabs.includes(props.initialTab as DashboardTab)
    ? (props.initialTab as DashboardTab)
    : "orders";
  const [tab, setTab] = useState<DashboardTab>(initialTab);
  const selectedStoreId = props.activeStoreId;
  const activeStore =
    props.stores.find((s) => s.id === selectedStoreId) ?? props.stores[0];

  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 6000);
    return () => clearTimeout(timer);
  }, [feedback]);
  const [retryingDeliveryId, setRetryingDeliveryId] = useState<string | null>(
    null,
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [storeGroupOpen, setStoreGroupOpen] = useState(true);
  const [platformGroupOpen, setPlatformGroupOpen] = useState(true);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [storeMenuOpen, setStoreMenuOpen] = useState(false);

  // Create Product form
  const [prodName, setProdName] = useState("");
  const [prodIsPhysical, setProdIsPhysical] = useState(
    () => activeStore?.storeType === "physical",
  );
  const [prodStock, setProdStock] = useState("");
  const [prodShipping, setProdShipping] = useState("");
  const [editIsPhysical, setEditIsPhysical] = useState(false);
  const [editStock, setEditStock] = useState("");
  const [editShipping, setEditShipping] = useState("");
  const [storeTypeEdit, setStoreTypeEdit] = useState<
    "digital" | "physical" | "hybrid"
  >(() =>
    activeStore?.storeType === "physical" || activeStore?.storeType === "hybrid"
      ? activeStore.storeType
      : "digital",
  );
  const [prodSlug, setProdSlug] = useState("");
  const [prodCategory, setProdCategory] = useState(() =>
    activeStore?.storeType === "physical" ? "" : "Software",
  );
  const [prodDescription, setProdDescription] = useState("");
  const [prodCoverUrl, setProdCoverUrl] = useState("");
  const [prodCoverFile, setProdCoverFile] = useState<File | null>(null);
  const [prodCoverPreview, setProdCoverPreview] = useState("");
  const [uploadingCover, setUploadingCover] = useState(false);
  const [prodDeliveryContent, setProdDeliveryContent] = useState("");
  const [prodPrice, setProdPrice] = useState(() =>
    activeStore?.storeType === "physical" ? "" : "99.00",
  );
  const [prodCurrency, setProdCurrency] = useState(
    activeStore?.defaultCurrency ?? "GTQ",
  );
  const [prodModel, setProdModel] = useState<
    "one_time" | "subscription" | "pwyw"
  >("one_time");
  const [prodLicense, setProdLicense] = useState(true);
  const [prodLicensePrefix, setProdLicensePrefix] = useState("PAY");
  const [prodLicenseFormat, setProdLicenseFormat] = useState<"key" | "ed25519_pro">("key");
  const [prodExternalId, setProdExternalId] = useState("");
  const [prodLicensePlan, setProdLicensePlan] = useState("");
  const [prodSeatLimit, setProdSeatLimit] = useState("");
  const [prodAllowExtraSeats, setProdAllowExtraSeats] = useState(false);
  const [prodMaxExtraSeats, setProdMaxExtraSeats] = useState("");
  const [prodExtraSeatPrice, setProdExtraSeatPrice] = useState("1.50");
  const [prodExtraSeatLabel, setProdExtraSeatLabel] = useState("Cuentas extra");

  // Manage existing product (edit / variants / files)
  const [managingProductId, setManagingProductId] = useState<string | null>(
    null,
  );
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCoverUrl, setEditCoverUrl] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editCompareAtPrice, setEditCompareAtPrice] = useState("");
  const [editDeliveryContent, setEditDeliveryContent] = useState("");
  const [editGithubRepo, setEditGithubRepo] = useState("");
  const [selectedDrawerOrderId, setSelectedDrawerOrderId] = useState<string | null>(
    null,
  );
  const [setupWizardOpen, setSetupWizardOpen] = useState(false);
  const [wizardBannerDismissed, setWizardBannerDismissed] = useState(false);
  const [embedModalProduct, setEmbedModalProduct] = useState<ProductItem | null>(
    null,
  );
  const [embedCopied, setEmbedCopied] = useState(false);
  const [editLicensePrefix, setEditLicensePrefix] = useState("PAY");
  const [editLicenseFormat, setEditLicenseFormat] = useState<"key" | "ed25519_pro">("key");
  const [editExternalId, setEditExternalId] = useState("");
  const [editLicensePlan, setEditLicensePlan] = useState("");
  const [editSeatLimit, setEditSeatLimit] = useState("");
  const [editAllowExtraSeats, setEditAllowExtraSeats] = useState(false);
  const [editMaxExtraSeats, setEditMaxExtraSeats] = useState("");
  const [editExtraSeatPrice, setEditExtraSeatPrice] = useState("0.00");
  const [editExtraSeatLabel, setEditExtraSeatLabel] = useState("Cuentas extra");
  const [editBumpProductId, setEditBumpProductId] = useState("");
  const [editBumpPrice, setEditBumpPrice] = useState("");
  const [editBumpHeadline, setEditBumpHeadline] = useState("");
  const [editBumpDescription, setEditBumpDescription] = useState("");
  const [variantName, setVariantName] = useState("");
  const [variantPrice, setVariantPrice] = useState("149.00");
  const [variantInterval, setVariantInterval] = useState<
    "month" | "year" | "one_time"
  >("month");
  const [installingCatalogId, setInstallingCatalogId] = useState<string | null>(
    null,
  );
  const [uploadingFile, setUploadingFile] = useState(false);

  // Coupons form
  const [couponCode, setCouponCode] = useState("");
  const [couponType, setCouponType] = useState<"percent" | "fixed">("percent");
  const [couponValue, setCouponValue] = useState("20");
  const [couponMaxUses, setCouponMaxUses] = useState("");

  // Gateway form
  const [gwProvider, setGwProvider] = useState("recurrente");
  const [gwMode, setGwMode] = useState<"sandbox" | "live">("sandbox");
  const [gwCredentials, setGwCredentials] = useState<Record<string, string>>(
    {},
  );
  const [gwFeePercent, setGwFeePercent] = useState("");
  const [gwFeeFixed, setGwFeeFixed] = useState("");
  const [feeRegion, setFeeRegion] = useState<FeeRegionId>(() =>
    detectDefaultFeeRegion(
      activeStore?.defaultCurrency,
      typeof Intl !== "undefined"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : undefined,
    ),
  );
  const [editingFeeGwId, setEditingFeeGwId] = useState<string | null>(null);
  const [editFeePct, setEditFeePct] = useState("");
  const [editFeeFixed, setEditFeeFixed] = useState("");
  const [savingFeeGwId, setSavingFeeGwId] = useState<string | null>(null);
  const [gwBankJson, setGwBankJson] = useState(
    JSON.stringify(
      [
        {
          bankName: "Banco Industrial",
          accountType: "Monetaria",
          accountNumber: "000-000000-0",
          accountHolder: "Mi Empresa S.A.",
          currency: "GTQ",
        },
      ],
      null,
      2,
    ),
  );

  // Developer tools forms
  const [apiKeyName, setApiKeyName] = useState("");
  const [createdRawKey, setCreatedRawKey] = useState("");
  const [webhookName, setWebhookName] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [editingWebhookId, setEditingWebhookId] = useState<string | null>(null);
  const [editingWebhookName, setEditingWebhookName] = useState("");
  const [createdWebhookSecret, setCreatedWebhookSecret] = useState("");

  // Pro forms
  const [licenseToken, setLicenseToken] = useState("");
  const [newStoreName, setNewStoreName] = useState("");
  const [newStoreSlug, setNewStoreSlug] = useState("");
  const [newDomain, setNewDomain] = useState("");
  // Vendor Pro Issuer form
  const [issueEmail, setIssueEmail] = useState("");
  const [issueMaxStores, setIssueMaxStores] = useState("");
  const [issuedProToken, setIssuedProToken] = useState("");

  // Product Licenses tab state
  const [licSearch, setLicSearch] = useState("");
  const [licStatusFilter, setLicStatusFilter] = useState<"all" | "active" | "revoked">("all");
  const [manualLicProductId, setManualLicProductId] = useState(
    props.initialProducts[0]?.id ?? "",
  );
  const [manualLicEmail, setManualLicEmail] = useState("");
  const [manualLicSeats, setManualLicSeats] = useState("");
  const [manualLicExpires, setManualLicExpires] = useState("");
  const [manualLicNotes, setManualLicNotes] = useState("");
  const [createdManualKey, setCreatedManualKey] = useState("");
  const [editingLicId, setEditingLicId] = useState<string | null>(null);
  const [editLicSeats, setEditLicSeats] = useState("");
  const [editLicExpires, setEditLicExpires] = useState("");

  // Store Settings form
  const [storeNameEdit, setStoreNameEdit] = useState(activeStore?.name ?? "");
  const [storeSlugEdit, setStoreSlugEdit] = useState(activeStore?.slug ?? "");
  const [storeDescEdit, setStoreDescEdit] = useState(
    activeStore?.description ?? "",
  );
  const [storeLogoEdit, setStoreLogoEdit] = useState(
    activeStore?.logoUrl ?? "",
  );
  const [storeColorEdit, setStoreColorEdit] = useState(
    activeStore?.primaryColor ?? "#0f766e",
  );
  const [storeCurrencyEdit, setStoreCurrencyEdit] = useState(
    activeStore?.defaultCurrency ?? "GTQ",
  );
  const [storeSupportEdit, setStoreSupportEdit] = useState(
    activeStore?.supportEmail ?? "",
  );
  const [storeWhatsAppEdit, setStoreWhatsAppEdit] = useState(
    activeStore?.whatsappNumber ?? "",
  );
  const [storeWhatsAppGreetingEdit, setStoreWhatsAppGreetingEdit] = useState(
    activeStore?.whatsappGreeting ?? "",
  );
  const [storeLicenseApiEdit, setStoreLicenseApiEdit] = useState(
    activeStore?.licenseApiUrl ?? "",
  );
  const [storeApplePayEdit, setStoreApplePayEdit] = useState(
    activeStore?.applePayDomainAssociation ?? "",
  );
  const [storeMetaPixelEdit, setStoreMetaPixelEdit] = useState(
    activeStore?.metaPixelId ?? "",
  );
  const [storeGa4Edit, setStoreGa4Edit] = useState(
    activeStore?.ga4MeasurementId ?? "",
  );
  const [storeTiktokPixelEdit, setStoreTiktokPixelEdit] = useState(
    activeStore?.tiktokPixelId ?? "",
  );
  const [storeAbandonedRecoveryEdit, setStoreAbandonedRecoveryEdit] = useState(
    Boolean(activeStore?.abandonedRecoveryEnabled),
  );
  const [storeCollectTaxIdEdit, setStoreCollectTaxIdEdit] = useState(
    Boolean(activeStore?.collectTaxId),
  );
  const [storeFreeShipThresholdEdit, setStoreFreeShipThresholdEdit] = useState(
    activeStore?.freeShippingThresholdCents &&
      activeStore.freeShippingThresholdCents > 0
      ? (activeStore.freeShippingThresholdCents / 100).toFixed(2)
      : "",
  );
  const [runningAbandonedRecovery, setRunningAbandonedRecovery] =
    useState(false);
  const [storeDomainsAllowlist, setStoreDomainsAllowlist] = useState(() => {
    try {
      const parsed = JSON.parse(
        activeStore?.allowedRedirectDomainsJson || "[]",
      ) as string[];
      return parsed.join(", ");
    } catch {
      return "";
    }
  });
  const [storeCurrencyRatesText, setStoreCurrencyRatesText] = useState(() => {
    try {
      const parsed = JSON.parse(
        activeStore?.currencyRatesJson || "{}",
      ) as Record<string, number>;
      return Object.entries(parsed)
        .map(([k, v]) => `${k}=${v}`)
        .join(", ");
    } catch {
      return "";
    }
  });
  const [storeTgEnabled, setStoreTgEnabled] = useState(
    Boolean(activeStore?.telegramAlertsEnabled),
  );
  const [storeTgToken, setStoreTgToken] = useState("");
  const [storeTgChatId, setStoreTgChatId] = useState(
    activeStore?.telegramChatId ?? "",
  );
  const [testingTg, setTestingTg] = useState(false);
  const [clearingTgToken, setClearingTgToken] = useState(false);
  const [runningBackup, setRunningBackup] = useState(false);
  const [runningReminders, setRunningReminders] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  // Dashboard Orders & Analytics customization preferences
  const [showCustomize, setShowCustomize] = useState(false);
  const [dashPrefs, setDashPrefs] = useState(() => {
    const defaults = { kpis: true, chart: true, ordersTable: true };
    if (typeof window === "undefined") return defaults;
    try {
      const saved = window.localStorage.getItem(
        `payments_dash_prefs_${selectedStoreId}`,
      );
      return saved ? { ...defaults, ...(JSON.parse(saved) as Partial<typeof defaults>) } : defaults;
    } catch {
      return defaults;
    }
  });

  function toggleDashPref(key: "kpis" | "chart" | "ordersTable") {
    setDashPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            `payments_dash_prefs_${selectedStoreId}`,
            JSON.stringify(next),
          );
        } catch {
          // ignore storage quota errors
        }
      }
      return next;
    });
  }

  async function handleUploadLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setError("");
    setFeedback("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/stores/${selectedStoreId}/logo`, {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as { error?: string; logoUrl?: string };
      if (!res.ok || !data.logoUrl) {
        throw new Error(data.error || "No se pudo subir el logo.");
      }
      setStoreLogoEdit(data.logoUrl);
      setFeedback("Logo subido y actualizado.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error subiendo logo.");
    } finally {
      setUploadingLogo(false);
      e.target.value = "";
    }
  }

  async function handleDeleteLogo() {
    setError("");
    setFeedback("");
    const res = await fetch(`/api/stores/${selectedStoreId}/logo`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError("No se pudo quitar el logo.");
      return;
    }
    setStoreLogoEdit("");
    setFeedback("Logo eliminado.");
    router.refresh();
  }

  const activeGatewayMeta = props.gatewayCatalog.find(
    (g) => g.id === gwProvider,
  );
  const managingProduct =
    props.initialProducts.find((p) => p.id === managingProductId) ?? null;

  // Analytics summary
  const paidOrders = props.initialOrders.filter((o) => o.status === "paid");
  const pendingReviewOrders = props.initialOrders.filter(
    (o) => o.status === "awaiting_verification",
  );
  const revenueByCurrency = paidOrders.reduce<
    Record<string, { grossCents: number; feeCents: number; netCents: number }>
  >((acc, o) => {
    const cur = o.currency.toUpperCase();
    const gross = Math.max(0, o.totalCents - o.refundedCents);
    let fee = 0;
    if (o.customDataJson) {
      try {
        const parsed = JSON.parse(o.customDataJson) as Record<string, unknown>;
        const rawFee = Number(parsed?.gateway_fee_cents ?? 0);
        if (Number.isFinite(rawFee) && rawFee > 0) {
          fee = Math.min(gross, Math.round(rawFee));
        }
      } catch {
        fee = 0;
      }
    }
    const prev = acc[cur] ?? { grossCents: 0, feeCents: 0, netCents: 0 };
    acc[cur] = {
      grossCents: prev.grossCents + gross,
      feeCents: prev.feeCents + fee,
      netCents: prev.netCents + Math.max(0, gross - fee),
    };
    return acc;
  }, {});
  const revenueByGateway = paidOrders.reduce<Record<string, number>>(
    (acc, o) => {
      acc[o.gatewayProvider] = (acc[o.gatewayProvider] || 0) + 1;
      return acc;
    },
    {},
  );

  function openManageProduct(p: ProductItem) {
    setManagingProductId(p.id);
    setEditName(p.name);
    setEditCategory(p.category || "general");
    setEditDescription(p.description);
    setEditCoverUrl(p.coverUrl ?? "");
    setEditPrice((p.basePriceCents / 100).toFixed(2));
    setEditCompareAtPrice(
      p.compareAtPriceCents && p.compareAtPriceCents > 0
        ? (p.compareAtPriceCents / 100).toFixed(2)
        : "",
    );
    setEditDeliveryContent(p.deliveryContent);
    setEditIsPhysical(p.deliveryType === "physical");
    setEditStock(
      p.stockQuantity !== null && p.stockQuantity !== undefined
        ? String(p.stockQuantity)
        : "",
    );
    setEditShipping(
      p.shippingCents && p.shippingCents > 0
        ? (p.shippingCents / 100).toFixed(2)
        : "",
    );
    setEditGithubRepo(p.githubRepo ?? "");
    setEditLicensePrefix(p.licensePrefix || "PAY");
    setEditLicenseFormat(
      p.licenseFormat === "ed25519_pro" ? "ed25519_pro" : "key",
    );
    setEditExternalId(p.externalProductId ?? "");
    setEditLicensePlan(p.licensePlan ?? "");
    setEditSeatLimit(p.baseSeatLimit !== null ? String(p.baseSeatLimit) : "");
    setEditAllowExtraSeats(Boolean(p.allowExtraSeats));
    setEditMaxExtraSeats(
      p.maxExtraSeats !== null && p.maxExtraSeats !== undefined
        ? String(p.maxExtraSeats)
        : "",
    );
    setEditExtraSeatPrice(((p.extraSeatPriceCents || 0) / 100).toFixed(2));
    setEditExtraSeatLabel(p.extraSeatLabel || "Cuentas extra");
    setEditBumpProductId(p.orderBumpProductId ?? "");
    setEditBumpPrice(
      p.orderBumpPriceCents !== null && p.orderBumpPriceCents !== undefined
        ? (p.orderBumpPriceCents / 100).toFixed(2)
        : "",
    );
    setEditBumpHeadline(p.orderBumpHeadline ?? "");
    setEditBumpDescription(p.orderBumpDescription ?? "");
  }

  function applyWebhookPreset(preset: WebhookProductPreset) {
    setProdLicense(preset.licenseEnabled ?? true);
    setProdLicensePrefix(preset.licensePrefix || "PAY");
    setProdLicenseFormat("key");
    setProdCategory(preset.category || "Software");
    setProdLicensePlan(preset.licensePlan || "");
    setProdModel(preset.pricingModel || "one_time");
    setProdName(preset.name);
    setProdSlug(preset.slug);
    setProdCurrency(preset.currency || activeStore?.defaultCurrency || "GTQ");
    setProdPrice((preset.basePriceCents / 100).toFixed(2));
    setProdDescription(preset.description || "");
    setProdDeliveryContent(preset.deliveryContent || "");
    setProdExternalId(preset.externalProductId || "");
    setProdSeatLimit(
      preset.baseSeatLimit !== null && preset.baseSeatLimit !== undefined
        ? String(preset.baseSeatLimit)
        : "",
    );
    setProdAllowExtraSeats(Boolean(preset.allowExtraSeats));
    setProdMaxExtraSeats(
      preset.maxExtraSeats !== null && preset.maxExtraSeats !== undefined
        ? String(preset.maxExtraSeats)
        : "",
    );
    setProdExtraSeatPrice(
      preset.extraSeatPriceCents
        ? (preset.extraSeatPriceCents / 100).toFixed(2)
        : "0.00",
    );
    setProdExtraSeatLabel(preset.extraSeatLabel || "Cuentas extra");
  }

  function applyPaymentsProPreset() {
    setProdLicense(true);
    setProdLicensePrefix("PRO");
    setProdLicenseFormat("ed25519_pro");
    setProdCategory("PayFlan");
    setProdName("PayFlan Pro (Self-Hosted)");
    setProdSlug("payments-pro");
    setProdPrice("49.00");
    setProdCurrency("USD");
    setProdModel("one_time");
    setProdDescription(
      "Desbloquea Multi-tienda ilimitada, Dominios Personalizados, White-label en recibos/correos, Visor de Seguridad, Alertas Discord/Slack y Editor de Correos en tu propia instancia self-hosted de PayFlan. Entrega automática inmediata de token firmado Ed25519.",
    );
    setProdDeliveryContent(
      "Pasos para activar tu licencia PayFlan Pro:\n1. Inicia sesión en tu instancia self-hosted de PayFlan.\n2. Ve a Dashboard → Multi-tienda & Pro.\n3. Pega tu token PAYLIC1... y haz clic en Activar Licencia Pro.\n\n¡Listo! Todas las funciones Pro quedan habilitadas al instante sin depender de servidores externos.",
    );
    setProdLicensePlan("pro");
    setProdExternalId("");
    setProdSeatLimit("");
    setProdAllowExtraSeats(false);
    setProdMaxExtraSeats("");
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function handleApproveOrder(orderId: string) {
    setError("");
    setFeedback("");
    const res = await fetch(`/api/orders/${orderId}/approve`, {
      method: "POST",
    });
    const data = (await res.json()) as { error?: string; licenseKey?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo aprobar la orden.");
      return;
    }
    setFeedback(
      `Orden aprobada y entregada.${data.licenseKey ? ` Licencia emitida: ${data.licenseKey}` : ""}`,
    );
    router.refresh();
  }

  async function handleRejectOrder(orderId: string) {
    const reason = window.prompt(
      "¿Rechazar esta transferencia bancaria? (Opcional: escribe el motivo para tu registro contable)",
      "",
    );
    if (reason === null) return;
    setError("");
    setFeedback("");
    const res = await fetch(`/api/orders/${orderId}/reject`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reason.trim() }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo rechazar la orden.");
      return;
    }
    setFeedback("Transferencia rechazada (comprobante conservado en registro).");
    router.refresh();
  }

  async function handleRefundOrder(orderId: string) {
    setError("");
    setFeedback("");
    const res = await fetch(`/api/orders/${orderId}/refund`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo reembolsar la orden.");
      return;
    }
    setFeedback("Reembolso procesado.");
    router.refresh();
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    const priceCents = Math.round(Number(prodPrice) * 100);
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: selectedStoreId,
        name: prodName,
        slug: prodSlug,
        category: prodCategory || "general",
        description: prodDescription,
        coverUrl: prodCoverUrl || undefined,
        deliveryType: prodIsPhysical ? "physical" : "mixed",
        deliveryContent: prodDeliveryContent,
        stockQuantity:
          prodIsPhysical && prodStock.trim() !== ""
            ? Math.max(0, Math.floor(Number(prodStock)))
            : null,
        shippingCents:
          prodIsPhysical && Number(prodShipping) > 0
            ? Math.round(Number(prodShipping) * 100)
            : 0,
        basePriceCents: priceCents,
        currency: prodCurrency,
        pricingModel: prodIsPhysical ? "one_time" : prodModel,
        billingInterval:
          !prodIsPhysical && prodModel === "subscription" ? "month" : null,
        licenseEnabled: prodIsPhysical ? false : prodLicense,
        licensePrefix: prodLicensePrefix.trim().toUpperCase() || "PAY",
        licenseFormat: prodLicenseFormat,
        externalProductId: prodExternalId.trim() || null,
        licensePlan: prodLicensePlan.trim() || null,
        baseSeatLimit: prodSeatLimit ? Number(prodSeatLimit) : null,
        allowExtraSeats: prodAllowExtraSeats,
        maxExtraSeats:
          prodAllowExtraSeats && prodMaxExtraSeats.trim()
            ? Number(prodMaxExtraSeats)
            : null,
        extraSeatPriceCents: prodAllowExtraSeats
          ? Math.round(Number(prodExtraSeatPrice || 0) * 100)
          : 0,
        extraSeatLabel: prodExtraSeatLabel.trim() || "Cuentas extra",
      }),
    });
    const data = (await res.json()) as {
      error?: string;
      product?: { id: string };
    };
    if (!res.ok) {
      setError(data.error || "No se pudo crear el producto.");
      return;
    }

    if (prodCoverFile && data.product?.id) {
      const formData = new FormData();
      formData.append("file", prodCoverFile);
      const coverRes = await fetch(`/api/products/${data.product.id}/cover`, {
        method: "POST",
        body: formData,
      });
      if (!coverRes.ok) {
        const errData = (await coverRes.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(
          errData.error ||
            "Producto creado, pero no se pudo subir la imagen de portada.",
        );
      }
    }

    setProdName("");
    setProdSlug("");
    setProdDescription("");
    setProdCoverUrl("");
    setProdCoverFile(null);
    if (prodCoverPreview) URL.revokeObjectURL(prodCoverPreview);
    setProdCoverPreview("");
    setProdDeliveryContent("");
    setProdLicensePrefix("PAY");
    setProdLicenseFormat("key");
    setProdExternalId("");
    setProdLicensePlan("");
    setProdSeatLimit("");
    setFeedback("Producto creado y publicado.");
    router.refresh();
  }

  async function handleUploadProductCover(
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    if (!file || !managingProduct) return;
    setError("");
    setFeedback("");
    setUploadingCover(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/products/${managingProduct.id}/cover`, {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as { error?: string; coverUrl?: string };
      if (!res.ok || !data.coverUrl) {
        setError(data.error || "No se pudo subir la portada.");
        return;
      }
      setEditCoverUrl(data.coverUrl);
      setFeedback("Imagen de portada actualizada.");
      router.refresh();
    } catch {
      setError("Error de red al subir la portada.");
    } finally {
      setUploadingCover(false);
      e.target.value = "";
    }
  }

  async function handleRemoveProductCover() {
    if (!managingProduct) return;
    setError("");
    setFeedback("");
    setUploadingCover(true);
    try {
      const res = await fetch(`/api/products/${managingProduct.id}/cover`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setError("No se pudo quitar la portada.");
        return;
      }
      setEditCoverUrl("");
      setFeedback("Portada eliminada.");
      router.refresh();
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleUpdateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!managingProduct) return;
    setError("");
    setFeedback("");
    const res = await fetch(`/api/products/${managingProduct.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: editName,
        category: editCategory || "general",
        description: editDescription,
        coverUrl: editCoverUrl || null,
        basePriceCents: Math.round(Number(editPrice) * 100),
        compareAtPriceCents:
          editCompareAtPrice.trim() !== "" && Number(editCompareAtPrice) > 0
            ? Math.round(Number(editCompareAtPrice) * 100)
            : null,
        deliveryType: editIsPhysical ? "physical" : "mixed",
        deliveryContent: editDeliveryContent,
        stockQuantity:
          editIsPhysical && editStock.trim() !== ""
            ? Math.max(0, Math.floor(Number(editStock)))
            : null,
        shippingCents:
          editIsPhysical && Number(editShipping) > 0
            ? Math.round(Number(editShipping) * 100)
            : 0,
        githubRepo: editGithubRepo.trim() || null,
        licensePrefix: editLicensePrefix.trim().toUpperCase() || "PAY",
        licenseFormat: editLicenseFormat,
        externalProductId: editExternalId.trim() || null,
        licensePlan: editLicensePlan.trim() || null,
        baseSeatLimit: editSeatLimit ? Number(editSeatLimit) : null,
        allowExtraSeats: editAllowExtraSeats,
        maxExtraSeats:
          editAllowExtraSeats && editMaxExtraSeats.trim()
            ? Number(editMaxExtraSeats)
            : null,
        extraSeatPriceCents: editAllowExtraSeats
          ? Math.round(Number(editExtraSeatPrice || 0) * 100)
          : 0,
        extraSeatLabel: editExtraSeatLabel.trim() || "Cuentas extra",
        orderBumpProductId: editBumpProductId.trim() || null,
        orderBumpPriceCents:
          editBumpProductId.trim() && editBumpPrice.trim() !== ""
            ? Math.max(0, Math.round(Number(editBumpPrice) * 100))
            : null,
        orderBumpHeadline: editBumpProductId.trim()
          ? editBumpHeadline.trim() || null
          : null,
        orderBumpDescription: editBumpProductId.trim()
          ? editBumpDescription.trim() || null
          : null,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo actualizar el producto.");
      return;
    }
    setFeedback("Producto actualizado.");
    router.refresh();
  }

  async function handleDeleteProduct(productId: string, productName: string) {
    if (
      !window.confirm(
        `¿Seguro que deseas eliminar "${productName}"? Si tiene órdenes previas se archivará y liberará su slug.`,
      )
    ) {
      return;
    }
    setError("");
    setFeedback("");
    const res = await fetch(`/api/products/${productId}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as { error?: string; status?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo eliminar el producto.");
      return;
    }
    if (managingProductId === productId) {
      setManagingProductId(null);
    }
    setFeedback(
      data.status === "archived"
        ? `Producto "${productName}" archivado (tenía órdenes) y su slug quedó libre.`
        : `Producto "${productName}" eliminado.`,
    );
    router.refresh();
  }

  async function handleInstallWebhookCatalog(provider: WebhookCatalogProvider) {
    setError("");
    setFeedback("");
    setInstallingCatalogId(provider.sourceEndpointId);
    try {
      const createdNames: string[] = [];
      const existingNames: string[] = [];
      const otherErrors: string[] = [];

      for (const preset of provider.presets) {
        const res = await fetch("/api/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            storeId: selectedStoreId,
            name: preset.name,
            slug: preset.slug,
            category: preset.category || provider.providerName,
            description: preset.description || "",
            deliveryContent: preset.deliveryContent || "",
            pricingModel: preset.pricingModel,
            billingInterval: preset.billingInterval ?? null,
            basePriceCents: preset.basePriceCents,
            currency: preset.currency || activeStore?.defaultCurrency || "GTQ",
            licenseEnabled: preset.licenseEnabled ?? true,
            licensePrefix: preset.licensePrefix || "PAY",
            licenseFormat: "key",
            externalProductId: preset.externalProductId ?? null,
            licensePlan: preset.licensePlan ?? null,
            licenseFeatures: preset.licenseFeatures ?? [],
            baseSeatLimit: preset.baseSeatLimit ?? null,
            allowExtraSeats: Boolean(preset.allowExtraSeats),
            maxExtraSeats: preset.maxExtraSeats ?? null,
            extraSeatPriceCents: preset.extraSeatPriceCents ?? 0,
            extraSeatLabel: preset.extraSeatLabel || "Extra seat",
            variants: preset.variants ?? [],
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (res.ok) {
          createdNames.push(preset.name);
        } else if (res.status === 409) {
          existingNames.push(preset.name);
        } else {
          otherErrors.push(`${preset.name}: ${data.error || "no se pudo crear"}`);
        }
      }

      if (createdNames.length > 0) {
        setFeedback(
          `Catálogo ${provider.providerName} creado: ${createdNames.join(" y ")} (con todas sus variantes y precios).`,
        );
      }
      if (existingNames.length > 0 || otherErrors.length > 0) {
        const parts: string[] = [];
        if (existingNames.length > 0) {
          parts.push(
            `Ya existen en esta tienda: ${existingNames.join(" y ")}. Elimínalos primero si quieres regenerarlos.`,
          );
        }
        if (otherErrors.length > 0) {
          parts.push(otherErrors.join(" · "));
        }
        setError(parts.join(" "));
      }
      router.refresh();
    } finally {
      setInstallingCatalogId(null);
    }
  }

  async function handleAddVariant(e: React.FormEvent) {
    e.preventDefault();
    if (!managingProduct) return;
    setError("");
    setFeedback("");
    const res = await fetch(`/api/products/${managingProduct.id}/variants`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: variantName,
        priceCents: Math.round(Number(variantPrice) * 100),
        currency: managingProduct.currency,
        billingInterval: variantInterval === "one_time" ? null : variantInterval,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo agregar la variante.");
      return;
    }
    setVariantName("");
    setFeedback("Variante agregada.");
    router.refresh();
  }

  async function handleDeleteVariant(variantId: string) {
    if (!managingProduct) return;
    await fetch(
      `/api/products/${managingProduct.id}/variants?variantId=${encodeURIComponent(variantId)}`,
      { method: "DELETE" },
    );
    router.refresh();
  }

  async function handleUploadFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !managingProduct) return;
    setUploadingFile(true);
    setError("");
    setFeedback("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/products/${managingProduct.id}/files`, {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Error subiendo archivo.");
      setFeedback(`Archivo "${file.name}" subido correctamente.`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error subiendo archivo.");
    } finally {
      setUploadingFile(false);
      e.target.value = "";
    }
  }

  async function handleDeleteFile(fileId: string) {
    if (!managingProduct) return;
    await fetch(
      `/api/products/${managingProduct.id}/files?fileId=${encodeURIComponent(fileId)}`,
      { method: "DELETE" },
    );
    router.refresh();
  }

  async function handleCreateCoupon(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    const value =
      couponType === "percent"
        ? Math.round(Number(couponValue))
        : Math.round(Number(couponValue) * 100);
    const res = await fetch("/api/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: selectedStoreId,
        code: couponCode,
        type: couponType,
        value,
        currency:
          couponType === "fixed"
            ? activeStore?.defaultCurrency || "GTQ"
            : undefined,
        maxUses: couponMaxUses ? Number(couponMaxUses) : null,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo crear el cupón.");
      return;
    }
    setCouponCode("");
    setCouponMaxUses("");
    setFeedback("Cupón creado.");
    router.refresh();
  }

  async function handleToggleCoupon(couponId: string, nextActive: boolean) {
    setError("");
    setFeedback("");
    const res = await fetch(`/api/coupons/${couponId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: nextActive }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo actualizar el cupón.");
      return;
    }
    setFeedback(nextActive ? "Cupón activado." : "Cupón pausado.");
    router.refresh();
  }

  async function handleDeleteCoupon(couponId: string, code: string) {
    if (!window.confirm(`¿Seguro que deseas eliminar el cupón "${code}"?`)) {
      return;
    }
    setError("");
    setFeedback("");
    const res = await fetch(`/api/coupons/${couponId}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo eliminar el cupón.");
      return;
    }
    setFeedback(`Cupón ${code} eliminado.`);
    router.refresh();
  }

  async function handleSaveGateway(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    let publicConfig: Record<string, unknown> = {};
    if (gwProvider === "manual_bank_gt") {
      try {
        publicConfig = { bankAccounts: JSON.parse(gwBankJson) };
      } catch {
        setError("El JSON de cuentas bancarias no es válido.");
        return;
      }
    }
    const parsedPct = Number(gwFeePercent);
    const parsedFixed = Number(gwFeeFixed);
    if (Number.isFinite(parsedPct) && parsedPct > 0) {
      publicConfig.feePercent = Math.min(25, Math.round(parsedPct * 100) / 100);
    }
    if (Number.isFinite(parsedFixed) && parsedFixed > 0) {
      publicConfig.feeFixedCents = Math.round(parsedFixed * 100);
    }
    const res = await fetch("/api/gateways", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: selectedStoreId,
        provider: gwProvider,
        mode: gwMode,
        enabled: true,
        displayName: activeGatewayMeta?.name ?? gwProvider,
        supportedCurrencies: activeGatewayMeta?.supportedCurrencies ?? [
          "GTQ",
          "USD",
        ],
        credentials: gwCredentials,
        publicConfig,
        webhookSecret: gwCredentials.webhookSecret || undefined,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo guardar la pasarela.");
      return;
    }
    setFeedback(`Pasarela ${activeGatewayMeta?.name} guardada y cifrada.`);
    setGwFeePercent("");
    setGwFeeFixed("");
    router.refresh();
  }

  async function handleSaveGatewayFee(gwId: string) {
    setError("");
    setFeedback("");
    setSavingFeeGwId(gwId);
    try {
      const pct = Number(editFeePct || 0);
      const fixed = Number(editFeeFixed || 0);
      const res = await fetch("/api/gateways", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: gwId,
          storeId: selectedStoreId,
          feePercent: Number.isFinite(pct) && pct > 0 ? pct : 0,
          feeFixedCents:
            Number.isFinite(fixed) && fixed > 0 ? Math.round(fixed * 100) : 0,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "No se pudo actualizar la comisión.");
        return;
      }
      setEditingFeeGwId(null);
      setFeedback("Comisión de pasarela actualizada.");
      router.refresh();
    } finally {
      setSavingFeeGwId(null);
    }
  }

  async function handleCreateApiKey(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setCreatedRawKey("");
    const res = await fetch("/api/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: selectedStoreId,
        name: apiKeyName,
        scopes: ["products:read", "orders:read", "licenses:read"],
      }),
    });
    const data = (await res.json()) as { error?: string; rawKey?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo generar la API Key.");
      return;
    }
    setApiKeyName("");
    setCreatedRawKey(data.rawKey ?? "");
    router.refresh();
  }

  async function handleRevokeApiKey(id: string) {
    await fetch(`/api/api-keys?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    router.refresh();
  }

  async function handleCreateWebhook(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setCreatedWebhookSecret("");
    const res = await fetch("/api/webhooks/endpoints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: selectedStoreId,
        name: webhookName.trim(),
        url: webhookUrl,
        events: ["*"],
      }),
    });
    const data = (await res.json()) as {
      error?: string;
      signingSecret?: string;
    };
    if (!res.ok) {
      setError(data.error || "No se pudo crear el webhook.");
      return;
    }
    setWebhookName("");
    setWebhookUrl("");
    setCreatedWebhookSecret(data.signingSecret ?? "");
    router.refresh();
  }

  async function handleRenameWebhook(id: string) {
    setError("");
    const res = await fetch("/api/webhooks/endpoints", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, name: editingWebhookName.trim() }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error || "No se pudo renombrar el webhook.");
      return;
    }
    setEditingWebhookId(null);
    setEditingWebhookName("");
    router.refresh();
  }

  async function handleDeleteWebhook(id: string) {
    await fetch(`/api/webhooks/endpoints?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    router.refresh();
  }

  async function handleRetryWebhookDelivery(deliveryId: string) {
    setError("");
    setFeedback("");
    setRetryingDeliveryId(deliveryId);
    try {
      const res = await fetch(
        `/api/webhooks/deliveries/${encodeURIComponent(deliveryId)}/retry`,
        { method: "POST" },
      );
      const data = (await res.json()) as {
        ok?: boolean;
        statusCode?: number | null;
        attemptCount?: number;
        responseBody?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "No se pudo reenviar el webhook.");
        return;
      }
      if (data.ok) {
        setFeedback(
          `Webhook reenviado correctamente (HTTP ${data.statusCode ?? 200}, intento #${data.attemptCount ?? "?"}).`,
        );
      } else {
        setError(
          `El endpoint respondió HTTP ${data.statusCode ?? "ERR"} en el intento #${data.attemptCount ?? "?"}${data.responseBody ? `: ${data.responseBody.slice(0, 140)}` : ""}`,
        );
      }
      router.refresh();
    } catch {
      setError("Error de red al reenviar el webhook.");
    } finally {
      setRetryingDeliveryId(null);
    }
  }

  async function handleSaveStoreSettings(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    const allowedRedirectDomains = storeDomainsAllowlist
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const currencyRates: Record<string, number> = {};
    for (const part of storeCurrencyRatesText.split(",")) {
      const [rawCode, rawRate] = part.split("=").map((s) => s.trim());
      if (rawCode && rawRate) {
        const code = rawCode.toUpperCase();
        const rate = Number(rawRate);
        if (/^[A-Z]{3}$/.test(code) && Number.isFinite(rate) && rate > 0) {
          currencyRates[code] = rate;
        }
      }
    }
    const res = await fetch(`/api/stores/${selectedStoreId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: storeNameEdit,
        storeType: storeTypeEdit,
        slug: storeSlugEdit.trim().toLowerCase(),
        description: storeDescEdit,
        logoUrl: storeLogoEdit || null,
        primaryColor: storeColorEdit,
        defaultCurrency: storeCurrencyEdit,
        supportEmail: storeSupportEdit || null,
        whatsappNumber: storeWhatsAppEdit.trim() || null,
        whatsappGreeting: storeWhatsAppGreetingEdit.trim() || null,
        licenseApiUrl: storeLicenseApiEdit.trim() || null,
        applePayDomainAssociation: storeApplePayEdit.trim() || null,
        metaPixelId: storeMetaPixelEdit.trim() || null,
        ga4MeasurementId: storeGa4Edit.trim() || null,
        tiktokPixelId: storeTiktokPixelEdit.trim() || null,
        abandonedRecoveryEnabled: storeAbandonedRecoveryEdit,
        collectTaxId: storeCollectTaxIdEdit,
        freeShippingThresholdCents:
          storeFreeShipThresholdEdit.trim() !== "" &&
          Number(storeFreeShipThresholdEdit) > 0
            ? Math.round(Number(storeFreeShipThresholdEdit) * 100)
            : null,
        allowedRedirectDomains,
        currencyRates,
        telegramAlertsEnabled: storeTgEnabled,
        telegramChatId: storeTgChatId.trim() || null,
        ...(storeTgToken.trim() ? { telegramBotToken: storeTgToken.trim() } : {}),
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo guardar la configuración de la tienda.");
      return;
    }
    setStoreTgToken("");
    setFeedback("Configuración de tienda actualizada.");
    router.refresh();
  }

  async function handleTestTelegram() {
    setError("");
    setFeedback("");
    setTestingTg(true);
    try {
      const res = await fetch(`/api/stores/${selectedStoreId}/telegram/test`, {
        method: "POST",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "No se pudo enviar la alerta de prueba.");
        return;
      }
      setFeedback("¡Alerta de prueba enviada a tu Telegram!");
    } finally {
      setTestingTg(false);
    }
  }

  async function handleClearTelegramToken() {
    if (!window.confirm("¿Seguro que deseas borrar el Bot Token de Telegram guardado en esta tienda?")) {
      return;
    }
    setError("");
    setFeedback("");
    setClearingTgToken(true);
    try {
      const res = await fetch(`/api/stores/${selectedStoreId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearTelegramBotToken: true }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "No se pudo borrar el token de Telegram.");
        return;
      }
      setStoreTgToken("");
      setFeedback("Token de Telegram borrado de esta tienda.");
      router.refresh();
    } finally {
      setClearingTgToken(false);
    }
  }

  async function handleRunDbBackup() {
    setError("");
    setFeedback("");
    setRunningBackup(true);
    try {
      const res = await fetch("/api/admin/backup-db", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: selectedStoreId }),
      });
      const data = (await res.json()) as {
        error?: string;
        filename?: string;
        sizeBytes?: number;
      };
      if (!res.ok) {
        setError(data.error || "No se pudo generar el backup a Telegram.");
        return;
      }
      const kb = data.sizeBytes ? ` (${(data.sizeBytes / 1024).toFixed(1)} KB)` : "";
      setFeedback(`Backup enviado a Telegram: ${data.filename || "OK"}${kb}`);
    } finally {
      setRunningBackup(false);
    }
  }

  async function handleSetDefaultStore(storeId: string) {
    setError("");
    setFeedback("");
    const res = await fetch(`/api/stores/${storeId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isDefault: true }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo cambiar la tienda principal.");
      return;
    }
    setFeedback("Tienda principal actualizada.");
    window.location.assign(
      `/dashboard?store=${encodeURIComponent(storeId)}&tab=${encodeURIComponent(tab)}`,
    );
  }

  async function handleDeleteStore(storeId: string, storeName: string) {
    if (
      !window.confirm(
        `¿Seguro que deseas eliminar la tienda "${storeName}" y todos sus productos, cupones y órdenes? Esta acción no se puede deshacer.`,
      )
    ) {
      return;
    }
    setError("");
    setFeedback("");
    const res = await fetch(`/api/stores/${storeId}`, { method: "DELETE" });
    const data = (await res.json()) as {
      error?: string;
      nextStoreId?: string | null;
    };
    if (!res.ok) {
      setError(data.error || "No se pudo eliminar la tienda.");
      return;
    }
    const targetUrl = data.nextStoreId
      ? `/dashboard?store=${encodeURIComponent(data.nextStoreId)}&tab=pro`
      : "/dashboard";
    window.location.assign(targetUrl);
  }

  async function handleIssueProLicense(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setIssuedProToken("");
    const res = await fetch("/api/admin/issue-pro-license", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: issueEmail,
        maxStores: issueMaxStores ? Number(issueMaxStores) : null,
      }),
    });
    const data = (await res.json()) as { error?: string; token?: string };
    if (!res.ok || !data.token) {
      setError(data.error || "No se pudo emitir la licencia Pro.");
      return;
    }
    setIssueEmail("");
    setIssueMaxStores("");
    setIssuedProToken(data.token);
  }

  async function handleDeactivateLicense() {
    setError("");
    setFeedback("");
    await fetch("/api/platform-license", { method: "DELETE" });
    setFeedback("Licencia Pro desactivada en esta instancia.");
    router.refresh();
  }

  async function handleActivateLicense(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    const res = await fetch("/api/platform-license", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ licenseToken }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo activar la licencia Pro.");
      return;
    }
    setLicenseToken("");
    setFeedback("Licencia Pro activada correctamente.");
    router.refresh();
  }

  async function handleCreateStore(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    const res = await fetch("/api/stores", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newStoreName,
        slug: newStoreSlug,
        defaultCurrency: "GTQ",
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo crear la tienda.");
      return;
    }
    setNewStoreName("");
    setNewStoreSlug("");
    setFeedback("Nueva tienda creada.");
    router.refresh();
  }

  async function handleAddDomain(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    const res = await fetch(`/api/stores/${selectedStoreId}/domains`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hostname: newDomain }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo registrar el dominio.");
      return;
    }
    setNewDomain("");
    setFeedback("Dominio registrado. Configura el registro TXT y dale Verificar.");
    router.refresh();
  }

  async function handleVerifyDomain(domainId: string) {
    setError("");
    setFeedback("");
    const res = await fetch(
      `/api/stores/${selectedStoreId}/domains/${domainId}/verify`,
      { method: "POST" },
    );
    const data = (await res.json()) as { error?: string; verified?: boolean };
    if (!res.ok || !data.verified) {
      setError(data.error || "El registro TXT todavía no se propaga.");
      return;
    }
    setFeedback("¡Dominio personalizado verificado y activo!");
    router.refresh();
  }

  async function handleCreateManualLicense(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFeedback("");
    setCreatedManualKey("");
    if (!manualLicProductId) {
      setError("Primero crea un producto en Productos & Archivos.");
      return;
    }
    const res = await fetch("/api/licenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: selectedStoreId,
        productId: manualLicProductId,
        customerEmail: manualLicEmail.trim(),
        seatLimit: manualLicSeats.trim() ? Number(manualLicSeats) : null,
        expiresAt: manualLicExpires
          ? new Date(`${manualLicExpires}T23:59:59.000Z`).toISOString()
          : null,
        notes: manualLicNotes.trim(),
      }),
    });
    const data = (await res.json()) as {
      error?: string;
      license?: { licenseKey: string };
    };
    if (!res.ok || !data.license) {
      setError(data.error || "No se pudo emitir la licencia manual.");
      return;
    }
    setCreatedManualKey(data.license.licenseKey);
    setManualLicEmail("");
    setManualLicSeats("");
    setManualLicExpires("");
    setManualLicNotes("");
    setFeedback("Licencia manual emitida y sincronizada vía webhook.");
    router.refresh();
  }

  async function handleToggleLicenseStatus(
    licId: string,
    nextStatus: "active" | "revoked",
  ) {
    setError("");
    setFeedback("");
    const res = await fetch(`/api/licenses/${licId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudo cambiar el estado de la licencia.");
      return;
    }
    setFeedback(
      nextStatus === "revoked"
        ? "Licencia revocada y sincronizada con los webhooks."
        : "Licencia reactivada y sincronizada con los webhooks.",
    );
    router.refresh();
  }

  async function handleSaveLicenseEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingLicId) return;
    setError("");
    setFeedback("");
    const res = await fetch(`/api/licenses/${editingLicId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        seatLimit: editLicSeats.trim() ? Number(editLicSeats) : null,
        expiresAt: editLicExpires
          ? new Date(`${editLicExpires}T23:59:59.000Z`).toISOString()
          : null,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudieron guardar los cambios.");
      return;
    }
    setEditingLicId(null);
    setFeedback("Licencia actualizada y sincronizada vía webhook.");
    router.refresh();
  }

  async function handleResetLicenseInstances(licId: string) {
    setError("");
    setFeedback("");
    const res = await fetch(`/api/licenses/${licId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resetInstances: true }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "No se pudieron liberar las instancias.");
      return;
    }
    setFeedback("Instancia liberada (el cliente ya puede activarla en otro servidor).");
    router.refresh();
  }

  async function handleRunExpiryReminders() {
    setError("");
    setFeedback("");
    setRunningReminders(true);
    try {
      const res = await fetch("/api/admin/expiry-reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: selectedStoreId, windowDays: 7 }),
      });
      const data = (await res.json()) as {
        sent?: number;
        checked?: number;
        windowDays?: number;
        items?: Array<{ emailSent?: boolean; telegramSent?: boolean }>;
        errors?: string[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "No se pudieron procesar los recordatorios.");
        return;
      }
      if (data.errors && data.errors.length > 0) {
        setError(data.errors.join(" · "));
      }
      if ((data.sent ?? 0) > 0) {
        const emailCount = (data.items ?? []).filter((i) => i.emailSent).length;
        const tgCount = (data.items ?? []).filter((i) => i.telegramSent).length;
        setFeedback(
          `Procesados ${data.sent} recordatorio(s) de ${data.checked ?? 0} licencia(s) (Correo: ${emailCount}, Telegram: ${tgCount}).`,
        );
      } else {
        setFeedback(
          `Revisión lista (${data.checked ?? 0} licencia(s)): ninguna vence en los próximos ${data.windowDays ?? 7} días sin notificar.`,
        );
      }
      router.refresh();
    } catch {
      setError("Error de red al revisar recordatorios de vencimiento.");
    } finally {
      setRunningReminders(false);
    }
  }

  const filteredLicenses = props.initialLicenses.filter((lic) => {
    if (licStatusFilter !== "all" && lic.status !== licStatusFilter) {
      return false;
    }
    const q = licSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      lic.licenseKey.toLowerCase().includes(q) ||
      lic.customerEmail.toLowerCase().includes(q) ||
      lic.productName.toLowerCase().includes(q) ||
      lic.orderNumber.toLowerCase().includes(q)
    );
  });

  const enabledGatewaysCount = props.configuredGateways.filter(
    (g) => g.enabled,
  ).length;

  const hasPublishedProduct = props.initialProducts.some(
    (p) => p.status === "published",
  );
  const hasLiveGateway = props.configuredGateways.some(
    (g) => g.enabled && g.mode === "live",
  );
  const hasPaidOrder = props.initialOrders.some((o) => o.status === "paid");

  const setupSteps: SetupChecklistStep[] = [
    {
      id: "store-profile",
      group: "store",
      title: isEs ? "Personaliza tu tienda" : "Customize your store",
      description: isEs
        ? "Sube tu logo o configura tu correo de soporte para los recibos de compra."
        : "Upload your logo or set a support email for purchase receipts.",
      done: Boolean(activeStore?.logoUrl || activeStore?.supportEmail),
      required: true,
      actionLabel: isEs ? "Configurar" : "Configure",
      targetTab: "settings",
    },
    {
      id: "first-product",
      group: "store",
      title: isEs ? "Publica tu primer producto" : "Publish your first product",
      description: isEs
        ? "Crea al menos un producto digital o suscripción en estado publicado."
        : "Create at least one published digital, physical, or subscription product.",
      done: hasPublishedProduct,
      required: true,
      actionLabel: isEs ? "Crear producto" : "Create product",
      targetTab: "products",
    },
    {
      id: "connect-gateway",
      group: "payments",
      title: isEs ? "Conecta una pasarela de pago" : "Connect a payment gateway",
      description: isEs
        ? "Activa Whop, PayPal, Stripe, Recurrente o Transferencia Bancaria."
        : "Enable Whop, PayPal, Stripe, Recurrente, or Bank Transfer.",
      done: enabledGatewaysCount > 0,
      required: true,
      actionLabel: isEs ? "Conectar" : "Connect",
      targetTab: "gateways",
    },
    {
      id: "live-gateway",
      group: "payments",
      title: isEs
        ? "Pasarela en modo Producción (Live)"
        : "Switch gateway to Live mode",
      description: isEs
        ? "Cuando termines tus pruebas en Sandbox, cambia tu pasarela a modo Live."
        : "Once Sandbox testing is done, switch your gateway to Live mode.",
      done: hasLiveGateway,
      required: false,
      actionLabel: isEs ? "Ver pasarelas" : "View gateways",
      targetTab: "gateways",
    },
    {
      id: "test-purchase",
      group: "testing",
      title: isEs
        ? "Completa tu primera venta o prueba"
        : "Complete your first sale or test",
      description: isEs
        ? "Verifica que recibes el pago, el recibo por correo y la entrega automática."
        : "Verify you receive payment, email receipt, and automatic delivery.",
      done: hasPaidOrder,
      required: true,
      actionLabel: isEs ? "Ver productos" : "View products",
      targetTab: "products",
    },
    {
      id: "webhooks",
      group: "testing",
      title: isEs
        ? "Conecta un webhook saliente o Telegram"
        : "Connect an outbound webhook or Telegram",
      description: isEs
        ? "Sincroniza ventas con tu app o recibe alertas instantáneas en tu celular."
        : "Sync sales with your app or receive instant alerts on your phone.",
      done:
        props.initialWebhooks.length > 0 ||
        Boolean(activeStore?.telegramAlertsEnabled),
      required: false,
      actionLabel: isEs ? "Configurar" : "Configure",
      targetTab: "developers",
    },
  ];

  const requiredSetupSteps = setupSteps.filter((s) => s.required);
  const setupPct =
    requiredSetupSteps.length > 0
      ? Math.round(
          (requiredSetupSteps.filter((s) => s.done).length /
            requiredSetupSteps.length) *
            100,
        )
      : 100;

  // 30-day rolling comparison delta for paid orders
  const nowMs = Date.now();
  const DAY_MS = 24 * 60 * 60 * 1000;
  const recent30dPaid = props.initialOrders.filter((o) => {
    if (o.status !== "paid") return false;
    const t = Date.parse(o.createdAt);
    return Number.isFinite(t) && t >= nowMs - 30 * DAY_MS;
  });
  const prev30dPaid = props.initialOrders.filter((o) => {
    if (o.status !== "paid") return false;
    const t = Date.parse(o.createdAt);
    return (
      Number.isFinite(t) &&
      t < nowMs - 30 * DAY_MS &&
      t >= nowMs - 60 * DAY_MS
    );
  });
  const paidOrdersDeltaPct =
    prev30dPaid.length > 0
      ? Math.round(
          ((recent30dPaid.length - prev30dPaid.length) / prev30dPaid.length) *
            100,
        )
      : recent30dPaid.length > 0
        ? 100
        : null;

  const activeDrawerOrder: DrawerOrderData | null = (() => {
    if (!selectedDrawerOrderId) return null;
    const ord = props.initialOrders.find((o) => o.id === selectedDrawerOrderId);
    if (!ord) return null;
    const prod = props.initialProducts.find((p) => p.id === ord.productId);
    let isRenewal = false;
    let renewLicId: string | null = null;
    let gatewayFeeCents = 0;
    try {
      const meta = JSON.parse(ord.customDataJson || "{}") as {
        renew_license_id?: string;
        gateway_fee_cents?: string | number;
      };
      if (meta.renew_license_id) {
        isRenewal = true;
        renewLicId = meta.renew_license_id;
      }
      const rawFee = Number(meta.gateway_fee_cents ?? 0);
      if (Number.isFinite(rawFee) && rawFee > 0) {
        gatewayFeeCents = Math.min(ord.totalCents, Math.round(rawFee));
      }
    } catch {
      // ignore
    }
    const lic =
      props.initialLicenses.find(
        (l) =>
          l.orderNumber === ord.orderNumber ||
          (renewLicId && l.id === renewLicId),
      ) ?? null;
    return {
      id: ord.id,
      orderNumber: ord.orderNumber,
      customerEmail: ord.customerEmail,
      customerName: ord.customerName,
      gatewayProvider: ord.gatewayProvider,
      gatewayMode: ord.gatewayMode,
      status: ord.status,
      totalCents: ord.totalCents,
      refundedCents: ord.refundedCents,
      gatewayFeeCents,
      currency: ord.currency,
      proofReference: ord.proofReference,
      proofFileKey: ord.proofFileKey ?? null,
      createdAt: ord.createdAt,
      productName: prod?.name,
      isRenewal,
      quantity: ord.quantity ?? 1,
      shippingCents: ord.shippingCents ?? 0,
      shippingAddress: (() => {
        if (!ord.shippingAddressJson) return null;
        try {
          return JSON.parse(ord.shippingAddressJson);
        } catch {
          return null;
        }
      })(),
      shippingStatus: ord.shippingStatus ?? null,
      trackingCarrier: ord.trackingCarrier ?? null,
      trackingNumber: ord.trackingNumber ?? null,
      license: lic
        ? {
            licenseKey: lic.licenseKey,
            status: lic.status,
            seatLimit: lic.seatLimit,
            expiresAt: lic.expiresAt,
          }
        : null,
    };
  })();

  const TAB_TITLES: Record<DashboardTab, string> = {
    orders: isEs ? "Inicio" : "Overview",
    products:
      activeStore?.storeType === "physical"
        ? isEs ? "Productos e Inventario" : "Products & Inventory"
        : isEs ? "Productos & Archivos" : "Products & Files",
    customers: isEs ? "Clientes" : "Customers",
    licenses: isEs ? "Licencias" : "Licenses",
    coupons: isEs ? "Cupones" : "Coupons",
    gateways: isEs ? "Pasarelas de Pago" : "Payment Gateways",
    developers: "API & Webhooks",
    settings: isEs ? "Tienda & Marca" : "Store & Brand",
    security: isEs ? "Seguridad & Auditoría" : "Security & Audit",
    setup: isEs ? "Puesta en marcha" : "Getting Started",
    pro: isEs ? "Multi-tienda & Pro" : "Multi-store & Pro",
  };

  function selectTab(nextTab: DashboardTab) {
    setTab(nextTab);
    setFeedback("");
    setError("");
    setMobileNavOpen(false);
    setQuickAddOpen(false);
    setStoreMenuOpen(false);
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `/dashboard?store=${encodeURIComponent(selectedStoreId)}&tab=${encodeURIComponent(nextTab)}`,
      );
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5">
      <div className="space-y-6">
        {/* Brand */}
          <div className="flex items-center justify-between px-2">
            <Link
              href={`/dashboard?store=${encodeURIComponent(selectedStoreId)}`}
              onClick={() => selectTab("orders")}
            >
              <BrandLogo size="md" />
            </Link>
            <div className="flex items-center gap-1.5">
              <LanguageToggle initialLocale={props.locale} />
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${
                  props.initialLicense.valid
                    ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {props.initialLicense.valid ? "PRO" : "CORE"}
              </span>
            </div>
          </div>

        {/* Navigation */}
        <nav className="space-y-1.5 text-[13.5px]">
          <button
            type="button"
            onClick={() => selectTab("orders")}
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 font-medium transition-all ${
              tab === "orders"
                ? "bg-emerald-50 font-semibold text-emerald-900 ring-1 ring-emerald-200/70"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className={`h-4 w-4 ${tab === "orders" ? "text-emerald-600" : "text-slate-400"}`}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5.5v-6.5h-5V21H4a1 1 0 01-1-1v-9.5z"
              />
            </svg>
            <span>{isEs ? "Inicio" : "Overview"}</span>
          </button>

          {/* Store group (collapsible with vertical tree line) */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setStoreGroupOpen((v) => !v)}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span className="flex items-center gap-2.5">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-4 w-4 text-emerald-600"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3 9l1.5-5h15L21 9M4 9h16v10a1 1 0 01-1 1H5a1 1 0 01-1-1V9z"
                  />
                </svg>
                <span>{isEs ? "Tienda" : "Store"}</span>
              </span>
              <span className="text-[10px] text-slate-400">
                {storeGroupOpen ? "▴" : "▾"}
              </span>
            </button>

            {storeGroupOpen && (
              <div className="ml-5 mt-1 space-y-0.5 border-l border-slate-200/90 pl-3">
                {(
                  [
                    ["products", isEs ? "Productos" : "Products", props.initialProducts.length],
                    ["customers", isEs ? "Clientes" : "Customers", props.crmCustomers?.length ?? 0],
                    ...(activeStore?.storeType !== "physical"
                      ? ([
                          ["licenses", isEs ? "Licencias" : "Licenses", props.initialLicenses.length],
                        ] as const)
                      : []),
                    ["coupons", isEs ? "Cupones" : "Coupons", props.initialCoupons.length],
                    ["gateways", isEs ? "Pasarelas" : "Gateways", enabledGatewaysCount],
                  ] as const
                ).map(([id, label, count]) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectTab(id)}
                      className={`group relative flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition-all ${
                        active
                          ? "bg-emerald-50 font-semibold text-emerald-900"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <span
                        className={`absolute -left-[15.5px] h-1.5 w-1.5 rounded-full transition-colors ${
                          active
                            ? "bg-emerald-500 ring-2 ring-white"
                            : "bg-slate-300 group-hover:bg-emerald-400"
                        }`}
                      />
                      <span>{label}</span>
                      {id === "gateways" ? (
                        <span
                          className={`h-2 w-2 rounded-full ${
                            enabledGatewaysCount > 0
                              ? "bg-emerald-500"
                              : "bg-amber-400"
                          }`}
                          title={
                            enabledGatewaysCount > 0
                              ? isEs
                                ? `${enabledGatewaysCount} activa(s)`
                                : `${enabledGatewaysCount} active`
                              : isEs
                                ? "Sin pasarela activa"
                                : "No active gateway"
                          }
                        />
                      ) : count > 0 ? (
                        <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                          {count}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Platform & Integrations group */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setPlatformGroupOpen((v) => !v)}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span className="flex items-center gap-2.5">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-4 w-4 text-teal-600"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"
                  />
                </svg>
                <span>{isEs ? "Plataforma" : "Platform"}</span>
              </span>
              <span className="text-[10px] text-slate-400">
                {platformGroupOpen ? "▴" : "▾"}
              </span>
            </button>

            {platformGroupOpen && (
              <div className="ml-5 mt-1 space-y-0.5 border-l border-slate-200/90 pl-3">
                {(
                  [
                    ["setup", isEs ? "Puesta en marcha" : "Getting Started"],
                    ["developers", "API & Webhooks"],
                    ["settings", isEs ? "Tienda & Marca" : "Store & Brand"],
                    ["security", isEs ? "Seguridad & Auditoría" : "Security & Audit"],
                    ["pro", isEs ? "Multi-tienda & Pro" : "Multi-store & Pro"],
                  ] as const
                ).map(([id, label]) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectTab(id)}
                      className={`group relative flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition-all ${
                        active
                          ? "bg-emerald-50 font-semibold text-emerald-900"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <span
                        className={`absolute -left-[15.5px] h-1.5 w-1.5 rounded-full transition-colors ${
                          active
                            ? "bg-emerald-500 ring-2 ring-white"
                            : "bg-slate-300 group-hover:bg-sky-400"
                        }`}
                      />
                      <span>{label}</span>
                      {id === "setup" && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ring-1 ${
                            setupPct === 100
                              ? "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/20 dark:text-emerald-300 dark:ring-emerald-400/30"
                              : "bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-500/20 dark:text-amber-300 dark:ring-amber-400/30"
                          }`}
                        >
                          {setupPct}%
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </nav>
      </div>

      {/* Sidebar Bottom Footer */}
      <div className="space-y-3 pt-4">
        {enabledGatewaysCount === 0 && (
          <div className="rounded-xl border border-sky-200/80 bg-gradient-to-br from-sky-50/90 to-emerald-50/70 p-3 text-xs leading-relaxed text-sky-950">
            <p>
              <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-sky-500 align-middle" />
              {isEs
                ? "Activa al menos una pasarela para comenzar a cobrar."
                : "Enable at least one gateway to start accepting payments."}{" "}
              <button
                type="button"
                onClick={() => selectTab("gateways")}
                className="font-semibold text-teal-800 underline underline-offset-2 hover:text-teal-950"
              >
                {isEs ? "Configurar pasarelas" : "Configure gateways"}
              </button>
            </p>
          </div>
        )}

        {activeStore && (
          <Link
            href={`/store/${activeStore.slug}`}
            target="_blank"
            className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-teal-200 hover:bg-teal-50/50 hover:text-teal-900"
          >
            <span>{isEs ? "Ver tienda pública" : "View storefront"}</span>
            <span>↗</span>
          </Link>
        )}

        <ThemeToggle variant="switch" locale={props.locale} />

        {/* Custom Store Switcher Popover (zero native OS select) */}
        <div className="relative rounded-xl border border-slate-200/90 bg-white p-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          {storeMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setStoreMenuOpen(false)}
              />
              <div className="absolute bottom-full left-0 right-0 z-40 mb-2 overflow-hidden rounded-xl border border-slate-200/90 bg-white p-1.5 shadow-[0_12px_32px_rgba(15,23,42,0.12)]">
                <p className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {isEs ? "Tus tiendas" : "Your stores"} ({props.stores.length})
                </p>
                <div className="max-h-56 space-y-0.5 overflow-y-auto">
                  {props.stores.map((s) => {
                    const isCurrent = s.id === selectedStoreId;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setStoreMenuOpen(false);
                          if (!isCurrent) {
                            window.location.assign(
                              `/dashboard?store=${encodeURIComponent(s.id)}&tab=${encodeURIComponent(tab)}`,
                            );
                          }
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
                          isCurrent
                            ? "bg-emerald-50 text-emerald-950"
                            : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {s.logoUrl ? (
                          <img
                            src={s.logoUrl}
                            alt={s.name}
                            className="h-6 w-6 shrink-0 rounded-md border border-slate-200 object-cover"
                          />
                        ) : (
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-white"
                            style={{
                              background: `linear-gradient(135deg, ${s.primaryColor || "#0d9488"}, #0284c7)`,
                            }}
                          >
                            {s.name.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-semibold">
                              {s.name}
                            </span>
                            {s.isDefault && (
                              <span className="shrink-0 rounded-full bg-teal-100/80 px-1.5 py-0.5 text-[9px] font-semibold text-teal-800">
                                ★
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[10px] text-slate-400">
                            {s.defaultCurrency} · /{s.slug}
                          </p>
                        </div>
                        {isCurrent && (
                          <span className="shrink-0 text-xs font-bold text-teal-600">
                            ✓
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1 border-t border-slate-100 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setStoreMenuOpen(false);
                      selectTab("pro");
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-teal-700 hover:bg-teal-50/70"
                  >
                    <span>＋</span>{" "}
                    {isEs ? "Administrar tiendas" : "Manage stores"}
                  </button>
                </div>
              </div>
            </>
          )}

          <button
            type="button"
            aria-label={isEs ? "Cambiar de tienda" : "Switch store"}
            onClick={() => setStoreMenuOpen((v) => !v)}
            className="flex w-full items-center gap-2.5 rounded-lg p-1 text-left transition hover:bg-slate-50"
          >
            {activeStore?.logoUrl ? (
              <img
                src={activeStore.logoUrl}
                alt={activeStore.name}
                className="h-7 w-7 shrink-0 rounded-lg border border-slate-200 object-cover"
              />
            ) : (
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                style={{
                  background: `linear-gradient(135deg, ${activeStore?.primaryColor || "#0d9488"}, #0284c7)`,
                }}
              >
                {(activeStore?.name || "P").slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-800">
                {activeStore?.name || (isEs ? "Mi tienda" : "My store")}
              </p>
              <p className="truncate text-[10px] text-slate-400">
                {activeStore?.defaultCurrency || "GTQ"}
                {activeStore?.isDefault
                  ? isEs
                    ? " · Principal"
                    : " · Default"
                  : ""}
              </p>
            </div>
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              className="h-4 w-4 shrink-0 text-slate-400"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M7 8l3-3 3 3M7 12l3 3 3-3"
              />
            </svg>
          </button>

          <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500">
            <span className="truncate pr-2" title={props.user.email}>
              {props.user.email}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="shrink-0 font-medium text-slate-500 hover:text-rose-600"
            >
              {isEs ? "Salir" : "Sign out"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#fafafa] lg:flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-64 lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-slate-200/80 lg:bg-white">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 h-full w-72 max-w-[85vw] overflow-y-auto bg-white shadow-xl">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Right Main Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Airy Top Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Abrir menú"
                onClick={() => setMobileNavOpen(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 lg:hidden"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-4 w-4"
                >
                  <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </button>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                  {TAB_TITLES[tab]}
                </h1>
              </div>
            </div>

            <div className="relative flex items-center gap-2.5">
              {tab === "orders" && (
                <button
                  type="button"
                  onClick={() => setShowCustomize((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    showCustomize
                      ? "border-teal-300 bg-teal-50 text-teal-800"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <span>⚙</span>
                  <span className="hidden sm:inline">
                    {isEs ? "Personalizar" : "Customize"}
                  </span>
                </button>
              )}

              {activeStore && (
                <Link
                  href={`/store/${activeStore.slug}`}
                  target="_blank"
                  title={isEs ? "Abrir tienda pública" : "Open public storefront"}
                  className="hidden h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition-colors hover:border-sky-200 hover:bg-sky-50/50 hover:text-sky-800 sm:inline-flex"
                >
                  <span>{isEs ? "Tienda" : "Storefront"}</span>
                  <span>↗</span>
                </Link>
              )}

              <ThemeToggle variant="icon" locale={props.locale} />

              {/* Circular Jade Quick Action "+" button */}
              <button
                type="button"
                aria-label={isEs ? "Acciones rápidas" : "Quick actions"}
                onClick={() => setQuickAddOpen((v) => !v)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600 text-lg font-medium text-white shadow-sm transition-all hover:scale-[1.03] hover:bg-emerald-500 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                +
              </button>

              {quickAddOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setQuickAddOpen(false)}
                  />
                  <div className="absolute right-0 top-12 z-40 w-52 rounded-xl border border-slate-200/90 bg-white p-1.5 text-xs shadow-[0_12px_32px_rgba(15,23,42,0.12)]">
                  <p className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {isEs ? "Crear rápido" : "Quick create"}
                  </p>
                  <button
                    type="button"
                    onClick={() => selectTab("products")}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900"
                  >
                    <span className="text-teal-600">＋</span>{" "}
                    {isEs ? "Nuevo producto" : "New product"}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab("licenses")}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900"
                  >
                    <span className="text-sky-600">＋</span>{" "}
                    {isEs ? "Emitir licencia" : "Issue license"}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab("coupons")}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900"
                  >
                    <span className="text-emerald-600">＋</span>{" "}
                    {isEs ? "Nuevo cupón" : "New coupon"}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab("gateways")}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-900"
                  >
                    <span className="text-sky-600">⚡</span>{" "}
                    {isEs ? "Conectar pasarela" : "Connect gateway"}
                  </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-7 sm:px-8">
          {props.demoMode && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900">
              <span>
                <strong>
                  {isEs ? "⚡ Modo Demo en vivo:" : "⚡ Live Demo Mode:"}
                </strong>{" "}
                {isEs
                  ? "Explora libremente las 2 tiendas, CRM, Drawer de órdenes y funciones Pro. Guardar cambios está deshabilitado en la demo."
                  : "Explore both stores, CRM, order drawer, and all Pro features freely. Saving or deleting data is disabled in demo mode."}
              </span>
              <a
                href="https://payflan.com"
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 font-bold text-teal-800 underline hover:text-teal-950"
              >
                {isEs ? "Desplegar mi PayFlan →" : "Deploy your own →"}
              </a>
            </div>
          )}

          {feedback && (
            <div className="mb-5 flex items-center justify-between rounded-xl border border-emerald-200/80 bg-emerald-50/90 px-4 py-3 text-sm font-medium text-emerald-900">
              <span>{feedback}</span>
              <button
                type="button"
                onClick={() => setFeedback("")}
                className="ml-3 text-xs text-emerald-700 hover:text-emerald-950"
              >
                ✕
              </button>
            </div>
          )}
          {error && (
            <div className="mb-5 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError("")}
                className="ml-3 text-xs text-rose-600 hover:text-rose-900"
              >
                ✕
              </button>
            </div>
          )}

          {!props.demoMode &&
            activeStore &&
            !wizardBannerDismissed &&
            (props.initialProducts.length === 0 ||
              !props.configuredGateways.some((g) => g.enabled)) && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50/90 via-teal-50/70 to-amber-50/60 px-5 py-4 shadow-2xs">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                    ⚡ {isEs ? "Puesta en marcha rápida" : "Quick start"}
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-slate-900">
                    {isEs
                      ? "Configura tu tienda, pasarela y primer producto en 2 minutos"
                      : "Set up your store, payment gateway & first product in 2 minutes"}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {props.configuredGateways.some((g) => g.enabled)
                      ? isEs
                        ? "Pasarela lista · Solo falta publicar tu primer producto."
                        : "Gateway connected · Just publish your first product."
                      : props.initialProducts.length > 0
                        ? isEs
                          ? "Producto listo · Conecta una pasarela para empezar a cobrar."
                          : "Product published · Connect a gateway to accept payments."
                        : isEs
                          ? "Te guiamos paso a paso sin tocar código."
                          : "Step-by-step guided setup with zero guesswork."}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSetupWizardOpen(true)}
                    className="btn-primary rounded-xl px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:brightness-105"
                  >
                    {isEs ? "Iniciar asistente →" : "Launch setup wizard →"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWizardBannerDismissed(true)}
                    aria-label={isEs ? "Ocultar" : "Dismiss"}
                    className="rounded-lg p-1.5 text-xs text-slate-400 hover:bg-white/70 hover:text-slate-700"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}

          {/* TAB 1: ORDERS & ANALYTICS */}
          {tab === "orders" && (
            <div className="space-y-6">
              {showCustomize && (
                <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-teal-200/70 bg-gradient-to-r from-emerald-50/50 to-sky-50/50 px-4 py-3 text-xs">
                  <span className="font-bold text-slate-800">
                    {isEs ? "Mostrar módulos en Inicio:" : "Show modules on Overview:"}
                  </span>
                  <label className="flex cursor-pointer items-center gap-1.5 text-slate-700">
                    <input
                      type="checkbox"
                      checked={dashPrefs.chart}
                      onChange={() => toggleDashPref("chart")}
                      className="accent-teal-600"
                    />
                    {isEs ? "Gráfica de ingresos" : "Revenue chart"}
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 text-slate-700">
                    <input
                      type="checkbox"
                      checked={dashPrefs.kpis}
                      onChange={() => toggleDashPref("kpis")}
                      className="accent-teal-600"
                    />
                    {isEs ? "Tarjetas resumen" : "Summary KPI cards"}
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 text-slate-700">
                    <input
                      type="checkbox"
                      checked={dashPrefs.ordersTable}
                      onChange={() => toggleDashPref("ordersTable")}
                      className="accent-teal-600"
                    />
                    {isEs ? "Órdenes recientes" : "Recent orders"}
                  </label>
                </div>
              )}

              {/* Contextual onboarding banner when no gateway is enabled and quick-start banner is dismissed */}
              {enabledGatewaysCount === 0 && (wizardBannerDismissed || props.demoMode) && (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-teal-200/70 bg-gradient-to-r from-emerald-50/80 via-teal-50/60 to-sky-50/80 px-5 py-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {isEs
                        ? "Conecta una pasarela de pago para aceptar pagos"
                        : "Connect a payment gateway to accept payments"}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {isEs
                        ? "Tus clientes pagan directo a tu cuenta — PayFlan nunca retiene tus fondos."
                        : "Customers pay directly to your account — PayFlan never holds your funds."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab("gateways")}
                    className="rounded-lg btn-primary px-4 py-2 text-xs font-medium text-white shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105"
                  >
                    {isEs ? "Conectar pasarelas" : "Connect gateways"}
                  </button>
                </div>
              )}

              {/* Hero SalesChart front-and-center */}
              {dashPrefs.chart && (
                <SalesChart
                  locale={props.locale}
                  storeId={selectedStoreId}
                  brandColor={activeStore?.primaryColor || "#0d9488"}
                  defaultCurrency={activeStore?.defaultCurrency || "GTQ"}
                  orders={props.initialOrders}
                  products={props.initialProducts.map((p) => ({
                    id: p.id,
                    name: p.name,
                  }))}
                />
              )}

              {props.multiStoreSummary && (
                <section className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                        {isEs ? "Resumen consolidado" : "Consolidated summary"} ·{" "}
                        {props.multiStoreSummary.storeCount}{" "}
                        {isEs ? "tiendas" : "stores"}
                      </p>
                      <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                        {Object.keys(props.multiStoreSummary.netByCurrency)
                          .length === 0 ? (
                          <span className="text-xl font-extrabold text-slate-900 tabular-nums">
                            {formatMoney(0, activeStore?.defaultCurrency || "USD")}
                          </span>
                        ) : (
                          Object.entries(
                            props.multiStoreSummary.netByCurrency,
                          ).map(([cur, t]) => (
                            <span
                              key={cur}
                              className="text-xl font-extrabold text-slate-900 tabular-nums"
                            >
                              {formatMoney(t.netCents, cur)}{" "}
                              <span className="text-xs font-medium text-slate-500">
                                {isEs ? "neto" : "net"}
                              </span>
                            </span>
                          ))
                        )}
                        <span className="text-xs font-medium text-slate-600">
                          · {props.multiStoreSummary.totalPaidOrders}{" "}
                          {isEs
                            ? "orden(es) pagadas en total"
                            : "paid order(s) total"}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {props.multiStoreSummary.perStore.map((st) => {
                        const isCurrent = st.id === selectedStoreId;
                        const summaryText = Object.entries(st.netByCurrency)
                          .map(([c, cents]) => formatMoney(cents, c))
                          .join(" + ");
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() =>
                              router.push(`/dashboard?store=${st.id}`)
                            }
                            className={`rounded-xl border px-3 py-1.5 text-left text-xs transition ${
                              isCurrent
                                ? "border-emerald-400 bg-white font-semibold text-slate-900 shadow-2xs"
                                : "border-slate-200/80 bg-white/70 text-slate-600 hover:bg-white hover:text-slate-900"
                            }`}
                          >
                            <span className="font-semibold">{st.name}</span>
                            <span className="ml-1.5 text-[11px] text-slate-500 tabular-nums">
                              {summaryText || (isEs ? "0 ventas" : "0 sales")} (
                              {st.paidOrders})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>
              )}

              {dashPrefs.kpis && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {isEs ? "Ganancia neta" : "Net earnings"}
                      </p>
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    </div>
                    <div className="mt-2.5 space-y-1.5">
                      {Object.keys(revenueByCurrency).length === 0 ? (
                        <>
                          <p className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                            {formatMoney(0, activeStore?.defaultCurrency || "USD")}
                          </p>
                          <p className="text-xs text-slate-500">
                            {isEs
                              ? "Sin comisiones de pasarela"
                              : "Excluding gateway fees"}
                          </p>
                        </>
                      ) : (
                        Object.entries(revenueByCurrency).map(([cur, totals]) => (
                          <div key={cur}>
                            <p className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                              {formatMoney(totals.netCents, cur)}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                              {totals.feeCents > 0
                                ? isEs
                                  ? `Bruto: ${formatMoney(totals.grossCents, cur)} · Comisión: ${formatMoney(totals.feeCents, cur)}`
                                  : `Gross: ${formatMoney(totals.grossCents, cur)} · Fees: ${formatMoney(totals.feeCents, cur)}`
                                : isEs
                                  ? `Bruto cobrado: ${formatMoney(totals.grossCents, cur)}`
                                  : `Gross collected: ${formatMoney(totals.grossCents, cur)}`}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {isEs ? "Órdenes pagadas" : "Paid orders"}
                      </p>
                      {paidOrdersDeltaPct !== null ? (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            paidOrdersDeltaPct >= 0
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {paidOrdersDeltaPct >= 0 ? "↑" : "↓"}{" "}
                          {Math.abs(paidOrdersDeltaPct)}% 30d
                        </span>
                      ) : (
                        <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                      )}
                    </div>
                    <p className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                      {paidOrders.length}
                    </p>
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {Object.entries(revenueByGateway)
                        .map(([gw, count]) => `${gw}: ${count}`)
                        .join(" · ") || (isEs ? "Sin ventas aún" : "No sales yet")}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {isEs ? "MRR estimado" : "Estimated MRR"}
                      </p>
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                    </div>
                    <p className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                      {formatMoney(
                        props.activeMrrCents ?? 0,
                        activeStore?.defaultCurrency || "GTQ",
                      )}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {isEs
                        ? "Suscripciones activas recurrentes"
                        : "Active recurring subscriptions"}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {isEs ? "Por verificar" : "Pending review"}
                      </p>
                      <span className="h-2.5 w-2.5 rounded-full bg-teal-500" />
                    </div>
                    <p className="mt-2.5 text-2xl font-bold tracking-tight text-sky-700 tabular-nums">
                      {pendingReviewOrders.length}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {isEs
                        ? "Aprobación en 1 clic con entrega automática"
                        : "1-click approval with automatic delivery"}
                    </p>
                  </div>
                </div>
              )}

              {dashPrefs.ordersTable && (
                <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold">
                  {isEs ? "Órdenes recientes" : "Recent orders"}
                </h2>
                {selectedStoreId && (
                  <a
                    href={`/api/orders/export?storeId=${encodeURIComponent(selectedStoreId)}`}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {isEs ? "⬇ Exportar CSV" : "⬇ Export CSV"}
                  </a>
                )}
              </div>
              {props.initialOrders.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  {isEs
                    ? "Aún no hay órdenes. Configura una pasarela y crea tu primer producto."
                    : "No orders yet. Configure a payment gateway and create your first product."}
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="py-2.5 pr-4">{isEs ? "Orden" : "Order"}</th>
                        <th className="py-2.5 pr-4">{isEs ? "Cliente" : "Customer"}</th>
                        <th className="py-2.5 pr-4">{isEs ? "Pasarela" : "Gateway"}</th>
                        <th className="py-2.5 pr-4">{isEs ? "Total" : "Total"}</th>
                        <th className="py-2.5 pr-4">{isEs ? "Estado" : "Status"}</th>
                        <th className="py-2.5">{isEs ? "Acciones" : "Actions"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100/90">
                      {props.initialOrders.map((order) => {
                        const statusStyle =
                          order.status === "paid"
                            ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80"
                            : order.status === "awaiting_verification"
                              ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200/80"
                              : order.status === "refunded" ||
                                  order.status === "cancelled" ||
                                  order.status === "failed"
                                ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200/80"
                                : "bg-amber-50 text-amber-700 ring-1 ring-amber-200/80";
                        const dotStyle =
                          order.status === "paid"
                            ? "bg-emerald-500"
                            : order.status === "awaiting_verification"
                              ? "bg-sky-500"
                              : order.status === "refunded" ||
                                  order.status === "cancelled" ||
                                  order.status === "failed"
                                ? "bg-rose-500"
                                : "bg-amber-500";
                        return (
                        <tr
                          key={order.id}
                          onClick={() => setSelectedDrawerOrderId(order.id)}
                          className="cursor-pointer transition-colors hover:bg-slate-50/70"
                        >
                          <td className="py-3.5 pr-4 font-mono text-xs font-semibold">
                            <span className="text-teal-700 hover:text-sky-700 hover:underline">
                              {order.orderNumber}
                            </span>
                          </td>
                          <td className="py-3.5 pr-4 text-slate-700">{order.customerEmail}</td>
                          <td className="py-3.5 pr-4 capitalize text-slate-600">
                            {order.gatewayProvider.replace(/_/g, " ")}
                          </td>
                          <td className="py-3.5 pr-4 font-semibold text-slate-900 tabular-nums">
                            {formatMoney(order.totalCents, order.currency)}
                          </td>
                          <td className="py-3.5 pr-4">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyle}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${dotStyle}`} />
                              {order.status}
                            </span>
                            {order.proofReference && (
                              <span className="ml-2 text-xs text-slate-400">
                                Ref: {order.proofReference}
                              </span>
                            )}
                            {order.proofFileKey && (
                              <a
                                href={`/api/orders/${order.id}/proof`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="ml-2 inline-flex items-center gap-1 rounded-md border border-teal-200/80 bg-emerald-50/70 px-2 py-0.5 text-[11px] font-semibold text-teal-800 hover:bg-emerald-100/80"
                              >
                                {isEs ? "Ver boleta ↗" : "View receipt ↗"}
                              </a>
                            )}
                          </td>
                          <td
                            className="flex gap-2 py-3.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {order.status === "awaiting_verification" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleApproveOrder(order.id)}
                                  className="rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 px-3 py-1 text-xs font-semibold text-white shadow-2xs hover:opacity-95"
                                >
                                  {isEs ? "Aprobar" : "Approve"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleRejectOrder(order.id)}
                                  className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                                >
                                  {isEs ? "Rechazar" : "Reject"}
                                </button>
                              </>
                            )}
                            {order.status === "paid" && (
                              <button
                                type="button"
                                onClick={() => void handleRefundOrder(order.id)}
                                className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                              >
                                {isEs ? "Reembolsar" : "Refund"}
                              </button>
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            )}
          </div>
        )}

        {/* TAB 2: PRODUCTS, VARIANTS & DIGITAL FILES */}
        {tab === "products" && (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={handleCreateProduct}
                className="space-y-4 rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold">
                    {isEs ? "Nuevo producto" : "New product"}
                  </h2>
                  <div className="flex flex-wrap gap-1.5">
                    {props.webhookCatalogProviders.map((provider) => (
                      <div
                        key={provider.sourceEndpointId}
                        className="flex flex-wrap gap-1.5"
                      >
                        {provider.presets.length > 1 && (
                          <button
                            type="button"
                            disabled={
                              installingCatalogId === provider.sourceEndpointId
                            }
                            onClick={() =>
                              void handleInstallWebhookCatalog(provider)
                            }
                            className="rounded-lg btn-primary shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-60"
                          >
                            {installingCatalogId === provider.sourceEndpointId
                              ? isEs
                                ? "Instalando..."
                                : "Installing..."
                              : `⚡ ${provider.installAllLabel || (isEs ? `Auto-crear ${provider.providerName}` : `Auto-create ${provider.providerName}`)}`}
                          </button>
                        )}
                        {provider.presets.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => applyWebhookPreset(preset)}
                            className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                          >
                            + {preset.buttonLabel}
                          </button>
                        ))}
                      </div>
                    ))}
                    {props.isLicenseIssuer &&
                      activeStore?.storeType !== "physical" && (
                        <button
                          type="button"
                          onClick={applyPaymentsProPreset}
                          className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          + PayFlan Pro (Ed25519)
                        </button>
                      )}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium">
                    {isEs ? "Nombre" : "Name"}
                  </label>
                  <input
                    required
                    value={prodName}
                    onChange={(e) => {
                      setProdName(e.target.value);
                      setProdSlug(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, "-")
                          .replace(/^-+|-+$/g, ""),
                      );
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    placeholder={
                      activeStore?.storeType === "physical"
                        ? isEs
                          ? "Ej. Camiseta Oversize Negra"
                          : "e.g. Black Oversized T-Shirt"
                        : isEs
                          ? "Licencia Pro Anual"
                          : "Annual Pro License"
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium">
                      {isEs
                        ? "Slug del checkout (/buy/slug)"
                        : "Checkout slug (/buy/slug)"}
                    </label>
                    <input
                      required
                      value={prodSlug}
                      onChange={(e) => setProdSlug(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm"
                      placeholder={
                        activeStore?.storeType === "physical"
                          ? isEs
                            ? "camiseta-oversize-negra"
                            : "black-oversized-tshirt"
                          : isEs
                            ? "licencia-pro-anual"
                            : "annual-pro-license"
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium">
                      {isEs ? "Categoría" : "Category"}
                    </label>
                    <input
                      value={prodCategory}
                      onChange={(e) => setProdCategory(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                      placeholder={
                        activeStore?.storeType === "physical"
                          ? isEs
                            ? "Ropa, Accesorios, Café, Hogar..."
                            : "Apparel, Accessories, Coffee, Home..."
                          : isEs
                            ? "Software, Licencias, Cursos..."
                            : "Software, Licenses, Courses..."
                      }
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium">
                    {isEs ? "Descripción" : "Description"}
                  </label>
                  <textarea
                    rows={2}
                    value={prodDescription}
                    onChange={(e) => setProdDescription(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    placeholder={
                      isEs
                        ? "Describe qué incluye tu producto..."
                        : "Describe what your product includes..."
                    }
                  />
                </div>
                {activeStore?.storeType !== "digital" && (
                  <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={prodIsPhysical}
                        onChange={(e) => setProdIsPhysical(e.target.checked)}
                        className="accent-emerald-600"
                      />
                      {isEs
                        ? "Producto físico (solicitar dirección de envío, WhatsApp y controlar stock)"
                        : "Physical product (collect shipping address, WhatsApp, and track inventory)"}
                    </label>
                    {prodIsPhysical && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600">
                            {isEs
                              ? "Stock disponible (vacío = ilimitado)"
                              : "Available stock (blank = unlimited)"}
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={prodStock}
                            onChange={(e) => setProdStock(e.target.value)}
                            placeholder={isEs ? "Ej. 25" : "e.g. 25"}
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600">
                            {isEs
                              ? `Costo de envío (${prodCurrency} · 0 = gratis)`
                              : `Shipping cost (${prodCurrency} · 0 = free)`}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={prodShipping}
                            onChange={(e) => setProdShipping(e.target.value)}
                            placeholder={isEs ? "Ej. 35.00" : "e.g. 5.00"}
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <div className="space-y-2">
                  <label className="block text-sm font-medium">
                    {isEs
                      ? "Imagen de portada (opcional)"
                      : "Cover image (optional)"}
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    {prodCoverPreview || prodCoverUrl ? (
                      <img
                        src={prodCoverPreview || prodCoverUrl}
                        alt={isEs ? "Vista previa portada" : "Cover preview"}
                        className="h-12 w-20 rounded-lg border border-slate-200 object-cover"
                      />
                    ) : null}
                    <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-[0_1px_1px_rgba(15,23,42,0.03)] transition hover:border-teal-300 hover:bg-teal-50/50 hover:text-teal-900">
                      {isEs
                        ? "📤 Subir imagen (PNG, JPG, WEBP, SVG)"
                        : "📤 Upload image (PNG, JPG, WEBP, SVG)"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          if (prodCoverPreview) URL.revokeObjectURL(prodCoverPreview);
                          setProdCoverFile(file);
                          setProdCoverPreview(file ? URL.createObjectURL(file) : "");
                          if (file) setProdCoverUrl("");
                        }}
                      />
                    </label>
                    {prodCoverFile && (
                      <button
                        type="button"
                        onClick={() => {
                          if (prodCoverPreview) URL.revokeObjectURL(prodCoverPreview);
                          setProdCoverFile(null);
                          setProdCoverPreview("");
                        }}
                        className="rounded-lg border border-rose-200/80 bg-rose-50/70 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100/90"
                      >
                        {isEs ? "Quitar" : "Remove"} ({prodCoverFile.name})
                      </button>
                    )}
                  </div>
                  {!prodCoverFile && (
                    <input
                      type="url"
                      value={prodCoverUrl}
                      onChange={(e) => setProdCoverUrl(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                      placeholder={
                        isEs
                          ? "O pega una URL externa: https://.../portada.png"
                          : "Or paste an external URL: https://.../cover.png"
                      }
                    />
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium">
                    {isEs
                      ? "Notas de entrega post-compra (opcional)"
                      : "Post-purchase delivery notes (optional)"}
                  </label>
                  <textarea
                    rows={2}
                    value={prodDeliveryContent}
                    onChange={(e) => setProdDeliveryContent(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                    placeholder={
                      prodIsPhysical
                        ? isEs
                          ? "Ej. Tiempo estimado de envío, horario de entrega o instrucciones..."
                          : "e.g. Estimated shipping time, delivery hours, or instructions..."
                        : isEs
                          ? "Enlace de MEGA, Dropbox, Drive, Notion, comunidad o instrucciones (los https:// se vuelven clicables en el recibo, correo y portal)..."
                          : "MEGA, Dropbox, Drive, Notion, community link or instructions (https:// URLs become clickable in receipts, emails, and the portal)..."
                    }
                  />
                </div>
                <div
                  className={`grid gap-3 ${
                    prodIsPhysical || activeStore?.storeType === "physical"
                      ? "grid-cols-2"
                      : "grid-cols-3"
                  }`}
                >
                  <div>
                    <label className="block text-sm font-medium">
                      {isEs ? "Precio" : "Price"}
                    </label>
                    <input
                      required
                      type="number"
                      step="0.01"
                      min="0"
                      value={prodPrice}
                      onChange={(e) => setProdPrice(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium">
                      {isEs ? "Moneda" : "Currency"}
                    </label>
                    <div className="mt-1">
                      <CustomSelect
                        ariaLabel={isEs ? "Moneda" : "Currency"}
                        value={prodCurrency}
                        onChange={setProdCurrency}
                        options={[
                          { value: "GTQ", label: "GTQ" },
                          { value: "USD", label: "USD" },
                          { value: "MXN", label: "MXN" },
                        ]}
                      />
                    </div>
                  </div>
                  {!prodIsPhysical && activeStore?.storeType !== "physical" && (
                    <div>
                      <label className="block text-sm font-medium">
                        {isEs ? "Modelo" : "Pricing model"}
                      </label>
                      <div className="mt-1">
                        <CustomSelect
                          ariaLabel={isEs ? "Modelo" : "Pricing model"}
                          value={prodModel}
                          onChange={(v) =>
                            setProdModel(v as "one_time" | "subscription" | "pwyw")
                          }
                          options={[
                            { value: "one_time", label: isEs ? "Pago único" : "One-time" },
                            { value: "subscription", label: isEs ? "Suscripción" : "Subscription" },
                            { value: "pwyw", label: isEs ? "Paga lo que quieras" : "Pay what you want" },
                          ]}
                        />
                      </div>
                    </div>
                  )}
                </div>
                {!prodIsPhysical && activeStore?.storeType !== "physical" && (
                  <>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={prodLicense}
                        onChange={(e) => setProdLicense(e.target.checked)}
                      />
                      {isEs
                        ? "Generar llave de licencia automáticamente al pagarse"
                        : "Automatically generate a license key upon payment"}
                    </label>
                    {prodLicense && (
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        {isEs ? "Prefijo (ej. PRO)" : "Prefix (e.g. PRO)"}
                      </label>
                      <input
                        value={prodLicensePrefix}
                        onChange={(e) =>
                          setProdLicensePrefix(e.target.value.toUpperCase())
                        }
                        maxLength={8}
                        placeholder="PRO"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Plan (pro / team)
                      </label>
                      <input
                        value={prodLicensePlan}
                        onChange={(e) => setProdLicensePlan(e.target.value)}
                        placeholder="pro"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        {isEs ? "Asientos (∞)" : "Seats (∞)"}
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={prodSeatLimit}
                        onChange={(e) => setProdSeatLimit(e.target.value)}
                        placeholder="8"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    {props.isLicenseIssuer && (
                      <div className="col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-600">
                          {isEs ? "Formato de emisión" : "Issuance format"}
                        </label>
                        <div className="mt-1">
                          <CustomSelect
                            size="sm"
                            ariaLabel={isEs ? "Formato de emisión" : "Issuance format"}
                            value={prodLicenseFormat}
                            onChange={(v) =>
                              setProdLicenseFormat(v as "key" | "ed25519_pro")
                            }
                            options={[
                              {
                                value: "key",
                                label: `${isEs ? "Llave estándar" : "Standard key"} (${prodLicensePrefix || "PAY"}${prodLicensePlan ? `-${prodLicensePlan.toUpperCase()}` : ""}-XXXXXXXX-...)`,
                              },
                              {
                                value: "ed25519_pro",
                                label: isEs
                                  ? "Token firmado Ed25519 (PAYLIC1... para PayFlan Pro)"
                                  : "Ed25519 signed token (PAYLIC1... for PayFlan Pro)",
                              },
                            ]}
                          />
                        </div>
                      </div>
                    )}
                    <div className="col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        {isEs
                          ? "External Product ID (opcional, para tu app externa)"
                          : "External Product ID (optional, for your external app)"}
                      </label>
                      <input
                        value={prodExternalId}
                        onChange={(e) => setProdExternalId(e.target.value)}
                        placeholder={isEs ? "mi-producto-pro" : "my-product-pro"}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div className="col-span-3 space-y-2 border-t border-slate-200 pt-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={prodAllowExtraSeats}
                          onChange={(e) =>
                            setProdAllowExtraSeats(e.target.checked)
                          }
                        />
                        {isEs
                          ? "Permitir cuentas / asientos extra en Checkout (− / +)"
                          : "Allow extra seats / accounts at Checkout (− / +)"}
                      </label>
                      {prodAllowExtraSeats && (
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] text-slate-600">
                              {isEs
                                ? `Precio c/u (${prodCurrency})`
                                : `Price each (${prodCurrency})`}
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={prodExtraSeatPrice}
                              onChange={(e) =>
                                setProdExtraSeatPrice(e.target.value)
                              }
                              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-600">
                              {isEs ? "Tope extra (∞)" : "Max extra (∞)"}
                            </label>
                            <input
                              type="number"
                              min="1"
                              value={prodMaxExtraSeats}
                              onChange={(e) =>
                                setProdMaxExtraSeats(e.target.value)
                              }
                              placeholder={isEs ? "Ej. 6" : "e.g. 6"}
                              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-600">
                              {isEs ? "Etiqueta" : "Label"}
                            </label>
                            <input
                              value={prodExtraSeatLabel}
                              onChange={(e) =>
                                setProdExtraSeatLabel(e.target.value)
                              }
                              placeholder={isEs ? "Cuentas extra" : "Extra seats"}
                              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                    )}
                  </>
                )}
                <button
                  type="submit"
                  className="rounded-lg btn-primary shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 px-5 py-2.5 text-sm font-semibold text-white"
                >
                  {isEs ? "Publicar producto" : "Publish product"}
                </button>
              </form>

              <section className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold">
                    {isEs ? "Productos publicados" : "Published products"} —{" "}
                    {activeStore?.name}
                  </h2>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] text-slate-600">
                    /store/{activeStore?.slug}
                  </span>
                </div>
                <div className="mt-4 space-y-3">
                  {props.initialProducts.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500">
                      {isEs
                        ? "Esta tienda todavía no tiene productos."
                        : "This store has no products yet."}
                    </p>
                  ) : (
                    props.initialProducts.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold">{p.name}</p>
                          {p.orderBumpProductId && (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-200/80">
                              ⚡ Order Bump
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {formatMoney(p.basePriceCents, p.currency)} ·{" "}
                          {p.pricingModel} · {p.files.length}{" "}
                          {isEs ? "archivo(s)" : "file(s)"} ·{" "}
                          {p.variants.length}{" "}
                          {isEs ? "variante(s)" : "variant(s)"}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openManageProduct(p)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {isEs ? "Editar / Archivos" : "Edit / Files"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEmbedCopied(false);
                            setEmbedModalProduct(p);
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-700 hover:border-teal-300 hover:bg-teal-50/50 hover:text-teal-800"
                          title={
                            isEs
                              ? "Copiar código para abrir el checkout en modal desde cualquier web"
                              : "Copy snippet to open checkout in a modal from any website"
                          }
                        >
                          &lt;/&gt; {isEs ? "Incrustar" : "Embed"}
                        </button>
                        <Link
                          href={`/buy/${p.slug}${activeStore ? `?store=${encodeURIComponent(activeStore.slug)}` : ""}`}
                          target="_blank"
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-teal-700 shadow-[0_1px_1px_rgba(15,23,42,0.03)] hover:border-teal-300 hover:bg-teal-50/50"
                        >
                          Checkout →
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleDeleteProduct(p.id, p.name)}
                          className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          {isEs ? "Eliminar" : "Delete"}
                        </button>
                      </div>
                    </div>
                  )))}
                </div>
              </section>
            </div>

            {managingProduct && (
              <section className="rounded-2xl border border-teal-200 bg-white p-6 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h3 className="text-lg font-bold text-slate-900">
                    {isEs ? "Gestionando:" : "Managing:"} {managingProduct.name}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setManagingProductId(null)}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    {isEs ? "Cerrar ✕" : "Close ✕"}
                  </button>
                </div>

                <div className="mt-5 grid gap-6 lg:grid-cols-3">
                  {/* Edit basic fields */}
                  <form onSubmit={handleUpdateProduct} className="space-y-3">
                    <h4 className="text-sm font-bold">
                      {isEs ? "Detalles del producto" : "Product details"}
                    </h4>
                    <input
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      placeholder={isEs ? "Nombre" : "Name"}
                    />
                    <input
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      placeholder={
                        isEs ? "Categoría (ej. Licencias)" : "Category (e.g. Licenses)"
                      }
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          {isEs
                            ? `Precio actual (${managingProduct.currency})`
                            : `Current price (${managingProduct.currency})`}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={editPrice}
                          onChange={(e) => setEditPrice(e.target.value)}
                          className="mt-0.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                          placeholder={isEs ? "Precio" : "Price"}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          {isEs
                            ? "Precio tachado (oferta)"
                            : "Compare-at price (sale)"}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={editCompareAtPrice}
                          onChange={(e) => setEditCompareAtPrice(e.target.value)}
                          className="mt-0.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                          placeholder={isEs ? "Opcional" : "Optional"}
                        />
                      </div>
                    </div>
                    <div className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50/60 p-3">
                      <p className="text-xs font-semibold text-slate-700">
                        {isEs ? "Portada del producto" : "Product cover"}
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {editCoverUrl && (
                          <img
                            src={editCoverUrl}
                            alt={editName}
                            className="h-10 w-16 rounded-md border border-slate-200 object-cover"
                          />
                        )}
                        <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50/50">
                          {uploadingCover
                            ? isEs
                              ? "Subiendo..."
                              : "Uploading..."
                            : isEs
                              ? "📤 Subir PNG / JPG / WEBP"
                              : "📤 Upload PNG / JPG / WEBP"}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                            disabled={uploadingCover}
                            onChange={(e) => void handleUploadProductCover(e)}
                            className="hidden"
                          />
                        </label>
                        {editCoverUrl && (
                          <button
                            type="button"
                            disabled={uploadingCover}
                            onClick={() => void handleRemoveProductCover()}
                            className="rounded-lg border border-rose-200/80 bg-rose-50/70 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100/90"
                          >
                            {isEs ? "Quitar" : "Remove"}
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={editCoverUrl}
                        onChange={(e) => setEditCoverUrl(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                        placeholder={
                          isEs
                            ? "O URL externa: https://.../portada.png"
                            : "Or external URL: https://.../cover.png"
                        }
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      placeholder={isEs ? "Descripción" : "Description"}
                    />
                    <textarea
                      rows={2}
                      value={editDeliveryContent}
                      onChange={(e) => setEditDeliveryContent(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      placeholder={
                        isEs
                          ? "Contenido de entrega post-compra"
                          : "Post-purchase delivery content"
                      }
                    />
                    {!editIsPhysical && activeStore?.storeType !== "physical" && (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          {isEs
                            ? "Repositorio privado GitHub (Pro · opcional)"
                            : "Private GitHub repository (Pro · optional)"}
                        </label>
                        <input
                          value={editGithubRepo}
                          onChange={(e) => setEditGithubRepo(e.target.value)}
                          placeholder={
                            isEs
                              ? "Ej. Juvini1S/mi-boilerplate-privado"
                              : "e.g. owner/private-boilerplate"
                          }
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-xs"
                        />
                      </div>
                    )}
                    <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={editIsPhysical}
                          onChange={(e) => setEditIsPhysical(e.target.checked)}
                          className="accent-emerald-600"
                        />
                        {isEs
                          ? "Producto físico (stock y envío)"
                          : "Physical product (stock & shipping)"}
                      </label>
                      {editIsPhysical && (
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            min="0"
                            value={editStock}
                            onChange={(e) => setEditStock(e.target.value)}
                            placeholder={
                              isEs
                                ? "Stock (vacío = ilimitado)"
                                : "Stock (blank = unlimited)"
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={editShipping}
                            onChange={(e) => setEditShipping(e.target.value)}
                            placeholder={
                              isEs ? "Envío (0 = gratis)" : "Shipping (0 = free)"
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      )}
                    </div>
                    {!editIsPhysical && activeStore?.storeType !== "physical" && (
                      <>
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            value={editLicensePrefix}
                            onChange={(e) =>
                              setEditLicensePrefix(e.target.value.toUpperCase())
                            }
                            maxLength={8}
                            className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs uppercase"
                            placeholder={isEs ? "Prefijo (QM)" : "Prefix (QM)"}
                          />
                          <input
                            value={editLicensePlan}
                            onChange={(e) => setEditLicensePlan(e.target.value)}
                            className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                            placeholder="Plan (pro / team)"
                          />
                          <input
                            type="number"
                            min="1"
                            value={editSeatLimit}
                            onChange={(e) => setEditSeatLimit(e.target.value)}
                            className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                            placeholder={isEs ? "Asientos (∞)" : "Seats (∞)"}
                          />
                        </div>
                        <input
                          value={editExternalId}
                          onChange={(e) => setEditExternalId(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                          placeholder={
                            isEs
                              ? "External Product ID (opcional)"
                              : "External Product ID (optional)"
                          }
                        />
                        <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                            <input
                              type="checkbox"
                              checked={editAllowExtraSeats}
                              onChange={(e) =>
                                setEditAllowExtraSeats(e.target.checked)
                              }
                            />
                            {isEs
                              ? "Permitir cuentas extra en Checkout (− / +)"
                              : "Allow extra seats at Checkout (− / +)"}
                          </label>
                      {editAllowExtraSeats && (
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={editExtraSeatPrice}
                            onChange={(e) =>
                              setEditExtraSeatPrice(e.target.value)
                            }
                            placeholder={isEs ? "Precio c/u" : "Price each"}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <input
                            type="number"
                            min="1"
                            value={editMaxExtraSeats}
                            onChange={(e) =>
                              setEditMaxExtraSeats(e.target.value)
                            }
                            placeholder={isEs ? "Tope extra (∞)" : "Max extra (∞)"}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <input
                            value={editExtraSeatLabel}
                            onChange={(e) =>
                              setEditExtraSeatLabel(e.target.value)
                            }
                            placeholder={isEs ? "Cuentas extra" : "Extra seats"}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      )}
                        </div>
                      </>
                    )}

                    {/* Order Bump / 1-Click Checkout Upsell */}
                    <div className="space-y-2.5 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-amber-900">
                          {isEs
                            ? "⚡ Order Bump (Upsell en 1 clic)"
                            : "⚡ Order Bump (1-Click Upsell)"}
                        </p>
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          {isEs ? "Aumenta ticket promedio" : "Boosts AOV"}
                        </span>
                      </div>
                      <p className="text-[11px] leading-4 text-slate-600">
                        {managingProduct.pricingModel === "subscription"
                          ? isEs
                            ? "En productos de suscripción el Order Bump solo se muestra si el cliente elige una variante de pago único (vitalicia)."
                            : "For subscription products, the Order Bump only appears when the customer selects a one-time (lifetime) variant."
                          : isEs
                            ? "Ofrece otro producto de tu tienda con 1 casilla en el checkout (opcionalmente con precio especial)."
                            : "Offer another store product via a 1-click checkbox at checkout (optionally at a special price)."}
                      </p>
                      <select
                        value={editBumpProductId}
                        onChange={(e) => setEditBumpProductId(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-800"
                      >
                        <option value="">
                          {isEs ? "— Sin Order Bump —" : "— No Order Bump —"}
                        </option>
                        {props.initialProducts
                          .filter(
                            (cand) =>
                              cand.id !== managingProduct.id &&
                              cand.pricingModel === "one_time",
                          )
                          .map((cand) => (
                            <option key={cand.id} value={cand.id}>
                              {cand.name} ({formatMoney(cand.basePriceCents, cand.currency)})
                            </option>
                          ))}
                      </select>
                      {editBumpProductId && (
                        <div className="space-y-2 pt-1">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">
                                {isEs
                                  ? `Precio especial (${managingProduct.currency})`
                                  : `Special price (${managingProduct.currency})`}
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={editBumpPrice}
                                onChange={(e) => setEditBumpPrice(e.target.value)}
                                placeholder={
                                  isEs
                                    ? "Vacío = precio normal"
                                    : "Blank = regular price"
                                }
                                className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">
                                {isEs
                                  ? "Título de la oferta (opcional)"
                                  : "Offer headline (optional)"}
                              </label>
                              <input
                                value={editBumpHeadline}
                                onChange={(e) =>
                                  setEditBumpHeadline(e.target.value)
                                }
                                maxLength={120}
                                placeholder={
                                  isEs
                                    ? "Ej. ¡Agrega la guía con 40% OFF!"
                                    : "e.g. Add the guide for 40% OFF!"
                                }
                                className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                              />
                            </div>
                          </div>
                          <input
                            value={editBumpDescription}
                            onChange={(e) =>
                              setEditBumpDescription(e.target.value)
                            }
                            maxLength={300}
                            placeholder={
                              isEs
                                ? "Descripción breve del add-on (opcional — si la dejas vacía usa la del producto)"
                                : "Short add-on description (optional — defaults to the product description)"
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      className="rounded-lg btn-primary shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 px-4 py-2 text-xs font-semibold text-white"
                    >
                      {isEs ? "Guardar cambios" : "Save changes"}
                    </button>
                  </form>

                  {/* Digital Files Upload */}
                  {!editIsPhysical && activeStore?.storeType !== "physical" && (
                  <div className="space-y-3">
                    <h4 className="text-sm font-bold">
                      {isEs
                        ? "Archivos digitales (hasta 50 MB)"
                        : "Digital files (up to 50 MB)"}
                    </h4>
                    <label className="block cursor-pointer rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs font-semibold text-slate-600 hover:bg-slate-100">
                      {uploadingFile
                        ? isEs
                          ? "Subiendo archivo..."
                          : "Uploading file..."
                        : isEs
                          ? "+ Seleccionar archivo (ZIP, PDF, instalador...)"
                          : "+ Select file (ZIP, PDF, installer...)"}
                      <input
                        type="file"
                        disabled={uploadingFile}
                        onChange={(e) => void handleUploadFile(e)}
                        className="hidden"
                      />
                    </label>
                    <div className="space-y-2">
                      {managingProduct.files.map((f) => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                        >
                          <div className="truncate pr-2">
                            <p className="truncate font-semibold">{f.filename}</p>
                            <p className="text-slate-500">
                              {formatFileSize(f.sizeBytes)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteFile(f.id)}
                            className="text-red-600 hover:underline"
                          >
                            {isEs ? "Quitar" : "Remove"}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                  )}

                  {/* Variants */}
                  <div className="space-y-3">
                    <h4 className="text-sm font-bold">
                      {editIsPhysical || activeStore?.storeType === "physical"
                        ? isEs
                          ? "Variantes (tallas, colores, presentaciones)"
                          : "Variants (sizes, colors, options)"
                        : isEs
                          ? "Variantes / Planes"
                          : "Variants / Plans"}
                    </h4>
                    <form onSubmit={handleAddVariant} className="space-y-2">
                      <div className="flex gap-2">
                        <input
                          required
                          value={variantName}
                          onChange={(e) => setVariantName(e.target.value)}
                          placeholder={
                            isEs
                              ? "Ej. Anual (2 meses gratis)"
                              : "e.g. Annual (2 months free)"
                          }
                          className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                        />
                        <input
                          required
                          type="number"
                          step="0.01"
                          value={variantPrice}
                          onChange={(e) => setVariantPrice(e.target.value)}
                          className="w-24 rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
                        />
                      </div>
                      <div className="flex gap-2">
                        <CustomSelect
                          size="sm"
                          ariaLabel={
                            isEs ? "Ciclo de facturación" : "Billing cycle"
                          }
                          className="flex-1"
                          value={variantInterval}
                          onChange={(v) =>
                            setVariantInterval(
                              v as "month" | "year" | "one_time",
                            )
                          }
                          options={[
                            {
                              value: "month",
                              label: isEs
                                ? "Ciclo: Mensual (33d gracia)"
                                : "Cycle: Monthly (33d grace)",
                            },
                            {
                              value: "year",
                              label: isEs
                                ? "Ciclo: Anual (368d gracia)"
                                : "Cycle: Annual (368d grace)",
                            },
                            {
                              value: "one_time",
                              label: isEs
                                ? "Pago único / Vitalicia"
                                : "One-time / Lifetime",
                            },
                          ]}
                        />
                        <button
                          type="submit"
                          className="rounded-lg btn-primary px-4 py-1.5 text-xs font-medium text-white shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105"
                        >
                          {isEs ? "+ Agregar" : "+ Add"}
                        </button>
                      </div>
                    </form>
                    <div className="space-y-2">
                      {managingProduct.variants.map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                        >
                          <span>
                            <strong>{v.name}</strong> —{" "}
                            {formatMoney(v.priceCents, v.currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleDeleteVariant(v.id)}
                            className="text-red-600 hover:underline"
                          >
                            {isEs ? "Quitar" : "Remove"}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB: LICENSES */}
        {tab === "licenses" && (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-3">
              {/* Manual License Issuance */}
              <form
                onSubmit={handleCreateManualLicense}
                className="space-y-3 rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-5"
              >
                <h2 className="text-base font-bold">
                  {isEs ? "Emitir licencia manual" : "Issue manual license"}
                </h2>
                <p className="text-xs text-slate-500">
                  {isEs
                    ? "Ideal para cortesías, pruebas o ventas por fuera. Genera la clave con el prefijo del producto (ej. QM-...) y la sincroniza al instante por webhook."
                    : "Ideal for comps, trials, or offline sales. Generates the key with your product prefix (e.g. QM-...) and syncs it immediately via webhook."}
                </p>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {isEs ? "Producto" : "Product"}
                  </label>
                  <div className="mt-1">
                    <CustomSelect
                      ariaLabel={isEs ? "Producto" : "Product"}
                      value={manualLicProductId}
                      onChange={setManualLicProductId}
                      disabled={props.initialProducts.length === 0}
                      placeholder={
                        isEs
                          ? "Crea un producto primero"
                          : "Create a product first"
                      }
                      options={props.initialProducts.map((p) => ({
                        value: p.id,
                        label: `${p.name} (${p.licensePrefix || "PAY"})`,
                      }))}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {isEs ? "Correo del cliente" : "Customer email"}
                  </label>
                  <input
                    type="email"
                    required
                    value={manualLicEmail}
                    onChange={(e) => setManualLicEmail(e.target.value)}
                    placeholder={
                      isEs ? "cliente@ejemplo.com" : "customer@example.com"
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {isEs
                        ? "Asientos (vacío = producto/∞)"
                        : "Seats (blank = product/∞)"}
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={manualLicSeats}
                      onChange={(e) => setManualLicSeats(e.target.value)}
                      placeholder={isEs ? "Ej. 8" : "e.g. 8"}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {isEs
                        ? "Vence (vacío = vitalicia)"
                        : "Expires (blank = lifetime)"}
                    </label>
                    <input
                      type="date"
                      value={manualLicExpires}
                      onChange={(e) => setManualLicExpires(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {isEs ? "Nota (opcional)" : "Note (optional)"}
                  </label>
                  <input
                    value={manualLicNotes}
                    onChange={(e) => setManualLicNotes(e.target.value)}
                    placeholder={
                      isEs
                        ? "Cortesía, cliente VIP, prueba..."
                        : "Comp, VIP customer, trial..."
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-lg btn-primary shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 py-2.5 text-sm font-semibold text-white"
                >
                  {isEs
                    ? "Generar y sincronizar licencia"
                    : "Generate & sync license"}
                </button>
                {createdManualKey && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                    <p className="text-xs font-semibold text-emerald-800">
                      {isEs ? "Clave generada:" : "Generated key:"}
                    </p>
                    <code className="mt-1 block break-all font-mono text-xs text-emerald-950">
                      {createdManualKey}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        void navigator.clipboard.writeText(createdManualKey)
                      }
                      className="mt-2 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      {isEs ? "Copiar clave" : "Copy key"}
                    </button>
                  </div>
                )}
              </form>

              {/* Licenses List & Controls */}
              <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-5 lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold">
                      {isEs ? "Licencias emitidas" : "Issued licenses"} (
                      {filteredLicenses.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      {isEs
                        ? "Revocar, reactivar, editar asientos/vencimiento o liberar instancia se sincroniza automáticamente con tu Worker."
                        : "Revoking, reactivating, editing seats/expiry, or resetting instances syncs automatically via webhook."}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={licSearch}
                      onChange={(e) => setLicSearch(e.target.value)}
                      placeholder={
                        isEs
                          ? "Buscar clave, correo, orden..."
                          : "Search key, email, order..."
                      }
                      className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                    />
                    <CustomSelect
                      size="sm"
                      ariaLabel={
                        isEs
                          ? "Filtrar estado de licencias"
                          : "Filter license status"
                      }
                      className="w-32"
                      value={licStatusFilter}
                      onChange={(v) =>
                        setLicStatusFilter(v as "all" | "active" | "revoked")
                      }
                      options={[
                        { value: "all", label: isEs ? "Todas" : "All" },
                        { value: "active", label: isEs ? "Activas" : "Active" },
                        { value: "revoked", label: isEs ? "Revocadas" : "Revoked" },
                      ]}
                    />
                    {selectedStoreId && (
                      <>
                        <button
                          type="button"
                          disabled={runningReminders}
                          onClick={() => void handleRunExpiryReminders()}
                          title={
                            isEs
                              ? "Revisar y enviar correo + Telegram a licencias que vencen en los próximos 7 días"
                              : "Check and send email + Telegram reminders for licenses expiring in the next 7 days"
                          }
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-[0_1px_1px_rgba(15,23,42,0.03)] hover:border-teal-300 hover:bg-teal-50/50 hover:text-teal-900 disabled:opacity-60"
                        >
                          {runningReminders
                            ? isEs
                              ? "Revisando..."
                              : "Checking..."
                            : isEs
                              ? "⏳ Recordatorios (7d)"
                              : "⏳ Reminders (7d)"}
                        </button>
                        <a
                          href={`/api/licenses/export?storeId=${encodeURIComponent(selectedStoreId)}`}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-[0_1px_1px_rgba(15,23,42,0.03)] hover:bg-slate-50"
                        >
                          {isEs ? "⬇ Exportar CSV" : "⬇ Export CSV"}
                        </a>
                      </>
                    )}
                  </div>
                </div>

                {editingLicId && (
                  <form
                    onSubmit={handleSaveLicenseEdit}
                    className="rounded-xl border border-teal-200 bg-teal-50/60 p-4"
                  >
                    <p className="text-xs font-bold text-teal-900">
                      {isEs ? "Editando licencia" : "Editing license"}
                    </p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      <input
                        type="number"
                        min="1"
                        value={editLicSeats}
                        onChange={(e) => setEditLicSeats(e.target.value)}
                        placeholder={
                          isEs
                            ? "Asientos (vacío = ilimitado)"
                            : "Seats (blank = unlimited)"
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="date"
                        value={editLicExpires}
                        onChange={(e) => setEditLicExpires(e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="rounded-lg btn-primary shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          {isEs ? "Guardar" : "Save"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingLicId(null)}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                        >
                          {isEs ? "Cancelar" : "Cancel"}
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {filteredLicenses.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">
                    {isEs
                      ? "No hay licencias que coincidan con el filtro."
                      : "No licenses match this filter."}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {filteredLicenses.map((lic) => (
                      <div
                        key={lic.id}
                        className="rounded-xl border border-slate-200 p-3.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                                  lic.status === "active"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-red-100 text-red-700"
                                }`}
                              >
                                {lic.status === "active"
                                  ? isEs
                                    ? "Activa"
                                    : "Active"
                                  : isEs
                                    ? "Revocada"
                                    : "Revoked"}
                              </span>
                              <span className="text-xs font-bold text-slate-800">
                                {lic.productName}
                              </span>
                              {lic.licensePlan && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                                  {lic.licensePlan}
                                </span>
                              )}
                              {(() => {
                                if (lic.status !== "active" || !lic.expiresAt) return null;
                                const diffDays = Math.ceil(
                                  (Date.parse(lic.expiresAt) - Date.now()) /
                                    (24 * 60 * 60 * 1000),
                                );
                                if (!Number.isFinite(diffDays) || diffDays <= 0 || diffDays > 7) {
                                  return null;
                                }
                                return (
                                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200/80">
                                    ⏳ {isEs ? "Vence en" : "Expires in"}{" "}
                                    {diffDays}d
                                  </span>
                                );
                              })()}
                              <span className="text-[11px] text-slate-400">
                                {lic.orderNumber}
                              </span>
                            </div>
                            <div className="mt-1.5 flex items-center gap-2">
                              <code className="max-w-full truncate rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-900">
                                {lic.licenseKey.length > 48
                                  ? `${lic.licenseKey.slice(0, 44)}...`
                                  : lic.licenseKey}
                              </code>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard.writeText(
                                    lic.licenseKey,
                                  );
                                  setFeedback(
                                    isEs
                                      ? "Clave copiada al portapapeles."
                                      : "Key copied to clipboard.",
                                  );
                                }}
                                className="text-[11px] font-semibold text-teal-700 hover:underline"
                              >
                                {isEs ? "Copiar" : "Copy"}
                              </button>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                              {lic.customerEmail ||
                                (isEs ? "Sin correo" : "No email")}{" "}
                              · {isEs ? "Asientos:" : "Seats:"}{" "}
                              <strong>
                                {lic.seatLimit === null
                                  ? isEs
                                    ? "Ilimitados"
                                    : "Unlimited"
                                  : lic.seatLimit}
                              </strong>{" "}
                              · {isEs ? "Vigencia:" : "Validity:"}{" "}
                              <strong>
                                {lic.expiresAt
                                  ? lic.expiresAt.slice(0, 10)
                                  : isEs
                                    ? "Vitalicia"
                                    : "Lifetime"}
                              </strong>
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLicId(lic.id);
                                setEditLicSeats(
                                  lic.seatLimit === null
                                    ? ""
                                    : String(lic.seatLimit),
                                );
                                setEditLicExpires(
                                  lic.expiresAt ? lic.expiresAt.slice(0, 10) : "",
                                );
                              }}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              {isEs ? "Editar" : "Edit"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleResetLicenseInstances(lic.id)
                              }
                              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              {isEs ? "Liberar instancia" : "Reset instance"}
                            </button>
                            {lic.status === "active" ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleToggleLicenseStatus(
                                    lic.id,
                                    "revoked",
                                  )
                                }
                                className="rounded-lg border border-rose-200/80 bg-rose-50/70 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100/90"
                              >
                                {isEs ? "Revocar" : "Revoke"}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleToggleLicenseStatus(
                                    lic.id,
                                    "active",
                                  )
                                }
                                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                {isEs ? "Reactivar" : "Reactivate"}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: COUPONS */}
        {tab === "coupons" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleCreateCoupon}
              className="space-y-4 rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-6"
            >
              <h2 className="text-lg font-bold">
                {isEs ? "Nuevo cupón de descuento" : "New discount coupon"}
              </h2>
              <div>
                <label className="block text-sm font-medium">
                  {isEs ? "Código" : "Code"}
                </label>
                <input
                  required
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder={isEs ? "LANZAMIENTO20" : "LAUNCH20"}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm uppercase"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-sm font-medium">
                    {isEs ? "Tipo" : "Type"}
                  </label>
                  <div className="mt-1">
                    <CustomSelect
                      ariaLabel={isEs ? "Tipo de cupón" : "Coupon type"}
                      value={couponType}
                      onChange={(v) => setCouponType(v as "percent" | "fixed")}
                      options={[
                        {
                          value: "percent",
                          label: isEs ? "% Porcentaje" : "% Percentage",
                        },
                        {
                          value: "fixed",
                          label: isEs ? "Monto fijo" : "Fixed amount",
                        },
                      ]}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium">
                    {couponType === "percent"
                      ? "% (1-100)"
                      : isEs
                        ? "Monto"
                        : "Amount"}
                  </label>
                  <input
                    required
                    type="number"
                    min="1"
                    max={couponType === "percent" ? "100" : undefined}
                    step={couponType === "percent" ? "1" : "0.01"}
                    value={couponValue}
                    onChange={(e) => setCouponValue(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium">
                    {isEs ? "Límite usos" : "Max uses"}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={couponMaxUses}
                    onChange={(e) => setCouponMaxUses(e.target.value)}
                    placeholder={isEs ? "Ilimitado" : "Unlimited"}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-lg btn-primary shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 px-5 py-2.5 text-sm font-semibold text-white"
              >
                {isEs ? "Crear cupón" : "Create coupon"}
              </button>
            </form>

            <section className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-6">
              <h2 className="text-lg font-bold">
                {isEs ? "Cupones" : "Coupons"}
              </h2>
              <div className="mt-4 space-y-2">
                {props.initialCoupons.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    {isEs ? "Sin cupones aún." : "No coupons yet."}
                  </p>
                ) : (
                  props.initialCoupons.map((c) => {
                    const exhausted =
                      c.maxUses !== null && c.usedCount >= c.maxUses;
                    return (
                      <div
                        key={c.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
                          c.active && !exhausted
                            ? "border-slate-200"
                            : "border-slate-200/70 opacity-75"
                        }`}
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-mono font-bold">{c.code}</p>
                            {exhausted ? (
                              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                                {isEs ? "Agotado" : "Exhausted"}
                              </span>
                            ) : c.active ? (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                                {isEs ? "Activo" : "Active"}
                              </span>
                            ) : (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
                                {isEs ? "Pausado" : "Paused"}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {c.type === "percent"
                              ? isEs
                                ? `${c.value}% de descuento`
                                : `${c.value}% off`
                              : isEs
                                ? `${formatMoney(c.value, c.currency || "GTQ")} de descuento`
                                : `${formatMoney(c.value, c.currency || "GTQ")} off`}{" "}
                            · {isEs ? "Usos:" : "Uses:"} {c.usedCount} /{" "}
                            {c.maxUses ?? "∞"}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleCoupon(c.id, !c.active)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {c.active
                              ? isEs
                                ? "Pausar"
                                : "Pause"
                              : isEs
                                ? "Activar"
                                : "Activate"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCoupon(c.id, c.code)}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            {isEs ? "Eliminar" : "Delete"}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: GATEWAYS */}
        {tab === "gateways" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleSaveGateway}
              className="space-y-4 rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-6"
            >
              <h2 className="text-lg font-bold">
                {isEs ? "Configurar pasarela" : "Configure gateway"}
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium">
                    {isEs ? "Proveedor" : "Provider"}
                  </label>
                  <div className="mt-1">
                    <CustomSelect
                      ariaLabel={isEs ? "Proveedor de pasarela" : "Gateway provider"}
                      value={gwProvider}
                      onChange={(v) => {
                        setGwProvider(v);
                        setGwCredentials({});
                      }}
                      options={props.gatewayCatalog
                        .filter((g) => g.implemented)
                        .map((g) => ({ value: g.id, label: g.name }))}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium">
                    {isEs ? "Modo" : "Mode"}
                  </label>
                  <div className="mt-1">
                    <CustomSelect
                      ariaLabel={isEs ? "Modo de pasarela" : "Gateway mode"}
                      value={gwMode}
                      onChange={(v) => setGwMode(v as "sandbox" | "live")}
                      options={[
                        {
                          value: "sandbox",
                          label: isEs ? "Sandbox / Pruebas" : "Sandbox / Test",
                        },
                        {
                          value: "live",
                          label: isEs ? "Producción (Live)" : "Production (Live)",
                        },
                      ]}
                    />
                  </div>
                </div>
              </div>

              {activeGatewayMeta?.credentialFields.map((field) => (
                <div key={field.key}>
                  <label className="block text-sm font-medium">
                    {field.label}
                  </label>
                  <input
                    type={field.type === "secret" ? "password" : "text"}
                    required={field.required}
                    placeholder={field.placeholder}
                    value={gwCredentials[field.key] ?? ""}
                    onChange={(e) =>
                      setGwCredentials((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                  />
                  {field.helpText && (
                    <p className="mt-1 text-xs text-slate-500">
                      {field.helpText}
                    </p>
                  )}
                </div>
              ))}

              {gwProvider === "manual_bank_gt" && (
                <div>
                  <label className="block text-sm font-medium">
                    {isEs
                      ? "Cuentas bancarias Guatemala (JSON)"
                      : "Bank accounts (JSON)"}
                  </label>
                  <textarea
                    rows={8}
                    value={gwBankJson}
                    onChange={(e) => setGwBankJson(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 p-3 font-mono text-xs"
                  />
                </div>
              )}

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      {isEs
                        ? "Comisión de pasarela al comprador (opcional)"
                        : "Pass gateway fee to buyer (optional)"}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {isEs
                        ? "Si deseas trasladar el fee al cliente, aparecerá desglosado en el Resumen de orden antes de pagar. Déjalo en 0 si la tienda lo absorbe."
                        : "If you want to pass processing fees to the buyer, they will appear itemized in the Order Summary before payment. Leave at 0 to absorb them."}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label={
                        isEs
                          ? "País o región de comisiones"
                          : "Fee country or region"
                      }
                      value={feeRegion}
                      onChange={(e) => setFeeRegion(e.target.value as FeeRegionId)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700"
                    >
                      {FEE_REGION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const preset = getGatewayFeePreset(
                          gwProvider,
                          feeRegion,
                          activeStore?.defaultCurrency || "USD",
                        );
                        setGwFeePercent(
                          preset.feePercent > 0 ? String(preset.feePercent) : "0",
                        );
                        setGwFeeFixed(
                          preset.feeFixed > 0 ? preset.feeFixed.toFixed(2) : "0",
                        );
                        setFeedback(
                          isEs
                            ? `Tarifa sugerida aplicada: ${preset.note}`
                            : `Suggested rate applied: ${preset.note}`,
                        );
                      }}
                      className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                    >
                      {isEs ? "⚡ Autocompletar tarifa" : "⚡ Auto-fill fee"}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      {isEs ? "Porcentaje (%)" : "Percentage (%)"}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="25"
                      placeholder={isEs ? "Ej. 2.7" : "e.g. 2.9"}
                      value={gwFeePercent}
                      onChange={(e) => setGwFeePercent(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      {isEs ? "Fijo" : "Fixed"} (
                      {activeStore?.defaultCurrency || "USD"})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={isEs ? "Ej. 0.30" : "e.g. 0.30"}
                      value={gwFeeFixed}
                      onChange={(e) => setGwFeeFixed(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-teal-200/70 bg-gradient-to-r from-emerald-50/50 to-sky-50/50 p-3 text-xs text-slate-700">
                {isEs
                  ? "URL de Webhook entrante para configurar en"
                  : "Inbound Webhook URL to configure in"}{" "}
                <strong>{activeGatewayMeta?.name}</strong>:
                <p className="mt-1 select-all break-all font-mono text-slate-800">
                  {props.appUrl}/api/webhooks/gateway/{gwProvider}/{selectedStoreId}
                </p>
              </div>

              <button
                type="submit"
                className="rounded-lg btn-primary shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 px-5 py-2.5 text-sm font-semibold text-white"
              >
                {isEs
                  ? "Guardar credenciales cifradas"
                  : "Save encrypted credentials"}
              </button>
            </form>

            <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-6">
              <h2 className="text-lg font-bold">
                {isEs
                  ? "Pasarelas activas en esta tienda"
                  : "Active gateways in this store"}
              </h2>
              {props.configuredGateways.length === 0 ? (
                <p className="text-sm text-slate-500">
                  {isEs
                    ? "Ninguna pasarela configurada todavía."
                    : "No payment gateways configured yet."}
                </p>
              ) : (
                <div className="space-y-2">
                  {props.configuredGateways.map((g) => {
                    const hasFee =
                      (g.feePercent ?? 0) > 0 || (g.feeFixedCents ?? 0) > 0;
                    const isEditing = editingFeeGwId === g.id;
                    return (
                      <div
                        key={g.id}
                        className="rounded-xl border border-slate-200 px-4 py-3 text-sm space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold">{g.displayName}</p>
                            <p className="text-xs text-slate-500">
                              {g.provider} · {g.mode}
                              {hasFee && (
                                <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800">
                                  Fee:{" "}
                                  {(g.feePercent ?? 0) > 0
                                    ? `${g.feePercent}%`
                                    : ""}
                                  {(g.feePercent ?? 0) > 0 &&
                                  (g.feeFixedCents ?? 0) > 0
                                    ? " + "
                                    : ""}
                                  {(g.feeFixedCents ?? 0) > 0
                                    ? `${activeStore?.defaultCurrency || "USD"} ${((g.feeFixedCents ?? 0) / 100).toFixed(2)}`
                                    : ""}
                                </span>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditing) {
                                  setEditingFeeGwId(null);
                                } else {
                                  setEditingFeeGwId(g.id);
                                  setEditFeePct(
                                    (g.feePercent ?? 0) > 0
                                      ? String(g.feePercent)
                                      : "",
                                  );
                                  setEditFeeFixed(
                                    (g.feeFixedCents ?? 0) > 0
                                      ? ((g.feeFixedCents ?? 0) / 100).toFixed(2)
                                      : "",
                                  );
                                }
                              }}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                            >
                              {isEditing
                                ? isEs
                                  ? "Cancelar"
                                  : "Cancel"
                                : isEs
                                  ? "Comisión"
                                  : "Fee"}
                            </button>
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                              {g.enabled
                                ? isEs
                                  ? "Activa"
                                  : "Active"
                                : isEs
                                  ? "Inactiva"
                                  : "Inactive"}
                            </span>
                          </div>
                        </div>

                        {isEditing && (
                          <div className="space-y-2 border-t border-slate-100 pt-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <select
                                aria-label={
                                  isEs
                                    ? "Región de tarifa sugerida"
                                    : "Suggested rate region"
                                }
                                value={feeRegion}
                                onChange={(e) =>
                                  setFeeRegion(e.target.value as FeeRegionId)
                                }
                                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700"
                              >
                                {FEE_REGION_OPTIONS.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => {
                                  const preset = getGatewayFeePreset(
                                    g.provider,
                                    feeRegion,
                                    activeStore?.defaultCurrency || "USD",
                                  );
                                  setEditFeePct(
                                    preset.feePercent > 0
                                      ? String(preset.feePercent)
                                      : "0",
                                  );
                                  setEditFeeFixed(
                                    preset.feeFixed > 0
                                      ? preset.feeFixed.toFixed(2)
                                      : "0",
                                  );
                                  setFeedback(
                                    isEs
                                      ? `Tarifa sugerida (${g.displayName}): ${preset.note}`
                                      : `Suggested rate (${g.displayName}): ${preset.note}`,
                                  );
                                }}
                                className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                              >
                                {isEs
                                  ? "⚡ Autocompletar tarifa"
                                  : "⚡ Auto-fill fee"}
                              </button>
                            </div>
                            <div className="flex flex-wrap items-end gap-2">
                              <div className="w-28">
                                <label className="block text-[11px] font-medium text-slate-500">
                                  Fee (%)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  max="25"
                                  placeholder="0"
                                  value={editFeePct}
                                  onChange={(e) => setEditFeePct(e.target.value)}
                                  className="mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div className="w-32">
                                <label className="block text-[11px] font-medium text-slate-500">
                                  {isEs ? "Fijo" : "Fixed"} (
                                  {activeStore?.defaultCurrency || "USD"})
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  placeholder="0.00"
                                  value={editFeeFixed}
                                  onChange={(e) =>
                                    setEditFeeFixed(e.target.value)
                                  }
                                  className="mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <button
                                type="button"
                                disabled={savingFeeGwId === g.id}
                                onClick={() => void handleSaveGatewayFee(g.id)}
                                className="rounded-lg btn-primary px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                              >
                                {savingFeeGwId === g.id
                                  ? "..."
                                  : isEs
                                    ? "Guardar fee"
                                    : "Save fee"}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 5: DEVELOPERS (API KEYS & OUTBOUND WEBHOOKS) */}
        {tab === "developers" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-6">
              <h2 className="text-lg font-bold">
                {isEs ? "API Keys (con Scopes)" : "Scoped API Keys"}
              </h2>
              <form onSubmit={handleCreateApiKey} className="flex gap-2">
                <input
                  required
                  value={apiKeyName}
                  onChange={(e) => setApiKeyName(e.target.value)}
                  placeholder={
                    isEs ? "Ej. Mi integración API" : "e.g. My API integration"
                  }
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-lg btn-primary shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 px-4 py-2 text-sm font-semibold text-white"
                >
                  {isEs ? "Generar" : "Generate"}
                </button>
              </form>
              {createdRawKey && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs">
                  <p className="font-bold text-amber-900">
                    {isEs
                      ? "Copia esta llave ahora (no volverá a mostrarse):"
                      : "Copy this key now (it will not be shown again):"}
                  </p>
                  <p className="mt-1 select-all break-all font-mono text-amber-950">
                    {createdRawKey}
                  </p>
                </div>
              )}
              <div className="space-y-2">
                {props.initialApiKeys.map((k) => (
                  <div
                    key={k.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{k.name}</p>
                      <p className="font-mono text-slate-500">
                        {k.keyPrefix} · {k.scopes.join(", ")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRevokeApiKey(k.id)}
                      className="text-red-600 hover:underline"
                    >
                      {isEs ? "Revocar" : "Revoke"}
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-6">
              <h2 className="text-lg font-bold">
                {isEs
                  ? "Webhooks salientes (HMAC-SHA256)"
                  : "Outbound Webhooks (HMAC-SHA256)"}
              </h2>
              <form onSubmit={handleCreateWebhook} className="grid gap-2 sm:grid-cols-12">
                <input
                  type="text"
                  maxLength={80}
                  value={webhookName}
                  onChange={(e) => setWebhookName(e.target.value)}
                  placeholder={
                    isEs
                      ? "Nombre (ej. Worker Cloudflare)"
                      : "Name (e.g. Cloudflare Worker)"
                  }
                  className="sm:col-span-4 rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  required
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder={
                    isEs
                      ? "https://tuapp.com/webhooks/payments"
                      : "https://yourapp.com/webhooks/payments"
                  }
                  className="sm:col-span-6 rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 rounded-lg btn-primary px-4 py-2 text-sm font-medium text-white shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105"
                >
                  {isEs ? "Agregar" : "Add"}
                </button>
              </form>
              {createdWebhookSecret && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs">
                  <p className="font-bold text-amber-900">
                    Signing Secret (`X-Payments-Signature`):
                  </p>
                  <p className="mt-1 select-all break-all font-mono text-amber-950">
                    {createdWebhookSecret}
                  </p>
                </div>
              )}
              <div className="space-y-2">
                {props.initialWebhooks.map((w) => (
                  <div
                    key={w.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      {editingWebhookId === w.id ? (
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={80}
                            value={editingWebhookName}
                            onChange={(e) => setEditingWebhookName(e.target.value)}
                            placeholder={
                              isEs ? "Nombre del webhook" : "Webhook name"
                            }
                            className="w-48 rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void handleRenameWebhook(w.id)}
                            className="btn-primary rounded-md px-2.5 py-1 text-[11px] font-semibold"
                          >
                            {isEs ? "Guardar" : "Save"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWebhookId(null);
                              setEditingWebhookName("");
                            }}
                            className="rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                          >
                            {isEs ? "Cancelar" : "Cancel"}
                          </button>
                        </div>
                      ) : (
                        w.name && (
                          <p className="truncate text-xs font-bold text-slate-900">
                            {w.name}
                          </p>
                        )
                      )}
                      <p className="truncate font-mono font-semibold text-slate-700">
                        {w.url}
                      </p>
                      <p className="text-slate-500">
                        {isEs ? "Eventos:" : "Events:"} {w.events.join(", ")}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {editingWebhookId !== w.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingWebhookId(w.id);
                            setEditingWebhookName(w.name || "");
                          }}
                          className="text-teal-700 hover:underline"
                        >
                          {w.name
                            ? isEs
                              ? "Renombrar"
                              : "Rename"
                            : isEs
                              ? "Poner nombre"
                              : "Add name"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeleteWebhook(w.id)}
                        className="text-red-600 hover:underline"
                      >
                        {isEs ? "Eliminar" : "Delete"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {props.initialDeliveries.length > 0 && (
                <div className="border-t border-slate-200 pt-3">
                  <p className="text-xs font-bold uppercase text-slate-500">
                    {isEs ? "Entregas recientes" : "Recent deliveries"}
                  </p>
                  <div className="mt-2 space-y-1.5 text-xs">
                    {props.initialDeliveries.slice(0, 10).map((d) => (
                      <div
                        key={d.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"
                        title={d.responseBody ? d.responseBody.slice(0, 300) : undefined}
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-slate-800">
                            {d.eventType}
                          </span>
                          <span className="ml-2 text-[11px] text-slate-500">
                            {isEs ? "Intento" : "Attempt"} #{d.attemptCount ?? 1}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={
                              d.deliveredAt
                                ? "font-semibold text-emerald-700"
                                : "font-semibold text-red-600"
                            }
                          >
                            HTTP {d.statusCode ?? "ERR"}
                          </span>
                          <button
                            type="button"
                            disabled={retryingDeliveryId === d.id}
                            onClick={() => handleRetryWebhookDelivery(d.id)}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                          >
                            {retryingDeliveryId === d.id
                              ? isEs
                                ? "Enviando..."
                                : "Sending..."
                              : isEs
                                ? "↻ Reenviar"
                                : "↻ Retry"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 6: STORE SETTINGS & BRANDING */}
        {tab === "settings" && (
          <form
            onSubmit={handleSaveStoreSettings}
            className="max-w-3xl space-y-5 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
          >
            <h2 className="text-lg font-bold">
              {isEs
                ? "Configuración y Marca de la Tienda"
                : "Store Settings & Branding"}
            </h2>
            <p className="text-xs text-slate-500">
              {isEs
                ? "Estos datos personalizan tu Storefront, tu Checkout embebido y los correos de recibo."
                : "These details customize your Storefront, embedded Checkout, and receipt emails."}
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-sm font-medium">
                  {isEs ? "Nombre de la tienda" : "Store name"}
                </label>
                <input
                  required
                  value={storeNameEdit}
                  onChange={(e) => setStoreNameEdit(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium">Slug (URL)</label>
                <input
                  required
                  value={storeSlugEdit}
                  onChange={(e) =>
                    setStoreSlugEdit(
                      e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                    )
                  }
                  placeholder={isEs ? "mi-tienda" : "my-store"}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium">
                  {isEs ? "Moneda base" : "Default currency"}
                </label>
                <div className="mt-1">
                  <CustomSelect
                    ariaLabel={isEs ? "Moneda base" : "Default currency"}
                    value={storeCurrencyEdit}
                    onChange={setStoreCurrencyEdit}
                    options={[
                      {
                        value: "GTQ",
                        label: isEs ? "GTQ (Quetzales)" : "GTQ (Quetzales)",
                      },
                      {
                        value: "USD",
                        label: isEs ? "USD (Dólares)" : "USD (US Dollars)",
                      },
                      {
                        value: "MXN",
                        label: isEs ? "MXN (Pesos MX)" : "MXN (Mexican Pesos)",
                      },
                      {
                        value: "EUR",
                        label: isEs ? "EUR (Euros)" : "EUR (Euros)",
                      },
                      {
                        value: "COP",
                        label: isEs ? "COP (Pesos CO)" : "COP (Colombian Pesos)",
                      },
                    ]}
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium">
                {isEs ? "Tipo de tienda" : "Store type"}
              </label>
              <div className="mt-1.5 grid gap-2.5 sm:grid-cols-3">
                {(
                  [
                    [
                      "digital",
                      isEs ? "Digital / Software" : "Digital / Software",
                      isEs
                        ? "Licencias, archivos y suscripciones"
                        : "Licenses, files, and subscriptions",
                    ],
                    [
                      "physical",
                      isEs ? "Tienda Física" : "Physical Store",
                      isEs
                        ? "Stock, envíos y seguimiento de paquetes"
                        : "Inventory, shipping, and package tracking",
                    ],
                    [
                      "hybrid",
                      isEs ? "Híbrida" : "Hybrid",
                      isEs
                        ? "Productos digitales y físicos"
                        : "Both digital and physical products",
                    ],
                  ] as const
                ).map(([id, title, sub]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setStoreTypeEdit(id)}
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                      storeTypeEdit === id
                        ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/30"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">{title}</p>
                    <p className="text-[11px] text-slate-500">{sub}</p>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium">
                {isEs ? "Descripción de la tienda" : "Store description"}
              </label>
              <textarea
                rows={3}
                value={storeDescEdit}
                onChange={(e) => setStoreDescEdit(e.target.value)}
                placeholder={
                  isEs
                    ? "Breve presentación que aparecerá en tu storefront público..."
                    : "Short description displayed on your public storefront..."
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2 sm:col-span-2">
                <label className="block text-sm font-medium">
                  {isEs
                    ? "Logo de la tienda (opcional)"
                    : "Store logo (optional)"}
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  {storeLogoEdit ? (
                    <img
                      src={storeLogoEdit}
                      alt={isEs ? "Logo actual" : "Current logo"}
                      className="h-12 w-12 rounded-xl border border-slate-200 bg-slate-50 object-cover"
                    />
                  ) : (
                    <span
                      className="inline-flex h-12 w-12 items-center justify-center rounded-xl text-base font-bold text-white"
                      style={{ backgroundColor: storeColorEdit || "#0f766e" }}
                    >
                      {(storeNameEdit || "P").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <label className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    {uploadingLogo
                      ? isEs
                        ? "Subiendo..."
                        : "Uploading..."
                      : isEs
                        ? "📤 Subir logo (PNG, JPG, WEBP, SVG)"
                        : "📤 Upload logo (PNG, JPG, WEBP, SVG)"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                      disabled={uploadingLogo}
                      onChange={(e) => void handleUploadLogo(e)}
                      className="hidden"
                    />
                  </label>
                  {storeLogoEdit && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteLogo()}
                      className="text-xs font-semibold text-red-600 hover:underline"
                    >
                      {isEs ? "Quitar logo" : "Remove logo"}
                    </button>
                  )}
                </div>
                <input
                  value={storeLogoEdit}
                  onChange={(e) => setStoreLogoEdit(e.target.value)}
                  placeholder={
                    isEs
                      ? "O pega una URL externa: https://ejemplo.com/logo.png"
                      : "Or paste an external URL: https://example.com/logo.png"
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-600"
                />
              </div>
              <div>
                <label className="block text-sm font-medium">
                  {isEs ? "Color de marca" : "Brand color"}
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={storeColorEdit}
                    onChange={(e) => setStoreColorEdit(e.target.value)}
                    className="h-9 w-12 cursor-pointer rounded-lg border border-slate-200 p-0.5"
                  />
                  <input
                    value={storeColorEdit}
                    onChange={(e) => setStoreColorEdit(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-xs"
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium">
                {isEs
                  ? "Correo de soporte (Reply-To)"
                  : "Support email (Reply-To)"}
              </label>
              <input
                type="email"
                value={storeSupportEdit}
                onChange={(e) => setStoreSupportEdit(e.target.value)}
                placeholder={isEs ? "soporte@ejemplo.com" : "support@example.com"}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
              />
            </div>

            {/* WhatsApp Conversational Commerce */}
            <div className="space-y-3 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-emerald-950">
                    {isEs
                      ? "WhatsApp Commerce (Tienda, Checkout y Boletas)"
                      : "WhatsApp Commerce (Storefront, Checkout & Receipts)"}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {isEs
                      ? "Activa el botón de dudas en tu tienda/checkout y el envío de comprobantes bancarios por WhatsApp (sin pagar API de Meta)."
                      : "Enable the inquiry button on your storefront/checkout and bank receipt sharing via WhatsApp (no Meta API fees)."}
                  </p>
                </div>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                  {isEs ? "Gratis · wa.me" : "Free · wa.me"}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {isEs
                      ? "Número de WhatsApp (con código de país)"
                      : "WhatsApp number (with country code)"}
                  </label>
                  <input
                    type="tel"
                    value={storeWhatsAppEdit}
                    onChange={(e) => setStoreWhatsAppEdit(e.target.value)}
                    placeholder="+502 5555-1234"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {isEs
                      ? "Mensaje de saludo en tienda (opcional)"
                      : "Storefront greeting message (optional)"}
                  </label>
                  <input
                    maxLength={240}
                    value={storeWhatsAppGreetingEdit}
                    onChange={(e) => setStoreWhatsAppGreetingEdit(e.target.value)}
                    placeholder={
                      isEs
                        ? "Hola, estoy viendo su catálogo y tengo una duda..."
                        : "Hi, I'm browsing your catalog and have a question..."
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Optional Tax ID / NIT collection (OFF by default) */}
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <input
                type="checkbox"
                checked={storeCollectTaxIdEdit}
                onChange={(e) => setStoreCollectTaxIdEdit(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-emerald-600"
              />
              <div>
                <p className="text-xs font-bold text-slate-900">
                  {isEs
                    ? "Pedir NIT / Tax ID opcional en el checkout (desactivado por defecto)"
                    : "Collect optional Tax ID / VAT at checkout (off by default)"}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {isEs
                    ? "Actívalo solo si tus clientes necesitan incluir NIT, RFC, VAT o Razón Social en su Recibo PDF descargable."
                    : "Enable this only if your buyers need to include a Tax ID, VAT, or Business Name on their downloadable PDF Receipt."}
                </p>
              </div>
            </label>

            {(storeTypeEdit === "physical" || storeTypeEdit === "hybrid") && (
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <label className="block text-xs font-bold text-slate-900">
                  {isEs
                    ? `Envío gratis a partir de (${storeCurrencyEdit}) — opcional`
                    : `Free shipping threshold (${storeCurrencyEdit}) — optional`}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={storeFreeShipThresholdEdit}
                  onChange={(e) => setStoreFreeShipThresholdEdit(e.target.value)}
                  placeholder={
                    isEs
                      ? "Ej. 250.00 (vacío = siempre cobrar envío configurado)"
                      : "e.g. 50.00 (blank = always charge configured shipping)"
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <p className="text-[11px] text-slate-500">
                  {isEs
                    ? "Cuando el subtotal supera este monto, el envío pasa a gratis automáticamente y el carrito muestra una barra de progreso."
                    : "When the subtotal exceeds this amount, shipping automatically becomes free and the cart displays a progress bar."}
                </p>
              </div>
            )}
            {storeTypeEdit !== "physical" && (
              <div>
                <label className="block text-sm font-medium">
                  {isEs
                    ? "API de Licencias externa (opcional)"
                    : "External License API (optional)"}
                </label>
                <input
                  type="url"
                  value={storeLicenseApiEdit}
                  onChange={(e) => setStoreLicenseApiEdit(e.target.value)}
                  placeholder={
                    props.defaultExternalLicenseApiUrl ||
                    (isEs
                      ? "https://licenses.tudominio.com"
                      : "https://licenses.yourdomain.com")
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-xs"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  {isEs ? (
                    <>
                      Si usas un servidor o Cloudflare Worker propio para validar licencias de tus productos (en lugar del integrado <code className="font-mono">/api/v1/licenses/*</code>), colócalo aquí o define <code className="font-mono">EXTERNAL_LICENSE_API_URL</code> en tu <code className="font-mono">.env</code>.
                    </>
                  ) : (
                    <>
                      If you run your own server or Cloudflare Worker to validate product licenses (instead of the built-in <code className="font-mono">/api/v1/licenses/*</code>), enter it here or set <code className="font-mono">EXTERNAL_LICENSE_API_URL</code> in your <code className="font-mono">.env</code>.
                    </>
                  )}
                </p>
              </div>
            )}
            <div>
              <label className="block text-sm font-medium">
                {isEs
                  ? "Dominios permitidos para return_url (separados por coma)"
                  : "Allowed domains for return_url (comma-separated)"}
              </label>
              <input
                value={storeDomainsAllowlist}
                onChange={(e) => setStoreDomainsAllowlist(e.target.value)}
                placeholder={
                  isEs
                    ? "app.ejemplo.com, *.ejemplo.com"
                    : "app.example.com, *.example.com"
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-xs"
              />
            </div>

            {/* Multi-Currency Checkout Selector */}
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {isEs
                      ? "Multi-moneda en Checkout (opcional)"
                      : "Multi-Currency Checkout (optional)"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isEs
                      ? `Define tasas desde tu moneda base (${storeCurrencyEdit}) para mostrar selector de moneda en el Checkout.`
                      : `Define exchange rates from your base currency (${storeCurrencyEdit}) to display a currency selector at Checkout.`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStoreCurrencyRatesText(
                      storeCurrencyEdit === "GTQ"
                        ? "USD=0.128205128"
                        : "GTQ=7.8",
                    );
                  }}
                  className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                >
                  ⚡ Preset USD ↔ GTQ (7.80)
                </button>
              </div>
              <input
                value={storeCurrencyRatesText}
                onChange={(e) => setStoreCurrencyRatesText(e.target.value)}
                placeholder={
                  storeCurrencyEdit === "GTQ"
                    ? "USD=0.128205128"
                    : "GTQ=7.8, MXN=17.2"
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-xs"
              />
              <p className="text-[11px] text-slate-500">
                {isEs ? (
                  <>
                    Formato: <code>CODIGO=tasa</code> separados por coma (ej. si tu moneda base es USD, pon <code>GTQ=7.8</code>; si es GTQ, pon <code>USD=0.128205128</code>). Déjalo vacío para cobrar solo en la moneda del producto.
                  </>
                ) : (
                  <>
                    Format: <code>CODE=rate</code> comma-separated (e.g., if your base currency is USD, enter <code>GTQ=7.8</code>; if GTQ, enter <code>USD=0.128205128</code>). Leave blank to charge only in the product currency.
                  </>
                )}
              </p>
            </div>

            {/* Apple Pay Domain Association (Whop / Stripe) */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      {isEs
                        ? "Apple Pay — Verificación de dominio (Whop / Stripe)"
                        : "Apple Pay — Domain Verification (Whop / Stripe)"}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        storeApplePayEdit.trim()
                          ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                          : "bg-slate-100 text-slate-500 ring-1 ring-slate-200"
                      }`}
                    >
                      {storeApplePayEdit.trim()
                        ? isEs
                          ? "Configurado"
                          : "Configured"
                        : isEs
                          ? "Opcional"
                          : "Optional"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {isEs ? (
                      <>
                        Sube o pega el archivo <code className="font-mono">apple-developer-merchantid-domain-association</code> de Whop o Stripe para activar Apple Pay en tu dominio.
                      </>
                    ) : (
                      <>
                        Upload or paste the <code className="font-mono">apple-developer-merchantid-domain-association</code> file from Whop or Stripe to enable Apple Pay on your domain.
                      </>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
                    {isEs ? "Subir archivo" : "Upload file"}
                    <input
                      type="file"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 50_000) {
                          setError(
                            isEs
                              ? "El archivo de Apple Pay supera el tamaño máximo (50 KB)."
                              : "Apple Pay file exceeds the maximum size (50 KB).",
                          );
                          return;
                        }
                        const text = (await file.text()).trim();
                        setStoreApplePayEdit(text);
                        setFeedback(
                          isEs
                            ? "Archivo de Apple Pay cargado. Haz clic en Guardar cambios para publicarlo."
                            : "Apple Pay file loaded. Click Save store settings to publish it.",
                        );
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {storeApplePayEdit.trim() && (
                    <button
                      type="button"
                      onClick={() => setStoreApplePayEdit("")}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      {isEs ? "Limpiar" : "Clear"}
                    </button>
                  )}
                </div>
              </div>
              <textarea
                rows={3}
                value={storeApplePayEdit}
                onChange={(e) => setStoreApplePayEdit(e.target.value)}
                placeholder={
                  isEs
                    ? "Pega aquí el contenido del archivo apple-developer-merchantid-domain-association o usa el botón Subir archivo..."
                    : "Paste the contents of apple-developer-merchantid-domain-association here or click Upload file..."
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-[11px] leading-relaxed"
              />
              <p className="text-[11px] text-slate-500">
                {isEs
                  ? "Se publica automáticamente sin login en:"
                  : "Automatically published publicly at:"}{" "}
                <a
                  href={`${props.appUrl}/.well-known/apple-developer-merchantid-domain-association`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-teal-700 underline hover:text-teal-800"
                >
                  {props.appUrl}/.well-known/apple-developer-merchantid-domain-association
                </a>
              </p>
            </div>

            {/* Conversion Pixels (Meta, GA4, TikTok) */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {isEs
                    ? "Píxeles de conversión y analítica (opcional)"
                    : "Conversion Pixels & Analytics (optional)"}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isEs ? (
                    <>
                      Dispara automáticamente <code className="font-mono">InitiateCheckout</code> al abrir el checkout y <code className="font-mono">Purchase</code> al confirmarse el pago.
                    </>
                  ) : (
                    <>
                      Automatically fires <code className="font-mono">InitiateCheckout</code> when checkout opens and <code className="font-mono">Purchase</code> when payment is confirmed.
                    </>
                  )}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Meta Pixel ID
                  </label>
                  <input
                    value={storeMetaPixelEdit}
                    onChange={(e) => setStoreMetaPixelEdit(e.target.value)}
                    placeholder="123456789012345"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Google Analytics 4 (GA4)
                  </label>
                  <input
                    value={storeGa4Edit}
                    onChange={(e) => setStoreGa4Edit(e.target.value)}
                    placeholder="G-XXXXXXXXXX"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    TikTok Pixel ID
                  </label>
                  <input
                    value={storeTiktokPixelEdit}
                    onChange={(e) => setStoreTiktokPixelEdit(e.target.value)}
                    placeholder="CXXXXXXXXXXXXXXXXX"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Abandoned Checkout Recovery */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2.5 text-sm font-bold text-slate-900">
                  <input
                    type="checkbox"
                    checked={storeAbandonedRecoveryEdit}
                    onChange={(e) =>
                      setStoreAbandonedRecoveryEdit(e.target.checked)
                    }
                    className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>
                    {isEs
                      ? "Recuperación automática de pagos abandonados"
                      : "Automatic abandoned checkout recovery"}
                  </span>
                </label>
                <button
                  type="button"
                  disabled={runningAbandonedRecovery}
                  onClick={async () => {
                    setRunningAbandonedRecovery(true);
                    setError("");
                    setFeedback("");
                    try {
                      const res = await fetch("/api/admin/abandoned-recovery", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ storeId: selectedStoreId }),
                      });
                      const data = (await res.json()) as {
                        sent?: number;
                        checked?: number;
                        skippedAlreadyPaid?: number;
                        error?: string;
                      };
                      if (!res.ok) {
                        setError(
                          data.error ||
                            "No se pudo ejecutar la recuperación de pagos.",
                        );
                      } else {
                        setFeedback(
                          `Revisadas ${data.checked ?? 0} órdenes pendientes (>1h): ${data.sent ?? 0} recordatorio(s) enviados.`,
                        );
                      }
                    } finally {
                      setRunningAbandonedRecovery(false);
                    }
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {runningAbandonedRecovery
                    ? isEs ? "Revisando..." : "Checking..."
                    : isEs ? "Revisar y enviar ahora" : "Check & send now"}
                </button>
              </div>
              <p className="text-xs text-slate-500">
                {isEs ? (
                  <>
                    Si un comprador deja una orden en <code className="font-mono">pending</code> por más de 1 hora sin haber completado la compra, PayFlan le envía 1 solo correo amable con su enlace directo para retomar el pago.
                  </>
                ) : (
                  <>
                    If a buyer leaves an order in <code className="font-mono">pending</code> for more than 1 hour without completing checkout, PayFlan sends 1 gentle reminder email with a direct link to resume payment.
                  </>
                )}
              </p>
            </div>

            {/* Native Telegram Alerts & DB Backup */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {isEs ? "Alertas a Telegram y Backup SQLite" : "Telegram Alerts & SQLite Backup"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isEs ? (
                      <>
                        Recibe alertas en tiempo real de ventas, renovaciones, transferencias y reembolsos. También puedes usar variables globales en <code>.env.docker</code>.
                      </>
                    ) : (
                      <>
                        Receive real-time alerts for sales, renewals, bank transfers, and refunds. You can also set global env vars in <code>.env.docker</code>.
                      </>
                    )}
                  </p>
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={storeTgEnabled}
                    onChange={(e) => setStoreTgEnabled(e.target.checked)}
                  />
                  {isEs ? "Activar alertas" : "Enable alerts"}
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Telegram Bot Token (@BotFather)
                  </label>
                  <input
                    type="password"
                    value={storeTgToken}
                    onChange={(e) => setStoreTgToken(e.target.value)}
                    placeholder={
                      activeStore?.hasTelegramBotToken
                        ? isEs
                          ? "•••••••• (cifrado guardado — escribe para reemplazar)"
                          : "•••••••• (encrypted & saved — type to replace)"
                        : "123456:ABC-DEF..."
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Telegram Chat ID
                  </label>
                  <input
                    value={storeTgChatId}
                    onChange={(e) => setStoreTgChatId(e.target.value)}
                    placeholder="-1001234567890"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={testingTg}
                  onClick={() => void handleTestTelegram()}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-[0_1px_1px_rgba(15,23,42,0.03)] hover:bg-slate-50 disabled:opacity-60"
                >
                  {testingTg
                    ? isEs ? "Enviando..." : "Sending..."
                    : isEs ? "🔔 Probar alerta Telegram" : "🔔 Test Telegram alert"}
                </button>
                <button
                  type="button"
                  disabled={runningBackup}
                  onClick={() => void handleRunDbBackup()}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-[0_1px_1px_rgba(15,23,42,0.03)] hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-900 disabled:opacity-60"
                >
                  {runningBackup
                    ? isEs ? "Respaldando..." : "Backing up..."
                    : isEs ? "🗄️ Enviar backup SQLite a Telegram" : "🗄️ Send SQLite backup to Telegram"}
                </button>
                {activeStore?.hasTelegramBotToken && (
                  <button
                    type="button"
                    disabled={clearingTgToken}
                    onClick={() => void handleClearTelegramToken()}
                    className="rounded-lg border border-rose-200/80 bg-rose-50/70 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100/90 disabled:opacity-60"
                  >
                    {clearingTgToken
                      ? isEs
                        ? "Borrando..."
                        : "Clearing..."
                      : isEs
                        ? "Borrar token"
                        : "Clear token"}
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="submit"
                className="rounded-lg btn-primary shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 px-5 py-2.5 text-sm font-semibold text-white"
              >
                {isEs ? "Guardar configuración de tienda" : "Save store settings"}
              </button>
              <div className="flex flex-wrap gap-2">
                {activeStore && !activeStore.isDefault && (
                  <button
                    type="button"
                    onClick={() => void handleSetDefaultStore(activeStore.id)}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-teal-700 shadow-[0_1px_1px_rgba(15,23,42,0.03)] hover:border-teal-300 hover:bg-teal-50/50"
                  >
                    {isEs ? "★ Hacer tienda principal" : "★ Set as default store"}
                  </button>
                )}
                {activeStore && props.stores.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleDeleteStore(activeStore.id, activeStore.name)
                    }
                    className="rounded-lg border border-rose-200/80 bg-rose-50/70 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100/90"
                  >
                    {isEs ? "Eliminar esta tienda" : "Delete this store"}
                  </button>
                )}
              </div>
            </div>
          </form>
        )}

        {tab === "settings" && activeStore && (
          <div className="mt-6">
            <StoreProSettingsPanel
              key={`pro-settings-${activeStore.id}`}
              storeId={activeStore.id}
              storeName={activeStore.name}
              locale={props.locale}
              isPro={props.initialLicense.valid}
              initialWhiteLabel={activeStore.whiteLabelEnabled}
              hasDiscordWebhook={activeStore.hasDiscordWebhook}
              hasSlackWebhook={activeStore.hasSlackWebhook}
              initialEmailCustomizationJson={activeStore.emailCustomizationJson}
              onGoToPro={() => selectTab("pro")}
              onSaved={(msg) => {
                setError("");
                setFeedback(msg);
                router.refresh();
              }}
              onError={(msg) => {
                setFeedback("");
                setError(msg);
              }}
            />
          </div>
        )}

        {/* TAB: CUSTOMERS CRM & VERIFIED REVIEWS */}
        {tab === "customers" && (
          <div className="space-y-6">
            <CustomersPanel
              locale={props.locale}
              customers={props.crmCustomers ?? []}
              defaultCurrency={activeStore?.defaultCurrency || "GTQ"}
            />
            {activeStore && (
              <ReviewsModerationPanel
                locale={props.locale}
                storeId={activeStore.id}
                products={props.initialProducts.map((p) => ({
                  id: p.id,
                  name: p.name,
                }))}
              />
            )}
          </div>
        )}

        {/* TAB: SETUP CHECKLIST & RUNTIME DIAGNOSTICS */}
        {tab === "setup" && (
          <SetupChecklistPanel
            locale={props.locale}
            storeName={activeStore?.name || (isEs ? "Tu tienda" : "Your store")}
            steps={setupSteps}
            diagnostics={props.setupDiagnostics ?? []}
            onNavigateTab={(t) => selectTab(t as DashboardTab)}
            onLaunchWizard={() => setSetupWizardOpen(true)}
          />
        )}

        {/* TAB: SECURITY & AUDIT LOGS (PRO) */}
        {tab === "security" && (
          <SecurityAuditPanel
            locale={props.locale}
            isPro={props.initialLicense.valid}
            onGoToPro={() => selectTab("pro")}
          />
        )}

        {/* TAB 7: PRO (MULTI-STORE, CUSTOM DOMAINS & ED25519 LICENSE) */}
        {tab === "pro" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">
                  {isEs
                    ? "Tu licencia Pro (Ed25519)"
                    : "Your Pro License (Ed25519)"}
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    props.initialLicense.valid
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {props.initialLicense.valid
                    ? isEs
                      ? "PRO ACTIVO"
                      : "PRO ACTIVE"
                    : "CORE"}
                </span>
              </div>
              <p className="text-sm text-slate-600">
                {isEs ? "Estado actual:" : "Current status:"}{" "}
                <strong className="text-slate-900">
                  {props.initialLicense.valid
                    ? isEs
                      ? `${props.initialLicense.holderEmail || props.initialLicense.keyPrefix} (máx. ${props.initialLicense.maxStores ?? "ilimitadas"} tiendas)`
                      : `${props.initialLicense.holderEmail || props.initialLicense.keyPrefix} (max ${props.initialLicense.maxStores ?? "unlimited"} stores)`
                    : isEs
                      ? "Plan Core (1 tienda · sello Powered by PayFlan activo)"
                      : "Core Plan (1 store · Powered by PayFlan badge active)"}
                </strong>
              </p>

              {/* 6 Pro Capabilities Matrix */}
              <div className="grid gap-2 sm:grid-cols-2">
                {PLATFORM_PRO_FEATURES.map((feat) => {
                  const enabled =
                    props.initialLicense.valid &&
                    props.initialLicense.features.includes(feat);
                  const meta = PLATFORM_PRO_FEATURE_LABELS[feat];
                  return (
                    <div
                      key={feat}
                      className={`rounded-xl border p-3 text-xs ${
                        enabled
                          ? "border-emerald-200/80 bg-emerald-50/50"
                          : "border-slate-200/80 bg-slate-50/60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold leading-snug text-slate-900">
                          {meta.title}
                        </span>
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            enabled
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {enabled ? (isEs ? "✓ Activo" : "✓ Active") : "PRO"}
                        </span>
                      </div>
                      <p className="mt-1 leading-4 text-slate-500">
                        {meta.description}
                      </p>
                    </div>
                  );
                })}
              </div>
              {props.initialLicense.valid && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {props.initialLicense.features.map((f) => (
                    <span
                      key={f}
                      className="rounded-md bg-teal-50 px-2.5 py-1 font-mono font-semibold text-teal-800"
                    >
                      ✓ {f}
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => void handleDeactivateLicense()}
                    className="ml-auto rounded-lg border border-red-200 px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    {isEs ? "Desactivar" : "Deactivate"}
                  </button>
                </div>
              )}
              <form onSubmit={handleActivateLicense} className="space-y-3">
                <textarea
                  rows={3}
                  required
                  value={licenseToken}
                  onChange={(e) => setLicenseToken(e.target.value)}
                  placeholder={
                    isEs
                      ? "Pega tu token PAYLIC1...."
                      : "Paste your PAYLIC1... token"
                  }
                  className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg btn-primary shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 px-4 py-2 text-sm font-semibold text-white"
                >
                  {isEs ? "Activar Licencia Pro" : "Activate Pro License"}
                </button>
              </form>

              {props.isLicenseIssuer && <IssuedProLedgerPanel />}
            </section>

            <section className="space-y-6 rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-6">
              <div className="space-y-3">
                <h3 className="font-bold">
                  {isEs ? "Tus tiendas" : "Your stores"} ({props.stores.length})
                </h3>
                <div className="space-y-2">
                  {props.stores.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">
                            {s.name}
                          </span>
                          {s.isDefault && (
                            <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                              {isEs ? "Principal (/)" : "Default (/)"}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-slate-500">
                          /store/{s.slug} · {s.defaultCurrency}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            window.location.assign(
                              `/dashboard?store=${encodeURIComponent(s.id)}&tab=settings`,
                            )
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 shadow-[0_1px_1px_rgba(15,23,42,0.03)] hover:bg-slate-50"
                        >
                          {isEs ? "Editar" : "Edit"}
                        </button>
                        {!s.isDefault && (
                          <button
                            type="button"
                            onClick={() => void handleSetDefaultStore(s.id)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-teal-700 shadow-[0_1px_1px_rgba(15,23,42,0.03)] hover:border-teal-300 hover:bg-teal-50/50"
                          >
                            {isEs ? "Hacer principal" : "Set as default"}
                          </button>
                        )}
                        {props.stores.length > 1 && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteStore(s.id, s.name)}
                            className="rounded-lg border border-rose-200/80 bg-rose-50/70 px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-100/90"
                          >
                            {isEs ? "Eliminar" : "Delete"}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <form
                onSubmit={handleCreateStore}
                className="space-y-3 border-t border-slate-200 pt-5"
              >
                <h3 className="font-bold">
                  {isEs
                    ? "Crear tienda adicional (Pro)"
                    : "Create additional store (Pro)"}
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    required
                    value={newStoreName}
                    onChange={(e) => setNewStoreName(e.target.value)}
                    placeholder={
                      isEs ? "Nombre de nueva tienda" : "New store name"
                    }
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    required
                    value={newStoreSlug}
                    onChange={(e) => setNewStoreSlug(e.target.value)}
                    placeholder={isEs ? "slug-tienda" : "store-slug"}
                    className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg btn-primary px-4 py-2 text-sm font-medium text-white shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105"
                >
                  {isEs ? "Crear tienda adicional" : "Create additional store"}
                </button>
              </form>

              <form
                onSubmit={handleAddDomain}
                className="space-y-3 border-t border-slate-200 pt-5"
              >
                <h3 className="font-bold">
                  {isEs
                    ? "Dominios personalizados (Pro)"
                    : "Custom domains (Pro)"}
                </h3>
                <div className="flex gap-2">
                  <input
                    required
                    value={newDomain}
                    onChange={(e) => setNewDomain(e.target.value)}
                    placeholder={isEs ? "pagos.ejemplo.com" : "pay.example.com"}
                    className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="rounded-lg btn-primary px-4 py-2 text-sm font-medium text-white shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105"
                  >
                    {isEs ? "Agregar" : "Add"}
                  </button>
                </div>
                {props.initialDomains.length > 0 && (
                  <div className="space-y-2 text-xs text-slate-600">
                    {props.initialDomains.map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"
                      >
                        <div className="truncate font-mono">
                          <p className="font-semibold text-slate-900">
                            {d.hostname}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {d.verifiedAt
                              ? isEs
                                ? "✓ Verificado"
                                : "✓ Verified"
                              : `TXT _payments-verify.${d.hostname} = ${d.verificationToken}`}
                          </p>
                        </div>
                        {!d.verifiedAt && (
                          <button
                            type="button"
                            onClick={() => void handleVerifyDomain(d.id)}
                            className="shrink-0 rounded-lg btn-primary shadow-[0_1px_2px_rgba(13,148,136,0.2)] transition hover:brightness-105 px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            {isEs ? "Verificar DNS" : "Verify DNS"}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </form>
            </section>
          </div>
        )}
        </main>
      </div>
      <OrderDetailDrawer
        locale={props.locale}
        order={activeDrawerOrder}
        storeName={activeStore?.name}
        onClose={() => setSelectedDrawerOrderId(null)}
        onApproveManual={(orderId) => {
          setSelectedDrawerOrderId(null);
          void handleApproveOrder(orderId);
        }}
        onRejectManual={(orderId) => {
          setSelectedDrawerOrderId(null);
          void handleRejectOrder(orderId);
        }}
        onRefund={(orderId) => {
          setSelectedDrawerOrderId(null);
          void handleRefundOrder(orderId);
        }}
        onShippingUpdated={() => router.refresh()}
      />
      {activeStore && (
        <SetupWizard
          open={setupWizardOpen}
          onClose={() => setSetupWizardOpen(false)}
          locale={props.locale ?? "en"}
          demoMode={props.demoMode}
          appUrl={props.appUrl}
          store={{
            id: activeStore.id,
            name: activeStore.name,
            slug: activeStore.slug,
            storeType: activeStore.storeType,
            defaultCurrency: activeStore.defaultCurrency,
            primaryColor: activeStore.primaryColor,
          }}
          hasGateway={props.configuredGateways.some((g) => g.enabled)}
          hasProduct={props.initialProducts.length > 0}
          firstProductSlug={props.initialProducts[0]?.slug ?? null}
          onCompleted={() => router.refresh()}
          onOpenGatewaysTab={() => selectTab("gateways")}
        />
      )}
      {embedModalProduct && activeStore && (() => {
        const cleanBase = props.appUrl.replace(/\/+$/, "");
        const productUrl = `${cleanBase}/buy/${embedModalProduct.slug}?store=${encodeURIComponent(activeStore.slug)}`;
        const snippet = `<a href="${productUrl}" data-payflan-overlay>\n  ${isEs ? "Comprar" : "Buy"} ${embedModalProduct.name}\n</a>\n<script src="${cleanBase}/embed.js" async></script>`;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
            onClick={() => setEmbedModalProduct(null)}
          >
            <div
              className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                    {isEs
                      ? "Checkout Popup Embebido · 0% PCI"
                      : "Embedded Checkout Popup · 0% PCI"}
                  </p>
                  <h3 className="mt-0.5 text-base font-bold text-slate-900">
                    {isEs ? "Incrustar:" : "Embed:"} {embedModalProduct.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEmbedModalProduct(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  ✕
                </button>
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-600">
                {isEs
                  ? "Pega estas líneas en tu landing (HTML, WordPress, Framer, Webflow o Carrd). Al hacer clic se abrirá el checkout en modal sin sacar al cliente de tu sitio."
                  : "Paste these lines into your landing page (HTML, WordPress, Framer, Webflow, or Carrd). Clicking opens checkout in a modal without leaving your site."}
              </p>
              <pre className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-6 text-slate-800">
                {snippet}
              </pre>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEmbedModalProduct(null)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {isEs ? "Cerrar" : "Close"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(snippet);
                    setEmbedCopied(true);
                    window.setTimeout(() => setEmbedCopied(false), 1800);
                  }}
                  className="btn-primary rounded-lg px-4 py-2 text-xs font-semibold text-white"
                >
                  {embedCopied
                    ? isEs
                      ? "✓ ¡Código copiado!"
                      : "✓ Snippet copied!"
                    : isEs
                      ? "Copiar snippet HTML"
                      : "Copy HTML snippet"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
