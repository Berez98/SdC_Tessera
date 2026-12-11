import "server-only";

import { after } from "next/server.js";
import { sendNotification, setVapidDetails } from "web-push";
import { createAdminClient } from "../supabase/admin.ts";
import type { PushEventType, PushPayload, PushSendResult } from "./types.ts";

const TTL_SECONDS = 43_200; // 12 ore
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_PREVIEW_LENGTH = 100;
const BASE64_URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

interface SubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
}

let configuredSignature: string | null = null;
let warnedMissingConfig = false;

export function readVapidConfig(env: NodeJS.ProcessEnv = process.env): VapidConfig | null {
  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject = env.VAPID_SUBJECT?.trim() ?? "";

  if (
    !publicKey ||
    !privateKey ||
    !subject ||
    !BASE64_URL_PATTERN.test(publicKey) ||
    !BASE64_URL_PATTERN.test(privateKey)
  ) {
    return null;
  }

  if (!subject.startsWith("mailto:") && !subject.startsWith("https:")) {
    return null;
  }

  return { publicKey, privateKey, subject };
}

function ensureVapidConfigured(): boolean {
  const config = readVapidConfig();
  if (!config) {
    if (!warnedMissingConfig) {
      warnedMissingConfig = true;
      console.warn("Web Push VAPID configuration is missing or incomplete; notifications disabled.");
    }
    return false;
  }

  const signature = `${config.subject}|${config.publicKey}|${config.privateKey}`;
  if (configuredSignature !== signature) {
    try {
      setVapidDetails(config.subject, config.publicKey, config.privateKey);
      configuredSignature = signature;
    } catch (error) {
      console.error("Failed to configure VAPID details", {
        name: error instanceof Error ? error.name : "unknown",
      });
      return false;
    }
  }

  return true;
}

function extractStatusCode(reason: unknown): number | null {
  if (typeof reason === "object" && reason !== null && "statusCode" in reason) {
    const code = (reason as { statusCode?: unknown }).statusCode;
    return typeof code === "number" ? code : null;
  }
  return null;
}

async function deliverToSubscriptions(
  admin: ReturnType<typeof createAdminClient>,
  subscriptions: SubscriptionRow[],
  payload: PushPayload,
): Promise<PushSendResult> {
  const serializedPayload = JSON.stringify(payload);
  const options = {
    TTL: TTL_SECONDS,
    urgency: "normal" as const,
    timeout: REQUEST_TIMEOUT_MS,
    ...(payload.tag && payload.tag.length <= 32 ? { topic: payload.tag } : {}),
  };

  const results = await Promise.allSettled(
    subscriptions.map((sub) =>
      sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        serializedPayload,
        options,
      ),
    ),
  );

  let sent = 0;
  let failed = 0;
  const expiredEndpoints: string[] = [];
  const failureStatusCodes: Array<number | "unknown"> = [];

  for (let i = 0; i < results.length; i += 1) {
    const outcome = results[i];
    if (outcome.status === "fulfilled") {
      sent += 1;
      continue;
    }

    failed += 1;
    const statusCode = extractStatusCode(outcome.reason);
    failureStatusCodes.push(statusCode ?? "unknown");
    if (statusCode === 404 || statusCode === 410) {
      expiredEndpoints.push(subscriptions[i].endpoint);
    }
  }

  if (failed > 0) {
    console.error("Web Push delivery had failures", {
      failed,
      statusCodes: failureStatusCodes,
    });
  }

  let removed = 0;
  if (expiredEndpoints.length > 0) {
    const { error: deleteError } = await admin
      .from("push_subscriptions")
      .delete()
      .in("endpoint", expiredEndpoints);

    if (deleteError) {
      console.error("Failed to remove expired push subscriptions", {
        count: expiredEndpoints.length,
        code: deleteError.code,
      });
    } else {
      removed = expiredEndpoints.length;
    }
  }

  return { configured: true, sent, failed, removed };
}

export async function sendPushToGroup(params: {
  excludeUserId: string;
  eventType: PushEventType;
  title: string;
  body: string;
  url: string;
  tag?: string;
}): Promise<PushSendResult> {
  try {
    if (!ensureVapidConfigured()) {
      return { configured: false, sent: 0, failed: 0, removed: 0 };
    }

    const admin = createAdminClient();
    const preferenceColumn =
      params.eventType === "post"
        ? "notify_new_posts"
        : params.eventType === "poll"
          ? "notify_new_polls"
          : "notify_new_notes";

    const { data: profiles, error: profilesError } = await admin
      .from("profiles")
      .select("id")
      .eq(preferenceColumn, true)
      .neq("id", params.excludeUserId);

    if (profilesError) {
      console.error("Failed to load push recipient profiles", { code: profilesError.code });
      return { configured: true, sent: 0, failed: 0, removed: 0 };
    }

    const userIds = (profiles ?? []).map((profile) => profile.id);
    if (userIds.length === 0) {
      return { configured: true, sent: 0, failed: 0, removed: 0 };
    }

    const { data: subscriptions, error: subsError } = await admin
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .in("user_id", userIds);

    if (subsError) {
      console.error("Failed to load group push subscriptions", { code: subsError.code });
      return { configured: true, sent: 0, failed: 0, removed: 0 };
    }

    if (!subscriptions || subscriptions.length === 0) {
      return { configured: true, sent: 0, failed: 0, removed: 0 };
    }

    return await deliverToSubscriptions(admin, subscriptions, {
      title: params.title,
      body: params.body,
      url: params.url,
      tag: params.tag,
    });
  } catch (error) {
    console.error("Unexpected error in sendPushToGroup", {
      name: error instanceof Error ? error.name : "unknown",
    });
    return { configured: true, sent: 0, failed: 0, removed: 0 };
  }
}

export async function sendPushToAdmins(
  payload: PushPayload,
): Promise<PushSendResult> {
  try {
    if (!ensureVapidConfigured()) {
      return { configured: false, sent: 0, failed: 0, removed: 0 };
    }

    const admin = createAdminClient();
    const { data: admins, error: adminsError } = await admin
      .from("profiles")
      .select("id")
      .eq("role", "admin");

    if (adminsError) {
      console.error("Failed to load admin push recipients", { code: adminsError.code });
      return { configured: true, sent: 0, failed: 0, removed: 0 };
    }

    const adminIds = (admins ?? []).map((profile) => profile.id);
    if (adminIds.length === 0) {
      return { configured: true, sent: 0, failed: 0, removed: 0 };
    }

    const { data: subscriptions, error: subsError } = await admin
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .in("user_id", adminIds);

    if (subsError) {
      console.error("Failed to load admin push subscriptions", { code: subsError.code });
      return { configured: true, sent: 0, failed: 0, removed: 0 };
    }

    if (!subscriptions || subscriptions.length === 0) {
      return { configured: true, sent: 0, failed: 0, removed: 0 };
    }

    return await deliverToSubscriptions(admin, subscriptions, payload);
  } catch (error) {
    console.error("Unexpected error in sendPushToAdmins", {
      name: error instanceof Error ? error.name : "unknown",
    });
    return { configured: true, sent: 0, failed: 0, removed: 0 };
  }
}

export async function sendPushToUser(
  userId: string,
  payload: PushPayload,
): Promise<PushSendResult> {
  try {
    if (!ensureVapidConfigured()) {
      return { configured: false, sent: 0, failed: 0, removed: 0 };
    }

    const admin = createAdminClient();
    const { data: subscriptions, error } = await admin
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .eq("user_id", userId);

    if (error) {
      console.error("Failed to load user push subscriptions", { code: error.code });
      return { configured: true, sent: 0, failed: 0, removed: 0 };
    }

    if (!subscriptions || subscriptions.length === 0) {
      return { configured: true, sent: 0, failed: 0, removed: 0 };
    }

    return await deliverToSubscriptions(admin, subscriptions, payload);
  } catch (error) {
    console.error("Unexpected error in sendPushToUser", {
      name: error instanceof Error ? error.name : "unknown",
    });
    return { configured: true, sent: 0, failed: 0, removed: 0 };
  }
}

function compactAndTruncate(text: string, maxLength = MAX_PREVIEW_LENGTH): string {
  const compacted = text.replace(/\s+/g, " ").trim();
  const points = Array.from(compacted);
  if (points.length <= maxLength) {
    return compacted;
  }
  return `${points.slice(0, maxLength).join("")}…`;
}

export function notifyGroupOfNewPost(params: {
  excludeUserId: string;
  authorName: string;
  content: string | null;
  hasImage: boolean;
  hasLink: boolean;
}): void {
  const trimmedContent = params.content?.trim() ?? "";
  let body: string;
  if (trimmedContent) {
    body = compactAndTruncate(trimmedContent);
  } else if (params.hasImage && params.hasLink) {
    body = "Ha condiviso una foto e un articolo.";
  } else if (params.hasImage) {
    body = "Ha condiviso una foto.";
  } else {
    body = "Ha condiviso un articolo.";
  }

  after(async () => {
    try {
      await sendPushToGroup({
        excludeUserId: params.excludeUserId,
        eventType: "post",
        title: `${params.authorName} ha pubblicato un nuovo post`,
        body,
        url: "/",
        tag: "new-post",
      });
    } catch (error) {
      console.error("Post notification hook failed", {
        name: error instanceof Error ? error.name : "unknown",
      });
    }
  });
}

export function notifyGroupOfNewPoll(params: {
  excludeUserId: string;
  authorName: string;
  question: string;
}): void {
  const body = compactAndTruncate(params.question);

  after(async () => {
    try {
      await sendPushToGroup({
        excludeUserId: params.excludeUserId,
        eventType: "poll",
        title: `Nuovo sondaggio da ${params.authorName}`,
        body,
        url: "/polls",
        tag: "new-poll",
      });
    } catch (error) {
      console.error("Poll notification hook failed", {
        name: error instanceof Error ? error.name : "unknown",
      });
    }
  });
}

export function notifyGroupOfNewNote(params: {
  excludeUserId: string;
  authorName: string;
  title: string;
  noteId: string;
}): void {
  const body = compactAndTruncate(params.title);

  after(async () => {
    try {
      await sendPushToGroup({
        excludeUserId: params.excludeUserId,
        eventType: "note",
        title: `${params.authorName} ha condiviso nuovi appunti`,
        body,
        url: `/notes/${params.noteId}`,
        tag: "new-note",
      });
    } catch (error) {
      console.error("Note notification hook failed", {
        name: error instanceof Error ? error.name : "unknown",
      });
    }
  });
}

export function notifyAdminsOfEventPollTie(params: {
  pollId: string;
  question: string;
  immediate?: boolean;
}): Promise<PushSendResult> | void {
  const payload: PushPayload = {
    title: "Pareggio nel sondaggio evento",
    body: compactAndTruncate(`Scegli la data per: ${params.question}`),
    url: "/polls",
    tag: `tie-${params.pollId.replace(/-/g, "").slice(0, 24)}`,
  };

  if (params.immediate) {
    return sendPushToAdmins(payload);
  }

  after(async () => {
    try {
      await sendPushToAdmins(payload);
    } catch (error) {
      console.error("Event poll tie notification hook failed", {
        name: error instanceof Error ? error.name : "unknown",
      });
    }
  });
}
