import "server-only";
import { headers } from "next/headers";

/** عنوان IP الحقيقي مع مراعاة عدد الوكلاء الموثوقين (لتجنّب انتحال X-Forwarded-For). */
export function clientIpFrom(h: Headers): string {
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 1);
  const xff = h.get("x-forwarded-for");
  if (hops > 0 && xff) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    return parts[Math.max(0, parts.length - hops)] ?? "unknown";
  }
  return h.get("x-real-ip") ?? "local";
}

export async function clientIp(): Promise<string> {
  return clientIpFrom(await headers());
}
