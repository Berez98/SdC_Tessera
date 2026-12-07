import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server.js";
import { finalizeDueEventPolls } from "../../../../lib/calendar/finalize.ts";

export const dynamic = "force-dynamic";

function isAuthorized(authHeader: string | null, secret: string): boolean {
  if (!authHeader) return false;
  const expectedDigest = createHash("sha256")
    .update(`Bearer ${secret}`, "utf8")
    .digest();
  const actualDigest = createHash("sha256")
    .update(authHeader.trim(), "utf8")
    .digest();
  return timingSafeEqual(expectedDigest, actualDigest);
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "cron_not_configured" },
      { status: 503 },
    );
  }

  if (!isAuthorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json(
      { ok: false, error: "unauthorized" },
      { status: 401 },
    );
  }

  const summary = await finalizeDueEventPolls({ awaitNotifications: true });
  return NextResponse.json({ ok: true, ...summary }, { status: 200 });
}
