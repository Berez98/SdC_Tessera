import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Tables } from "../supabase/database.types";

export const CLEANUP_CONFIRMATION_TTL_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DATE_MS = 8.64e15;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export type CleanupPostSnapshot = Pick<
  Tables<"posts">,
  "id" | "author_id" | "created_at" | "updated_at" | "image_path"
>;

export type CleanupObjectSnapshot = {
  path: string;
  present: boolean;
  objectId: string | null;
  version: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export type CleanupConfirmationPayload = {
  version: 1;
  adminId: string;
  olderThanDays: number;
  cutoff: string;
  issuedAt: number;
  expiresAt: number;
  postCount: number;
  imageCount: number;
  fingerprint: string;
};

export type CleanupDaysResult =
  | { ok: true; olderThanDays: number; cutoff: string }
  | { ok: false };

export function validateCleanupDays(value: unknown, now = Date.now()): CleanupDaysResult {
  if (
    typeof value !== "number"
    || !Number.isSafeInteger(value)
    || value <= 0
    || !Number.isSafeInteger(now)
  ) {
    return { ok: false };
  }
  const duration = value * DAY_MS;
  const cutoffMs = now - duration;
  if (
    !Number.isSafeInteger(duration)
    || !Number.isSafeInteger(cutoffMs)
    || Math.abs(cutoffMs) > MAX_DATE_MS
  ) {
    return { ok: false };
  }
  const date = new Date(cutoffMs);
  if (!Number.isFinite(date.getTime())) return { ok: false };
  return { ok: true, olderThanDays: value, cutoff: date.toISOString() };
}

export function fingerprintCleanupSnapshot(
  posts: CleanupPostSnapshot[],
  objects: CleanupObjectSnapshot[],
): string {
  const canonicalPosts = posts
    .map(({ id, author_id, created_at, updated_at, image_path }) => [
      id,
      author_id,
      created_at,
      updated_at,
      image_path,
    ])
    .sort((left, right) => compareText(String(left[0]), String(right[0])));
  const canonicalObjects = objects
    .map(({ path, present, objectId, version, createdAt, updatedAt }) => [
      path,
      objectId,
      version,
      createdAt,
      updatedAt,
      present,
    ])
    .sort((left, right) => compareText(String(left[0]), String(right[0])));
  return createHash("sha256")
    .update(JSON.stringify([canonicalPosts, canonicalObjects]))
    .digest("hex");
}

export function createCleanupConfirmationToken(
  payload: CleanupConfirmationPayload,
  secret: string,
): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export function verifyCleanupConfirmationToken(
  token: unknown,
  secret: string,
  adminId: string,
  olderThanDays: number,
  now = Date.now(),
): CleanupConfirmationPayload | null {
  if (
    typeof token !== "string"
    || token.length > 4096
    || !Number.isSafeInteger(now)
  ) {
    return null;
  }
  const parts = token.split(".");
  if (
    parts.length !== 2
    || !/^[A-Za-z0-9_-]+$/.test(parts[0])
    || !/^[A-Za-z0-9_-]+$/.test(parts[1])
  ) {
    return null;
  }

  const expected = createHmac("sha256", secret).update(parts[0]).digest();
  const provided = Buffer.from(parts[1], "base64url");
  if (provided.byteLength !== expected.byteLength || !timingSafeEqual(provided, expected)) {
    return null;
  }

  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  const record = value;
  if (
    record.version !== 1
    || record.adminId !== adminId
    || record.olderThanDays !== olderThanDays
    || typeof record.cutoff !== "string"
    || !Number.isFinite(Date.parse(record.cutoff))
    || typeof record.issuedAt !== "number"
    || !Number.isSafeInteger(record.issuedAt)
    || typeof record.expiresAt !== "number"
    || !Number.isSafeInteger(record.expiresAt)
    || record.expiresAt - record.issuedAt !== CLEANUP_CONFIRMATION_TTL_MS
    || record.issuedAt > now
    || record.expiresAt <= now
    || typeof record.postCount !== "number"
    || !Number.isSafeInteger(record.postCount)
    || record.postCount < 0
    || typeof record.imageCount !== "number"
    || !Number.isSafeInteger(record.imageCount)
    || record.imageCount < 0
    || typeof record.fingerprint !== "string"
    || !/^[0-9a-f]{64}$/.test(record.fingerprint)
  ) {
    return null;
  }

  return {
    version: 1,
    adminId,
    olderThanDays,
    cutoff: record.cutoff,
    issuedAt: record.issuedAt,
    expiresAt: record.expiresAt,
    postCount: record.postCount,
    imageCount: record.imageCount,
    fingerprint: record.fingerprint,
  };
}
