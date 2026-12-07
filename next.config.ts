import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

if (
  process.env.NODE_ENV === "development" &&
  process.env.CLOUDFLARE_DEV === "1"
) {
  initOpenNextCloudflareForDev();
}

const isCloudflareBuild = process.env.CLOUDFLARE_BUILD === "1";

const nextConfig: NextConfig = {
  output: isCloudflareBuild ? undefined : "standalone",
  serverExternalPackages: ["@libsql/client"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
