import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types.ts";

export type MediaBucket = "post-images" | "avatars";

export type SignedUrls = {
  urls: Map<string, string>;
  failed: Set<string>;
};

export async function signPaths(
  client: SupabaseClient<Database>,
  bucket: MediaBucket,
  paths: string[],
  expiresIn: number,
): Promise<SignedUrls> {
  const urls = new Map<string, string>();
  const failed = new Set<string>();
  const distinct = [...new Set(paths)];
  if (distinct.length === 0) return { urls, failed };

  const { data, error } = await client.storage
    .from(bucket)
    .createSignedUrls(distinct, expiresIn);

  if (error || !data) {
    console.error("Signed URL batch failed", { bucket, code: error?.name ?? "missing_data" });
    distinct.forEach((path) => failed.add(path));
    return { urls, failed };
  }

  for (const result of data) {
    if (result.path && result.signedUrl && !result.error) {
      urls.set(result.path, result.signedUrl);
    }
  }
  distinct.forEach((path) => {
    if (!urls.has(path)) failed.add(path);
  });
  return { urls, failed };
}
