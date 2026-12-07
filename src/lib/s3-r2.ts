const encoder = new TextEncoder();

export interface R2S3Config {
  endpoint: string; // e.g. https://<account_id>.r2.cloudflarestorage.com
  region: string; // "auto" for Cloudflare R2
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function sha256HexBytes(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(data));
  return toHex(new Uint8Array(digest));
}

async function hmacSha256Raw(
  key: Uint8Array,
  message: string,
): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    encoder.encode(message),
  );
  return new Uint8Array(sig);
}

/**
 * Encodes an R2 object key per AWS SigV4 RFC 3986 path segment rules.
 */
export function encodeS3Key(key: string): string {
  const clean = key.replace(/^\/+/, "").replace(/\\/g, "/");
  if (!clean || clean.includes("..")) {
    throw new Error("Invalid storage key.");
  }
  return clean
    .split("/")
    .map((seg) =>
      encodeURIComponent(seg).replace(
        /[!'()*]/g,
        (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join("/");
}

export function formatAmzDate(date: Date): {
  amzDate: string;
  dateStamp: string;
} {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

export async function signS3Request(input: {
  config: R2S3Config;
  method: "GET" | "PUT" | "DELETE";
  key: string;
  body?: Uint8Array;
  contentType?: string;
  now?: Date;
}): Promise<{ url: string; headers: Record<string, string> }> {
  const { config, method, key } = input;
  const baseEndpoint = config.endpoint.replace(/\/+$/, "");
  const encodedKey = encodeS3Key(key);
  const canonicalUri = `/${encodeURIComponent(config.bucket)}/${encodedKey}`;
  const fullUrl = `${baseEndpoint}${canonicalUri}`;
  const parsedUrl = new URL(fullUrl);

  const bodyBytes = input.body ?? new Uint8Array(0);
  const payloadHash = await sha256HexBytes(bodyBytes);
  const { amzDate, dateStamp } = formatAmzDate(input.now ?? new Date());

  const headersToSign: Record<string, string> = {
    host: parsedUrl.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (input.contentType) {
    headersToSign["content-type"] = input.contentType;
  }

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${headersToSign[k].trim()}\n`)
    .join("");
  const signedHeaders = sortedHeaderKeys.join(";");

  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const canonicalHash = await sha256HexBytes(encoder.encode(canonicalRequest));
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    canonicalHash,
  ].join("\n");

  const kDate = await hmacSha256Raw(
    encoder.encode(`AWS4${config.secretAccessKey}`),
    dateStamp,
  );
  const kRegion = await hmacSha256Raw(kDate, config.region);
  const kService = await hmacSha256Raw(kRegion, "s3");
  const kSigning = await hmacSha256Raw(kService, "aws4_request");
  const signature = toHex(await hmacSha256Raw(kSigning, stringToSign));

  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const requestHeaders: Record<string, string> = {
    Authorization: authorization,
    "x-amz-date": amzDate,
    "x-amz-content-sha256": payloadHash,
  };
  if (input.contentType) {
    requestHeaders["Content-Type"] = input.contentType;
  }

  return { url: fullUrl, headers: requestHeaders };
}

export function resolveR2S3ConfigFromEnv(): R2S3Config | null {
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  if (!accessKeyId || !secretAccessKey || !bucket) {
    return null;
  }

  const explicitEndpoint = process.env.R2_ENDPOINT?.trim();
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const endpoint =
    explicitEndpoint ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");

  if (!endpoint) {
    return null;
  }

  const region = process.env.R2_REGION?.trim() || "auto";
  return { endpoint, region, bucket, accessKeyId, secretAccessKey };
}
