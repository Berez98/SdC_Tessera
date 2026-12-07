import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server.js";
import { getPublicConfig } from "./lib/supabase/config.ts";
import type { Database } from "./lib/supabase/database.types";

export async function proxy(request: NextRequest) {
  const { url, key } = getPublicConfig();
  const pending = new Map<string, { value: string; options: CookieOptions }>();
  const cacheHeaders: Record<string, string> = {};
  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (values, headers) => {
        for (const { name, value, options } of values) {
          request.cookies.set(name, value);
          pending.set(name, { value, options });
        }
        Object.assign(cacheHeaders, headers);
      },
    },
  });

  const { data: { user }, error } = await supabase.auth.getUser();
  if (error && !isAuthSessionMissingError(error)) {
    console.error("Session verification failed", { code: error.code, status: error.status });
  }

  function finish(response: NextResponse) {
    for (const [name, { value, options }] of pending) {
      response.cookies.set(name, value, options);
    }
    for (const [name, value] of Object.entries(cacheHeaders)) {
      response.headers.set(name, value);
    }
    return response;
  }

  const path = request.nextUrl.pathname;
  if (!user && path !== "/login") {
    return finish(NextResponse.redirect(new URL("/login", request.url)));
  }
  if (user && path === "/login") {
    return finish(NextResponse.redirect(new URL("/", request.url)));
  }
  if (user && (path === "/admin" || path.startsWith("/admin/"))) {
    const { data: profile, error: profileError } = await supabase
      .from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profileError) {
      console.error("Admin authorization lookup failed", { code: profileError.code });
    }
    if (profileError || profile?.role !== "admin") {
      return finish(NextResponse.redirect(new URL("/", request.url)));
    }
  }

  return finish(NextResponse.next({ request }));
}

export const config = {
  matcher: [
    "/((?!_next/|favicon\\.ico$|sw\\.js$|manifest\\.webmanifest$|apple-touch-icon\\.png$|icons/|api/cron/finalize-event-polls$).*)",
  ],
};
