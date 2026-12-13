import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import {
  publicKey, secretKey, createTestUser, discoverTestIds, cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const base = new URL(process.env.LOCAL_TEST_URL || "http://127.0.0.1:3000");
assert.ok(["127.0.0.1", "localhost"].includes(base.hostname),
  "UI tests must run only against a local server");

const NAVIGATION_DELAY_MS = 1500;
const TABS = [
  { path: "/polls", link: "Sondaggi", heading: "Sondaggi", skeleton: "feed" },
  { path: "/notes", link: "Appunti", heading: "Appunti", skeleton: "feed" },
  { path: "/calendar", link: "Calendario", heading: "Calendario", skeleton: "calendar" },
  { path: "/", link: "Post", heading: "Post", skeleton: "feed" },
];
const SCENARIOS = [
  {
    name: "desktop-1280-light",
    viewport: { width: 1280, height: 800 },
    colorScheme: "light",
    dark: false,
    nav: "Navigazione principale",
  },
  {
    name: "mobile-320-dark",
    viewport: { width: 320, height: 760 },
    colorScheme: "dark",
    dark: true,
    nav: "Navigazione mobile",
  },
];
const createdIds = [];
const attemptedEmails = new Set();
const sensitive = new Set([publicKey, secretKey, process.env.SUPABASE_ACCESS_TOKEN]);
const cleanupErrors = [];
const measurements = [];
let browser;
let primaryError;
let stage = "setup";

async function login(page, identity) {
  await page.goto(new URL("/login", base).href);
  await page.getByLabel("Email", { exact: true }).fill(identity.email);
  await page.getByLabel("Password", { exact: true }).fill(identity.password);
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await page.waitForURL(new URL("/", base).href);
}

async function noOverflow(page) {
  const { scrollWidth, width } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    width: window.innerWidth,
  }));
  assert.ok(scrollWidth <= width, `Horizontal overflow at ${width} CSS pixels`);
}

async function delayNavigations(page) {
  await page.route("**/*", async (route) => {
    const request = route.request();
    const headers = request.headers();
    const pathname = new URL(request.url()).pathname;
    const isNavigation = headers.rsc === "1"
      && headers["next-router-prefetch"] === undefined
      && TABS.some((tab) => tab.path === pathname);
    if (isNavigation) {
      await new Promise((resolve) => setTimeout(resolve, NAVIGATION_DELAY_MS));
    }
    await route.continue();
  });
}

async function headerIsSameNode(page, handle) {
  return page.evaluate((node) => node !== null && node === document.querySelector("header"), handle);
}

async function switchTab(page, nav, scenario, tab, header) {
  const skeleton = page.locator(`[data-skeleton="${tab.skeleton}"]`);
  await expect(skeleton).toHaveCount(0);
  const link = nav.getByRole("link", { name: tab.link, exact: true });
  const clickedAt = Date.now();
  await link.click();
  await page.waitForURL(new URL(tab.path, base).href);
  await expect(skeleton).toBeVisible();
  const skeletonAt = Date.now();
  assert.ok(skeletonAt - clickedAt < NAVIGATION_DELAY_MS,
    `Skeleton for ${tab.path} must appear before the server response (${skeletonAt - clickedAt} ms)`);
  assert.ok(await headerIsSameNode(page, header), `Header was recreated while loading ${tab.path}`);
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: tab.link, exact: true })).toHaveAttribute("aria-current", "page");
  await noOverflow(page);

  await expect(page.getByRole("heading", { name: tab.heading, exact: true })).toBeVisible();
  const contentAt = Date.now();
  await expect(skeleton).toHaveCount(0);
  assert.ok(await headerIsSameNode(page, header), `Header was recreated after loading ${tab.path}`);
  await noOverflow(page);
  measurements.push({
    scenario: scenario.name,
    path: tab.path,
    "clic → scheletro (ms)": skeletonAt - clickedAt,
    "clic → contenuto (ms)": contentAt - clickedAt,
  });
  return { clickedAt, contentAt };
}

async function runScenario(member, scenario) {
  const context = await browser.newContext({
    viewport: scenario.viewport,
    colorScheme: scenario.colorScheme,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  await delayNavigations(page);

  stage = `${scenario.name}: login`;
  await login(page, member);
  await expect(page.getByRole("heading", { name: "Post", exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  assert.equal(
    await page.evaluate(() => document.documentElement.classList.contains("dark")),
    scenario.dark,
    `Theme must follow prefers-color-scheme in ${scenario.name}`,
  );
  const nav = page.getByRole("navigation", { name: scenario.nav });
  await expect(nav).toBeVisible();
  const header = await page.getByRole("banner").elementHandle();
  assert.ok(header, "Header must exist before navigating");
  await noOverflow(page);

  for (const tab of TABS) {
    stage = `${scenario.name}: first visit to ${tab.path}`;
    await switchTab(page, nav, scenario, tab, header);
    await page.waitForLoadState("networkidle");
  }

  for (const tab of TABS) {
    stage = `${scenario.name}: revisit to ${tab.path}`;
    const { clickedAt, contentAt } = await switchTab(page, nav, scenario, tab, header);
    assert.ok(contentAt - clickedAt >= NAVIGATION_DELAY_MS,
      `Revisiting ${tab.path} must request fresh data instead of reusing cached content`);
    await page.waitForLoadState("networkidle");
  }

  stage = `${scenario.name}: shell usable while a page is loading`;
  await nav.getByRole("link", { name: "Sondaggi", exact: true }).click();
  await expect(page.locator('[data-skeleton="feed"]')).toBeVisible();
  const interruptedAt = Date.now();
  await nav.getByRole("link", { name: "Calendario", exact: true }).click();
  await page.waitForURL(new URL("/calendar", base).href);
  await expect(page.locator('[data-skeleton="calendar"]')).toBeVisible();
  assert.ok(await headerIsSameNode(page, header), "Header was recreated during the interrupted navigation");
  await expect(page.getByRole("heading", { name: "Calendario", exact: true })).toBeVisible();
  await page.waitForTimeout(Math.max(0, interruptedAt + NAVIGATION_DELAY_MS * 2 - Date.now()));
  await expect(page.getByRole("heading", { name: "Calendario", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sondaggi", exact: true })).toHaveCount(0);
  assert.ok(await headerIsSameNode(page, header), "Header was recreated after the interrupted navigation");
  await noOverflow(page);
  assert.deepEqual(pageErrors, [], `Navigation in ${scenario.name} must not raise browser errors`);
  await context.close();
}

try {
  browser = await chromium.launch();
  const member = await createTestUser("user", createdIds, "Navigation UI Member");
  attemptedEmails.add(member.email);
  sensitive.add(member.password);

  for (const scenario of SCENARIOS) {
    await runScenario(member, scenario);
  }

  console.table(measurements);
  console.log("Navigation UI: scheletro immediato, header persistente, dati freschi a ogni clic, shell utilizzabile durante il caricamento e nessun overflow a 320 CSS pixel verificati.");
} catch (error) {
  primaryError = error;
} finally {
  if (browser) {
    try {
      await browser.close();
    } catch (error) {
      cleanupErrors.push(error);
    }
  }
  try {
    createdIds.push(...await discoverTestIds(attemptedEmails));
  } catch (error) {
    cleanupErrors.push(error);
  }
  cleanupErrors.push(...await cleanupTestUsers(createdIds));
  if (primaryError || cleanupErrors.length) {
    for (const error of [primaryError, ...cleanupErrors].filter(Boolean)) {
      let message = `${stage}: ${error instanceof Error ? error.stack : String(error)}`;
      for (const value of sensitive) {
        if (value) message = message.replaceAll(value, "[REDACTED]");
      }
      console.error(message);
    }
    process.exitCode = 1;
  }
}
