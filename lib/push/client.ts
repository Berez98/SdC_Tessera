import type { DevicePushStatus } from "./types.ts";

export interface BrowserPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}

export type EnableNotificationsResult =
  | {
    ok: true;
    subscription: BrowserPushSubscription;
    rawSubscription: PushSubscription;
  }
  | {
    ok: false;
    reason: "unsupported" | "ios_needs_install" | "unconfigured" | "denied" | "dismissed" | "error";
  };

export function isPushSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent ?? "";
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === "MacIntel" && (navigator.maxTouchPoints ?? 0) > 1;
}

export function isStandaloneMode(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const mediaMatch = typeof window.matchMedia === "function"
    ? window.matchMedia("(display-mode: standalone)").matches
    : false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return mediaMatch || iosStandalone;
}

export function getPublicVapidKey(): string | null {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  return key ? key : null;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const normalized = base64String.trim().replace(/-/g, "+").replace(/_/g, "/");
  const paddingLength = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(paddingLength);
  const raw = atob(padded);
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string | null {
  if (!buffer) return null;
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  return registration;
}

export async function getDevicePushState(): Promise<DevicePushStatus> {
  if (!isPushSupported()) {
    return "unsupported";
  }
  if (isIosDevice() && !isStandaloneMode()) {
    return "ios_needs_install";
  }
  if (Notification.permission === "denied") {
    return "denied";
  }
  if (!getPublicVapidKey()) {
    return "unconfigured";
  }

  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = await registration?.pushManager.getSubscription();
    return subscription ? "active" : "inactive";
  } catch {
    return "inactive";
  }
}

export async function enableNotifications(): Promise<EnableNotificationsResult> {
  if (!isPushSupported()) {
    return { ok: false, reason: "unsupported" };
  }
  if (isIosDevice() && !isStandaloneMode()) {
    return { ok: false, reason: "ios_needs_install" };
  }
  const publicKey = getPublicVapidKey();
  if (!publicKey) {
    return { ok: false, reason: "unconfigured" };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return { ok: false, reason: permission === "denied" ? "denied" : "dismissed" };
    }

    const registration = await registerServiceWorker();
    const existing = await registration.pushManager.getSubscription();
    const subscription = existing ?? await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });

    const json = typeof subscription.toJSON === "function" ? subscription.toJSON() : undefined;
    const p256dh = json?.keys?.p256dh ??
      (typeof subscription.getKey === "function"
        ? arrayBufferToBase64Url(subscription.getKey("p256dh"))
        : null);
    const auth = json?.keys?.auth ??
      (typeof subscription.getKey === "function"
        ? arrayBufferToBase64Url(subscription.getKey("auth"))
        : null);

    if (!subscription.endpoint || !p256dh || !auth) {
      return { ok: false, reason: "error" };
    }

    return {
      ok: true,
      subscription: {
        endpoint: subscription.endpoint,
        p256dh,
        auth,
        userAgent: navigator.userAgent?.trim() || null,
      },
      rawSubscription: subscription,
    };
  } catch {
    return { ok: false, reason: "error" };
  }
}

export async function disableNotifications(): Promise<{ ok: true; endpoint: string | null } | { ok: false }> {
  if (!isPushSupported()) {
    return { ok: true, endpoint: null };
  }

  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) {
      return { ok: true, endpoint: null };
    }
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    return { ok: true, endpoint };
  } catch {
    return { ok: false };
  }
}
