import "server-only";

import fs from "node:fs/promises";
import path from "node:path";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export interface StoredObject {
  data: Uint8Array;
  contentType: string;
}

export interface AppStorageAdapter {
  readonly driver: "cloudflare-r2" | "local-fs";
  put(
    key: string,
    data: ArrayBuffer | Uint8Array,
    options?: { contentType?: string },
  ): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
}

function resolveSafeLocalPath(rootDir: string, key: string): string {
  const normalizedKey = key.replace(/^\/+/, "").replace(/\\/g, "/");
  if (!normalizedKey || normalizedKey.includes("..")) {
    throw new Error("Invalid storage key.");
  }
  const resolvedRoot = path.resolve(rootDir);
  const fullPath = path.resolve(resolvedRoot, normalizedKey);
  if (!fullPath.startsWith(resolvedRoot + path.sep) && fullPath !== resolvedRoot) {
    throw new Error("Storage path escapes storage root.");
  }
  return fullPath;
}

function createLocalStorageAdapter(rootDir: string): AppStorageAdapter {
  return {
    driver: "local-fs",
    async put(key, data, options) {
      const target = resolveSafeLocalPath(rootDir, key);
      await fs.mkdir(path.dirname(target), { recursive: true });
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      await fs.writeFile(target, bytes);
      await fs.writeFile(
        `${target}.meta.json`,
        JSON.stringify({
          contentType: options?.contentType || "application/octet-stream",
        }),
        "utf8",
      );
    },
    async get(key) {
      const target = resolveSafeLocalPath(rootDir, key);
      try {
        const buffer = await fs.readFile(target);
        let contentType = "application/octet-stream";
        try {
          const meta = JSON.parse(
            await fs.readFile(`${target}.meta.json`, "utf8"),
          ) as { contentType?: string };
          if (meta.contentType) contentType = meta.contentType;
        } catch {
          // fallback content type
        }
        return { data: new Uint8Array(buffer), contentType };
      } catch {
        return null;
      }
    },
    async delete(key) {
      const target = resolveSafeLocalPath(rootDir, key);
      await fs.rm(target, { force: true });
      await fs.rm(`${target}.meta.json`, { force: true });
    },
  };
}

export async function getStorage(): Promise<AppStorageAdapter> {
  if (process.env.RUNTIME_MODE === "cloudflare") {
    try {
      const { env } = await getCloudflareContext({ async: true });
      if (env?.STORAGE) {
        const bucket = env.STORAGE;
        return {
          driver: "cloudflare-r2",
          async put(key, data, options) {
            await bucket.put(key, data, {
              httpMetadata: {
                contentType: options?.contentType || "application/octet-stream",
              },
            });
          },
          async get(key) {
            const obj = await bucket.get(key);
            if (!obj) return null;
            const buf = await obj.arrayBuffer();
            return {
              data: new Uint8Array(buf),
              contentType:
                obj.httpMetadata?.contentType || "application/octet-stream",
            };
          },
          async delete(key) {
            await bucket.delete(key);
          },
        };
      }
    } catch {
      // Fallback to local storage
    }
  }

  const rootDir = process.env.STORAGE_DIR?.trim() || "./data/storage";
  return createLocalStorageAdapter(rootDir);
}
