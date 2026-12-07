import { createHash } from "node:crypto";

/**
 * The caller's IP address as a short hash, for rate limits only (the address itself is never stored).
 * On Vercel x-forwarded-for is set by the platform (a client cannot fake it); its first entry is the client.
 */
export function clientIpKey(request: Request): string {
  const sForwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const sIp = sForwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
  return createHash("sha256").update(`timeroni-rate:${sIp}`).digest("base64url").slice(0, 22);
}
