import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  disableNotifications,
  enableNotifications,
  getDevicePushState,
  urlBase64ToUint8Array,
} from "./client.ts";

const originalWindow = globalThis.window;
const originalNavigator = globalThis.navigator;
const originalNotification = globalThis.Notification;
const originalVapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function installBrowserGlobals(options: {
  supported?: boolean;
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
  permission?: NotificationPermission;
  requestPermissionResult?: NotificationPermission;
  subscription?: {
    endpoint: string;
    p256dh: string;
    auth: string;
    unsubscribed?: boolean;
  } | null;
}) {
  const {
    supported = true,
    userAgent = "Mozilla/5.0 (Linux; Android 14)",
    platform = "Linux armv8l",
    maxTouchPoints = 0,
    standalone = false,
    permission = "default",
    requestPermissionResult = "granted",
    subscription = null,
  } = options;

  let currentSub = subscription
    ? {
      endpoint: subscription.endpoint,
      toJSON: () => ({ keys: { p256dh: subscription.p256dh, auth: subscription.auth } }),
      unsubscribe: async () => {
        if (subscription) subscription.unsubscribed = true;
        currentSub = null;
        return true;
      },
    }
    : null;

  const registration = {
    pushManager: {
      getSubscription: async () => currentSub,
      subscribe: async () => {
        currentSub = {
          endpoint: "https://push.example/new-sub",
          toJSON: () => ({ keys: { p256dh: "p256dh_new", auth: "auth_new" } }),
          unsubscribe: async () => {
            currentSub = null;
            return true;
          },
        };
        return currentSub;
      },
    },
  };

  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      ...(supported ? { PushManager: function PushManager() {}, Notification: {} } : {}),
      matchMedia: (query: string) => ({
        matches: query === "(display-mode: standalone)" ? standalone : false,
      }),
    },
  });

  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      userAgent,
      platform,
      maxTouchPoints,
      standalone,
      ...(supported
        ? {
          serviceWorker: {
            register: async () => registration,
            ready: Promise.resolve(registration),
            getRegistration: async () => registration,
          },
        }
        : {}),
    },
  });

  Object.defineProperty(globalThis, "Notification", {
    configurable: true,
    value: supported
      ? {
        permission,
        requestPermission: async () => requestPermissionResult,
      }
      : undefined,
  });
}

afterEach(() => {
  Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: originalNavigator });
  Object.defineProperty(globalThis, "Notification", { configurable: true, value: originalNotification });
  if (originalVapid === undefined) {
    delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  } else {
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = originalVapid;
  }
});

test("urlBase64ToUint8Array decodes URL-safe base64 with and without padding", () => {
  const unpadded = urlBase64ToUint8Array("AQID-_8");
  assert.deepEqual(Array.from(unpadded), [1, 2, 3, 251, 255]);

  const padded = urlBase64ToUint8Array("AQID-_8=");
  assert.deepEqual(Array.from(padded), [1, 2, 3, 251, 255]);
});

test("getDevicePushState resolves statuses in exact priority order", async () => {
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "BOkOAZZLM68eBa64sMVsAUV";

  installBrowserGlobals({ supported: false });
  assert.equal(await getDevicePushState(), "unsupported");

  // iOS non-standalone overrides denied permission
  installBrowserGlobals({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
    standalone: false,
    permission: "denied",
  });
  assert.equal(await getDevicePushState(), "ios_needs_install");

  // iOS standalone proceeds to permission/vapid/subscription checks
  installBrowserGlobals({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
    standalone: true,
    permission: "denied",
  });
  assert.equal(await getDevicePushState(), "denied");

  delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  installBrowserGlobals({ permission: "default" });
  assert.equal(await getDevicePushState(), "unconfigured");

  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "BOkOAZZLM68eBa64sMVsAUV";
  installBrowserGlobals({ permission: "default", subscription: null });
  assert.equal(await getDevicePushState(), "inactive");

  installBrowserGlobals({
    permission: "granted",
    subscription: { endpoint: "https://push.example/1", p256dh: "k", auth: "a" },
  });
  assert.equal(await getDevicePushState(), "active");
});

test("enableNotifications and disableNotifications handle grant, deny, and unsubscribe", async () => {
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "BOkOAZZLM68eBa64sMVsAUV";

  installBrowserGlobals({ requestPermissionResult: "denied" });
  const denied = await enableNotifications();
  assert.deepEqual(denied, { ok: false, reason: "denied" });

  installBrowserGlobals({ requestPermissionResult: "granted", userAgent: "ChromeTest/1.0" });
  const enabled = await enableNotifications();
  assert.equal(enabled.ok, true);
  if (enabled.ok) {
    assert.deepEqual(enabled.subscription, {
      endpoint: "https://push.example/new-sub",
      p256dh: "p256dh_new",
      auth: "auth_new",
      userAgent: "ChromeTest/1.0",
    });
  }

  const subState = {
    endpoint: "https://push.example/active",
    p256dh: "k",
    auth: "a",
    unsubscribed: false,
  };
  installBrowserGlobals({ subscription: subState });
  const disabled = await disableNotifications();
  assert.deepEqual(disabled, { ok: true, endpoint: "https://push.example/active" });
  assert.equal(subState.unsubscribed, true);
});
