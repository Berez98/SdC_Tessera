import "server-only";

import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getPublicConfig } from "./config";
import type { Database } from "./database.types";

export async function createClient(mode: "read-only" | "read-write" = "read-only") {
  const { url, key } = getPublicConfig();
  const store = await cookies();
  const adapter: CookieMethodsServer = { getAll: () => store.getAll() };
  if (mode === "read-write") {
    adapter.setAll = (values) => {
      for (const { name, value, options } of values) {
        store.set(name, value, options);
      }
    };
  }

  return createServerClient<Database>(url, key, {
    cookies: adapter,
  });
}
