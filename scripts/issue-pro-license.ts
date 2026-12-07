/**
 * CLI utility to generate your Ed25519 keypair and issue signed Pro license keys
 * for your self-hosted Payments customers.
 *
 * Usage:
 *   npx tsx scripts/issue-pro-license.ts keygen
 *   npx tsx scripts/issue-pro-license.ts issue <privateKeyBase64Url> <email> [maxStores] [expiresAtIso]
 */
import {
  generateLicenseKeyPair,
  PLATFORM_PRO_FEATURES,
  signPlatformLicense,
} from "../src/lib/platform-license";
import { generateLicenseKey } from "../src/lib/crypto";

async function main() {
  const [command, ...args] = process.argv.slice(2);

  if (command === "keygen") {
    const pair = await generateLicenseKeyPair();
    console.log("Ed25519 License Keypair Generated:");
    console.log("");
    console.log("LICENSE_PUBLIC_KEY (embed / set on customer deployments):");
    console.log(pair.publicKeyBase64Url);
    console.log("");
    console.log("LICENSE_PRIVATE_KEY (KEEP SECRET — only on your license issuer):");
    console.log(pair.privateKeyBase64Url);
    return;
  }

  if (command === "issue") {
    const [privateKey, email, maxStoresRaw, expiresAtRaw] = args;
    if (!privateKey || !email) {
      console.error(
        "Usage: npx tsx scripts/issue-pro-license.ts issue <privateKey> <email> [maxStores] [expiresAtIso]",
      );
      process.exit(1);
    }

    const maxStores =
      maxStoresRaw && maxStoresRaw !== "unlimited" ? Number(maxStoresRaw) : null;
    const token = await signPlatformLicense(
      {
        key: generateLicenseKey("PRO"),
        plan: "pro",
        email,
        features: [...PLATFORM_PRO_FEATURES],
        maxStores: Number.isFinite(maxStores) ? maxStores : null,
        issuedAt: new Date().toISOString(),
        expiresAt: expiresAtRaw || null,
      },
      privateKey,
    );
    console.log("Signed Pro License Token:");
    console.log(token);
    return;
  }

  console.log("Commands: keygen | issue");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
