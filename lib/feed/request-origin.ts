import "server-only";

import { headers } from "next/headers.js";

export async function getRequestOrigin(): Promise<string | null> {
  try {
    const headerList = await headers();
    const forwardedHost = headerList.get("x-forwarded-host") ?? headerList.get("host");
    const host = forwardedHost?.split(",")[0]?.trim();
    if (!host) return null;
    const forwardedProto = headerList.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const proto = forwardedProto === "http" ? "http" : "https";
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return null;
  }
}
