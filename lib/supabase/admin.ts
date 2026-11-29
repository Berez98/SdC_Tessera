import "server-only";

import { createClient } from "@supabase/supabase-js";
import { getPublicConfig } from "./config.ts";
import type { Database } from "./database.types";

export function createAdminClient() {
  const { url } = getPublicConfig();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key?.startsWith("sb_secret_")) {
    throw new Error("SUPABASE_SECRET_KEY richiede una chiave secret lato server.");
  }

  return createClient<Database>(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
