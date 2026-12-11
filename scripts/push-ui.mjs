import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { createTestUser, cleanupTestUsers } from "./supabase-test-helpers.mjs";

const base = new URL(process.env.LOCAL_TEST_URL || "http://127.0.0.1:3000");
assert.ok(
  ["127.0.0.1", "localhost"].includes(base.hostname),
  "UI tests must run only against a local server",
);

const createdIds = [];
let browser;
let primaryError;

async function noOverflow(page) {
  const { scrollWidth, width } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    width: window.innerWidth,
  }));
  assert.ok(scrollWidth <= width, `Horizontal overflow: ${scrollWidth} > ${width}`);
}

async function login(page, identity) {
  await page.goto(new URL("/login", base).href);
  await page.getByLabel("Email", { exact: true }).fill(identity.email);
  await page.getByLabel("Password", { exact: true }).fill(identity.password);
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await page.waitForURL(new URL("/", base).href);
}

async function verifyPublicPwaHttp() {
  const swResponse = await fetch(new URL("/sw.js", base), { redirect: "manual" });
  assert.equal(swResponse.status, 200, "/sw.js must be served anonymously without redirect");
  assert.equal(
    swResponse.headers.get("content-type"),
    "application/javascript; charset=utf-8",
  );
  assert.equal(
    swResponse.headers.get("cache-control"),
    "no-cache, no-store, must-revalidate",
  );
  assert.equal(swResponse.headers.get("x-content-type-options"), "nosniff");

  for (const assetPath of [
    "/manifest.webmanifest",
    "/icons/icon-192.png",
    "/apple-touch-icon.png",
  ]) {
    const res = await fetch(new URL(assetPath, base), { redirect: "manual" });
    assert.equal(res.status, 200, `${assetPath} must be served anonymously without redirect`);
  }

  const homeAnon = await fetch(new URL("/", base), { redirect: "manual" });
  assert.ok(
    homeAnon.status >= 300 && homeAnon.status < 400,
    "Anonymous / must redirect to /login",
  );
  assert.equal(
    new URL(homeAnon.headers.get("location") ?? "", base).pathname,
    "/login",
  );

  const loginRes = await fetch(new URL("/login", base));
  assert.equal(loginRes.status, 200);
  const html = await loginRes.text();
  assert.match(html, /(apple-)?mobile-web-app-capable/i);
  assert.match(html, /apple-mobile-web-app-status-bar-style/i);
  assert.match(html, /apple-touch-icon/i);
  assert.match(html, /theme-color/i);
  assert.match(html, /manifest\.webmanifest/i);
}

try {
  await verifyPublicPwaHttp();

  const member = await createTestUser("user", createdIds, "Push UI Member");
  browser = await chromium.launch();

  // 1. iOS Safari user-agent: two steps shown, no "Installa app" button, no overflow at 320px
  const iosContext = await browser.newContext({
    viewport: { width: 320, height: 740 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
  });
  const iosPage = await iosContext.newPage();
  await login(iosPage, member);
  const iosBanner = iosPage.getByRole("complementary", { name: "Installa l'app" });
  await expect(iosBanner).toBeVisible();
  await expect(iosBanner).toContainText("Condividi");
  await expect(iosBanner).toContainText("Aggiungi alla schermata Home");
  await expect(iosBanner.getByRole("button", { name: "Installa app" })).toHaveCount(0);
  await noOverflow(iosPage);
  await iosContext.close();

  // 2. Android/Chrome context: synthetic beforeinstallprompt shows "Installa app", dismiss persists
  const androidContext = await browser.newContext({
    viewport: { width: 320, height: 740 },
  });
  const androidPage = await androidContext.newPage();
  await login(androidPage, member);
  const banner = androidPage.getByRole("complementary", { name: "Installa l'app" });
  await expect(banner).toBeVisible();

  await androidPage.evaluate(() => {
    const ev = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(ev, {
      prompt: async () => {},
      userChoice: Promise.resolve({ outcome: "dismissed" }),
    });
    window.dispatchEvent(ev);
  });
  await expect(banner.getByRole("button", { name: "Installa app" })).toBeVisible();
  await noOverflow(androidPage);

  // Dismiss and reload: banner must remain hidden
  await banner.getByRole("button", { name: "Chiudi banner di installazione" }).click();
  await expect(banner).toHaveCount(0);
  await androidPage.reload();
  await expect(androidPage.getByRole("complementary", { name: "Installa l'app" })).toHaveCount(0);
  await androidContext.close();

  // 3. Standalone mode: banner must not render
  const standaloneContext = await browser.newContext({
    viewport: { width: 320, height: 740 },
  });
  await standaloneContext.addInitScript(() => {
    const origMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      if (query === "(display-mode: standalone)") {
        return {
          matches: true,
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        };
      }
      return origMatchMedia(query);
    };
  });
  const standalonePage = await standaloneContext.newPage();
  await login(standalonePage, member);
  await expect(standalonePage.getByRole("complementary", { name: "Installa l'app" })).toHaveCount(0);
  await standaloneContext.close();

  // 4. Settings page: "Browser non supportato" with disabled primary button and no overflow at 320px
  const unsupportedContext = await browser.newContext({
    viewport: { width: 320, height: 740 },
  });
  await unsupportedContext.addInitScript(() => {
    try {
      delete window.PushManager;
    } catch {
      Object.defineProperty(window, "PushManager", { value: undefined, configurable: true });
    }
  });
  const settingsPage = await unsupportedContext.newPage();
  await login(settingsPage, member);
  await settingsPage.goto(new URL("/settings/profile", base).href);
  const notifSection = settingsPage.getByRole("region", { name: "Notifiche" });
  await expect(notifSection).toBeVisible();
  await expect(notifSection).toContainText("Browser non supportato");
  await expect(
    notifSection.getByRole("button", { name: "Attiva le notifiche su questo dispositivo" }),
  ).toBeDisabled();
  await expect(
    notifSection.getByRole("button", { name: "Invia notifica di prova" }),
  ).toBeDisabled();
  await expect(notifSection.getByLabel("Avvisami per nuovi appunti")).toBeVisible();
  await noOverflow(settingsPage);
  await unsupportedContext.close();
} catch (error) {
  primaryError = error;
} finally {
  if (browser) {
    await browser.close().catch(() => {});
  }
  const cleanupErrors = await cleanupTestUsers(createdIds);
  if (primaryError || cleanupErrors.length) {
    for (const error of [primaryError, ...cleanupErrors].filter(Boolean)) {
      console.error(error);
    }
    process.exitCode = 1;
  } else {
    console.log("push-ui: HTTP and Playwright checks passed at 320px; temporary account removed");
  }
}
