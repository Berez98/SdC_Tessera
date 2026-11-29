"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getPublicConfig } from "./config";
import type { Database } from "./database.types";

export function createClient() {
  const { url, key } = getPublicConfig();
  return createBrowserClient<Database>(url, key);
}
