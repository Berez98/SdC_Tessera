import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import nextConfig from "../../next.config.ts";

interface FakeClient {
  url: string;
  navigate: (url: string) => Promise<void>;
  focus: () => Promise<void>;
}

interface RecordedNotification {
  title: string;
  options: {
    body: string;
    icon: string;
    badge: string;
    tag?: string;
    data: { url: string };
  };
}

async function createSwHarness(initialClients: FakeClient[] = []) {
  const source = await readFile(path.resolve(process.cwd(), "public/sw.js"), "utf8");
  const listeners = new Map<string, Array<(event: Record<string, unknown>) => void>>();
  const calls = {
    skipWaiting: 0,
    claim: 0,
    notifications: [] as RecordedNotification[],
    openedWindows: [] as string[],
  };

  const selfObj = {
    location: { origin: "https://app.test" },
    addEventListener(type: string, handler: (event: Record<string, unknown>) => void) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type)!.push(handler);
    },
    skipWaiting: async () => {
      calls.skipWaiting += 1;
    },
    clients: {
      claim: async () => {
        calls.claim += 1;
      },
      matchAll: async () => initialClients,
      openWindow: async (url: string) => {
        calls.openedWindows.push(url);
      },
    },
    registration: {
      showNotification: async (title: string, options: RecordedNotification["options"]) => {
        calls.notifications.push(JSON.parse(JSON.stringify({ title, options })) as RecordedNotification);
      },
    },
  };

  const context = vm.createContext({
    self: selfObj,
    URL,
  });
  vm.runInContext(source, context, { filename: "public/sw.js" });

  async function dispatch(type: string, event: Record<string, unknown> = {}) {
    const waiters: Array<Promise<unknown>> = [];
    const wrapped = {
      ...event,
      waitUntil: (promise: Promise<unknown>) => waiters.push(Promise.resolve(promise)),
    };
    for (const handler of listeners.get(type) ?? []) {
      handler(wrapped);
    }
    await Promise.all(waiters);
  }

  return { listeners, calls, dispatch };
}

test("sw.js handles install and activate without a fetch listener", async () => {
  const { listeners, calls, dispatch } = await createSwHarness();
  assert.equal(listeners.has("fetch"), false);

  await dispatch("install");
  await dispatch("activate");
  assert.equal(calls.skipWaiting, 1);
  assert.equal(calls.claim, 1);
});

test("sw.js displays push notification and sanitizes invalid or external payloads", async () => {
  const { calls, dispatch } = await createSwHarness();

  await dispatch("push", {
    data: {
      text: () => JSON.stringify({
        title: "Nuovo post",
        body: "Contenuto di test",
        url: "/?filter=post",
        tag: "new-post",
      }),
    },
  });
  assert.deepEqual(calls.notifications[0], {
    title: "Nuovo post",
    options: {
      body: "Contenuto di test",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: "new-post",
      data: { url: "/?filter=post" },
    },
  });

  await dispatch("push", { data: { text: () => "not-json" } });
  assert.equal(calls.notifications[1].title, "Riprendiamoci");
  assert.equal(calls.notifications[1].options.body, "Hai una nuova notifica.");
  assert.deepEqual(calls.notifications[1].options.data, { url: "/" });

  await dispatch("push", {
    data: {
      text: () => JSON.stringify({
        title: "Esterno",
        body: "Link non valido",
        url: "https://evil.example/phish",
      }),
    },
  });
  assert.deepEqual(calls.notifications[2].options.data, { url: "/" });
});

test("sw.js notificationclick navigates existing same-origin window or opens new one", async () => {
  const navigated: string[] = [];
  const focused: boolean[] = [];
  let closed = 0;

  const existingHarness = await createSwHarness([
    {
      url: "https://app.test/settings/profile",
      navigate: async (url: string) => { navigated.push(url); },
      focus: async () => { focused.push(true); },
    },
  ]);

  await existingHarness.dispatch("notificationclick", {
    notification: {
      data: { url: "/?filter=poll" },
      close: () => { closed += 1; },
    },
  });
  assert.equal(closed, 1);
  assert.deepEqual(navigated, ["/?filter=poll"]);
  assert.equal(focused.length, 1);
  assert.deepEqual(existingHarness.calls.openedWindows, []);

  const emptyHarness = await createSwHarness([]);
  await emptyHarness.dispatch("notificationclick", {
    notification: {
      data: { url: "https://evil.example/bad" },
      close: () => {},
    },
  });
  assert.deepEqual(emptyHarness.calls.openedWindows, ["/"]);
});

test("next.config.ts sets required headers on /sw.js", async () => {
  assert.equal(typeof nextConfig.headers, "function");
  const rules = await nextConfig.headers!();
  const swRule = rules.find((rule) => rule.source === "/sw.js");
  assert.ok(swRule, "/sw.js header rule must exist");
  assert.deepEqual(swRule.headers, [
    { key: "Content-Type", value: "application/javascript; charset=utf-8" },
    { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
    { key: "X-Content-Type-Options", value: "nosniff" },
  ]);
});
