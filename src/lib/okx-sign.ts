import { createHmac } from "node:crypto";

/** OKX signature: base64 of HMAC-SHA256 over timestamp + method + path with query + body. */
export function okxSignature(secret: string, timestamp: string, method: string, requestPath: string, body = "") {
  return createHmac("sha256", secret).update(timestamp + method + requestPath + body).digest("base64");
}

/** The "perm" of an OKX key is a list like "read_only,trade". Only a key with nothing but read_only is accepted. */
export function isReadOnly(perm: string | null | undefined) {
  const parts = (perm ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  return parts.length > 0 && parts.every((p) => p === "read_only");
}
