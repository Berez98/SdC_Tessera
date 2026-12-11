import type { PushField } from "./action-types.ts";

export const MAX_ENDPOINT_LENGTH = 2048;
export const MAX_P256DH_LENGTH = 255;
export const MAX_AUTH_LENGTH = 64;
export const MAX_USER_AGENT_LENGTH = 300;

const BASE64_URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export interface ValidatedPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}

export interface ValidatedNotificationPreferences {
  notifyNewPosts: boolean;
  notifyNewPolls: boolean;
  notifyNewNotes: boolean;
}

export type PushValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string; fieldErrors: Partial<Record<PushField, string>> };

function codePointLength(value: string): number {
  return Array.from(value).length;
}

export function validatePushEndpoint(input: unknown): PushValidationResult<string> {
  if (typeof input !== "string") {
    return {
      ok: false,
      message: "Controlla i dati della subscription push.",
      fieldErrors: { endpoint: "L'endpoint push è obbligatorio." },
    };
  }

  const endpoint = input.trim();
  if (!endpoint || codePointLength(endpoint) > MAX_ENDPOINT_LENGTH) {
    return {
      ok: false,
      message: "Controlla i dati della subscription push.",
      fieldErrors: {
        endpoint: `L'endpoint push deve essere lungo al massimo ${MAX_ENDPOINT_LENGTH} caratteri.`,
      },
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return {
      ok: false,
      message: "Controlla i dati della subscription push.",
      fieldErrors: { endpoint: "L'endpoint push deve essere un URL valido." },
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      message: "Controlla i dati della subscription push.",
      fieldErrors: { endpoint: "L'endpoint push deve usare il protocollo HTTPS." },
    };
  }

  return { ok: true, value: endpoint };
}

function validateBase64UrlKey(
  input: unknown,
  field: "p256dh" | "auth",
  maxLength: number,
): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  const len = codePointLength(trimmed);
  if (len < 1 || len > maxLength) return null;
  if (!BASE64_URL_PATTERN.test(trimmed)) return null;
  return trimmed;
}

function normalizeUserAgent(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const points = Array.from(trimmed);
  return points.length > MAX_USER_AGENT_LENGTH
    ? points.slice(0, MAX_USER_AGENT_LENGTH).join("")
    : trimmed;
}

export function validateSavePushSubscription(
  input: unknown,
): PushValidationResult<ValidatedPushSubscription> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return {
      ok: false,
      message: "Dati della subscription non validi.",
      fieldErrors: { endpoint: "Dati della subscription mancanti." },
    };
  }

  const record = input as Record<string, unknown>;
  const fieldErrors: Partial<Record<PushField, string>> = {};

  const endpointResult = validatePushEndpoint(record.endpoint);
  if (!endpointResult.ok) {
    Object.assign(fieldErrors, endpointResult.fieldErrors);
  }

  const p256dh = validateBase64UrlKey(record.p256dh, "p256dh", MAX_P256DH_LENGTH);
  if (!p256dh) {
    fieldErrors.p256dh = `La chiave p256dh deve essere Base64 URL-safe (1-${MAX_P256DH_LENGTH} caratteri).`;
  }

  const auth = validateBase64UrlKey(record.auth, "auth", MAX_AUTH_LENGTH);
  if (!auth) {
    fieldErrors.auth = `La chiave auth deve essere Base64 URL-safe (1-${MAX_AUTH_LENGTH} caratteri).`;
  }

  if (Object.keys(fieldErrors).length > 0 || !endpointResult.ok || !p256dh || !auth) {
    return {
      ok: false,
      message: "Controlla i dati della subscription push.",
      fieldErrors,
    };
  }

  return {
    ok: true,
    value: {
      endpoint: endpointResult.value,
      p256dh,
      auth,
      userAgent: normalizeUserAgent(record.userAgent),
    },
  };
}

export function validateNotificationPreferences(
  input: unknown,
): PushValidationResult<ValidatedNotificationPreferences> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return {
      ok: false,
      message: "Preferenze di notifica non valide.",
      fieldErrors: {
        notifyNewPosts: "Valore booleano obbligatorio.",
        notifyNewPolls: "Valore booleano obbligatorio.",
        notifyNewNotes: "Valore booleano obbligatorio.",
      },
    };
  }

  const record = input as Record<string, unknown>;
  const fieldErrors: Partial<Record<PushField, string>> = {};

  if (typeof record.notifyNewPosts !== "boolean") {
    fieldErrors.notifyNewPosts = "La preferenza per i nuovi post deve essere booleana.";
  }
  if (typeof record.notifyNewPolls !== "boolean") {
    fieldErrors.notifyNewPolls = "La preferenza per i nuovi sondaggi deve essere booleana.";
  }
  if (typeof record.notifyNewNotes !== "boolean") {
    fieldErrors.notifyNewNotes = "La preferenza per i nuovi appunti deve essere booleana.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      message: "Controlla le preferenze di notifica.",
      fieldErrors,
    };
  }

  return {
    ok: true,
    value: {
      notifyNewPosts: record.notifyNewPosts as boolean,
      notifyNewPolls: record.notifyNewPolls as boolean,
      notifyNewNotes: record.notifyNewNotes as boolean,
    },
  };
}
