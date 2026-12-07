import type {
  BankAccountInstruction,
  GatewayCheckoutInput,
  GatewayCheckoutResult,
  GatewayMetadata,
  GatewayRuntimeContext,
  PaymentGatewayAdapter,
} from "./types";

export const manualBankGtMetadata: GatewayMetadata = {
  id: "manual_bank_gt",
  name: "Transferencia Bancaria / Depósito / QR (Guatemala)",
  region: "guatemala",
  wave: 1,
  implemented: true,
  description:
    "Acepta depósitos o transferencias (Banco Industrial, Banrural, BAC, G&T Continental, Fri / QR) con carga de boleta y aprobación en 1 clic.",
  supportedCurrencies: ["GTQ", "USD"],
  capabilities: {
    oneTime: true,
    subscriptions: false,
    refunds: false,
    webhooks: false,
    manualVerification: true,
  },
  credentialFields: [],
  publicConfigFields: [
    {
      key: "bankAccounts",
      label: "Cuentas bancarias (JSON)",
      type: "json",
      required: true,
      placeholder:
        '[{"bankName":"Banco Industrial","accountType":"Monetaria","accountNumber":"000-000000-0","accountHolder":"Mi Empresa S.A.","currency":"GTQ"}]',
      helpText:
        "Lista JSON de cuentas bancarias o QR que verá el cliente al elegir transferencia.",
    },
    {
      key: "instructions",
      label: "Instrucciones adicionales",
      type: "textarea",
      required: false,
      placeholder:
        "Coloca el número de orden en la referencia de tu transferencia y sube la captura de pantalla.",
    },
  ],
};

function parseBankAccounts(raw: unknown): BankAccountInstruction[] {
  if (Array.isArray(raw)) {
    return raw.filter(
      (item): item is BankAccountInstruction =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as BankAccountInstruction).bankName === "string" &&
        typeof (item as BankAccountInstruction).accountNumber === "string",
    );
  }
  if (typeof raw === "string") {
    try {
      return parseBankAccounts(JSON.parse(raw));
    } catch {
      return [];
    }
  }
  return [];
}

export const manualBankGtGateway: PaymentGatewayAdapter = {
  metadata: manualBankGtMetadata,

  async createCheckout(
    input: GatewayCheckoutInput,
    ctx: GatewayRuntimeContext,
  ): Promise<GatewayCheckoutResult> {
    const accounts = parseBankAccounts(ctx.publicConfig.bankAccounts);
    const matchingCurrency = accounts.filter(
      (a) => a.currency.toUpperCase() === input.currency.toUpperCase(),
    );
    const effectiveAccounts =
      matchingCurrency.length > 0 ? matchingCurrency : accounts;

    const referenceCode = `GT-${input.orderNumber}`;

    return {
      flow: "manual_instructions",
      gatewaySessionId: referenceCode,
      instructions: {
        referenceCode,
        amountCents: input.amountCents,
        currency: input.currency.toUpperCase(),
        bankAccounts: effectiveAccounts,
        notes:
          typeof ctx.publicConfig.instructions === "string"
            ? ctx.publicConfig.instructions
            : "Realiza la transferencia o depósito indicando el código de referencia y sube tu comprobante.",
      },
    };
  },
};
