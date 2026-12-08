import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import {
  url, publicKey, secretKey, request, expectSuccess,
  createTestUser, discoverTestIds, cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const base = new URL(process.env.LOCAL_TEST_URL || "http://127.0.0.1:3000");
assert.ok(["127.0.0.1", "localhost"].includes(base.hostname),
  "UI tests must run only against a local server");
const createdIds = [];
const attemptedEmails = new Set();
const sensitive = new Set([publicKey, secretKey, process.env.SUPABASE_ACCESS_TOKEN]);
const routingErrors = [];
let browser;
let primaryError;

async function login(page, identity) {
  await page.goto(new URL("/login", base).href);
  await page.getByLabel("Email", { exact: true }).fill(identity.email);
  await page.getByLabel("Password", { exact: true }).fill(identity.password);
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await page.waitForURL(new URL("/", base).href);
}

async function noOverflow(page) {
  assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth <= window.innerWidth),
  `Horizontal overflow at 320 CSS pixels on ${new URL(page.url()).pathname}`);
}

async function fillNewUser(page, input) {
  await page.getByLabel("Email", { exact: true }).fill(input.email);
  await page.getByLabel("Password", { exact: true }).fill(input.password);
  await page.getByLabel("Username", { exact: true }).fill(input.username);
  await page.getByLabel("Nome visualizzato", { exact: true }).fill(input.displayName);
  await page.getByLabel("Ruolo", { exact: true }).selectOption(input.role ?? "user");
}

try {
  browser = await chromium.launch();
  const admin = await createTestUser("admin", createdIds, "Test Administrator");
  const user = await createTestUser("user", createdIds, "n".repeat(100));
  const missing = await createTestUser(null, createdIds);
  for (const identity of [admin, user, missing]) sensitive.add(identity.password);
  const context = await browser.newContext({ viewport: { width: 320, height: 720 } });
  const page = await context.newPage();
  await page.goto(new URL("/login", base).href);
  await expect(page.getByRole("heading", { name: "Accedi a Riprendiamoci" })).toBeVisible();
  assert.equal(await page.getByRole("link", { name: /registr/i }).count(), 0);
  await noOverflow(page);
  await page.getByLabel("Email", { exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
  assert.ok(await page.getByLabel("Password", { exact: true }).evaluate((input) =>
    getComputedStyle(input).outlineStyle !== "none"), "Visible keyboard focus");
  await page.getByLabel("Email", { exact: true }).fill(admin.email);
  await page.getByLabel("Password", { exact: true }).fill("WrongTestPassword!");
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Accesso non riuscito" })).toBeVisible();
  await login(page, admin);
  await page.getByRole("button", { name: "Admin" }).click();
  await expect(page.getByRole("link", { name: "Gestione utenti" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pulizia post" })).toBeVisible();
  await noOverflow(page);
  await page.getByRole("link", { name: "Gestione utenti" }).click();
  await expect(page.getByRole("heading", { name: "Utenti esistenti" })).toBeVisible();
  await expect(page.locator("li").filter({ hasText: user.username })).toContainText(user.displayName);
  await expect(page.locator("li").filter({ hasText: user.username })).toContainText("Data creazione");
  const userProfile = expectSuccess(await request(secretKey,
    `/rest/v1/profiles?id=eq.${user.id}`), "Read fixture timestamp")[0];
  const userRow = page.locator("li").filter({ hasText: user.username });
  await expect(userRow.locator("dd").nth(2)).toHaveText("user");
  await expect(userRow.locator("dd").nth(3)).toHaveText(
    new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeZone: "Europe/Rome" })
      .format(new Date(userProfile.created_at)),
  );
  const orderedUsers = await page.locator("li").allTextContents();
  assert.ok(orderedUsers.findIndex((text) => text.includes(user.username)) <
    orderedUsers.findIndex((text) => text.includes(admin.username)),
  "Latest profiles must be listed first");
  await noOverflow(page);
  await expect(page.getByLabel("Ruolo", { exact: true })).toHaveValue("user");
  await page.getByLabel("Email", { exact: true }).focus();
  for (const label of ["Password", "Username", "Nome visualizzato", "Ruolo"]) {
    await page.keyboard.press("Tab");
    await expect(page.getByLabel(label, { exact: true })).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Crea utente" })).toBeFocused();

  const created = {
    email: `ui_${randomUUID()}@auth-roles-test.invalid`,
    password: randomBytes(32).toString("base64url"),
    username: `ui_${randomUUID().replaceAll("-", "").slice(0, 20)}`,
    displayName: "Created Member", role: "user",
  };
  attemptedEmails.add(created.email);
  sensitive.add(created.password);
  let capturedAction;
  page.on("request", (req) => {
    if (req.method() === "POST" && req.headers()["next-action"]) {
      capturedAction = { headers: req.headers(), body: req.postDataBuffer() };
    }
  });
  const invalidRoleEmail = `role_${randomUUID()}@auth-roles-test.invalid`;
  attemptedEmails.add(invalidRoleEmail);
  await page.getByLabel("Ruolo", { exact: true }).locator("option[value=user]")
    .evaluate((option) => { option.value = "owner"; });
  await fillNewUser(page, { ...created, email: invalidRoleEmail, role: "owner" });
  await page.getByRole("button", { name: "Crea utente" }).click();
  await expect(page.locator("#error-role")).toBeVisible();
  await expect(page.getByLabel("Ruolo", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Ruolo", { exact: true })).toHaveAttribute("aria-describedby", "error-role");
  assert.equal((await discoverTestIds(new Set([invalidRoleEmail]))).length, 0,
    "Tampered role must never provision an account");
  await page.getByLabel("Ruolo", { exact: true }).locator("option[value=owner]")
    .evaluate((option) => { option.value = "user"; });
  await fillNewUser(page, created);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const intercept = async (route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      await gate;
    }
    await route.continue().catch((error) => { routingErrors.push(error); });
  };
  await page.route("**/*", intercept);
  const creationResponse = page.waitForResponse((response) =>
    response.request().method() === "POST" && !!response.request().headers()["next-action"]);
  await page.getByRole("button", { name: "Crea utente" }).click();
  await expect(page.getByRole("button", { name: "Creazione in corso..." })).toBeDisabled();
  release();
  const responseText = await (await creationResponse).text();
  await page.unrouteAll({ behavior: "wait" });
  assert.ok(!responseText.includes(created.password), "Action response must not echo passwords");
  assert.ok(!responseText.includes(secretKey), "Action response must not expose server keys");
  await expect(page.getByRole("status")).toContainText("Utente creato");
  await expect(page.locator("li").filter({ hasText: created.username })).toBeVisible();
  await expect.poll(async () =>
    (await page.getByLabel("Password", { exact: true }).inputValue()).length,
  { message: "Password must be cleared after successful creation" }).toBe(0);
  assert.ok(capturedAction?.body, "Capture the real Server Action request");
  const creationAction = capturedAction;
  const profile = expectSuccess(await request(secretKey,
    `/rest/v1/profiles?username=eq.${created.username}`), "Read created profile")[0];
  assert.equal(profile.role, "user");
  const newLogin = expectSuccess(await request(publicKey,
    "/auth/v1/token?grant_type=password", "POST",
    { email: created.email, password: created.password }), "New user can log in");
  assert.equal(newLogin.user.id, profile.id);
  const cookies = await context.cookies(base.href);
  const sessionClient = createServerClient(url, publicKey, {
    cookies: { getAll: () => cookies },
  });
  const { data: activeSession, error: sessionError } = await sessionClient.auth.getUser();
  assert.equal(sessionError, null, "Verify actual browser session after provisioning");
  assert.equal(activeSession.user?.id, admin.id, "Provisioning must preserve the admin session");

  const duplicate = { ...created, email: `duplicate_${randomUUID()}@auth-roles-test.invalid` };
  attemptedEmails.add(duplicate.email);
  await fillNewUser(page, duplicate);
  await page.getByRole("button", { name: "Crea utente" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Username gia utilizzato" })).toBeVisible();
  assert.equal((await discoverTestIds(new Set([duplicate.email]))).length, 0,
    "Profile collision must rollback Auth account");
  await fillNewUser(page, { ...created, email: admin.email, username: "different_username" });
  await page.getByRole("button", { name: "Crea utente" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Email gia utilizzata" })).toBeVisible();
  await page.getByRole("link", { name: "Torna alla community" }).click();
  await expect(page.getByRole("heading", { name: "Post", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Esci", exact: true }).click();
  await page.waitForURL(new URL("/login", base).href);
  await page.goto(new URL("/", base).href);
  await page.waitForURL(new URL("/login", base).href);

  await login(page, user);
  await expect(page.getByRole("heading", { name: "Post", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Profilo", exact: true })).toHaveAttribute("href", `/u/${user.username}`);
  assert.equal(await page.getByRole("button", { name: "Admin" }).count(), 0);
  assert.equal(await page.getByRole("link", { name: "Gestione utenti" }).count(), 0);
  assert.equal(await page.getByRole("link", { name: "Pulizia post" }).count(), 0);
  await noOverflow(page);
  await page.goto(new URL("/admin/users", base).href);
  await page.waitForURL(new URL("/", base).href);
  await page.goto(new URL("/admin/cleanup", base).href);
  await page.waitForURL(new URL("/", base).href);

  for (const [label, cookies] of [
    ["user", await context.cookies(base.href)],
    ["anonymous", []],
  ]) {
    const email = `denied_${randomUUID()}@auth-roles-test.invalid`;
    attemptedEmails.add(email);
    const body = creationAction.body.toString()
      .replaceAll(created.email, email)
      .replaceAll(created.username, `denied_${randomUUID().replaceAll("-", "").slice(0, 12)}`);
    const response = await fetch(new URL(label === "user" ? "/" : "/login", base), {
      method: "POST", redirect: "manual",
      headers: {
        "Next-Action": creationAction.headers["next-action"],
        "Content-Type": creationAction.headers["content-type"],
        Origin: base.origin,
        Cookie: cookies.map(({ name, value }) => `${name}=${value}`).join("; "),
      },
      body,
    });
    assert.equal(response.status, 200, `Direct ${label} action response`);
    const text = await response.text();
    assert.ok(text.includes(label === "user" ? "Accesso riservato" : "Accedi per continuare"),
      `Direct ${label} action must run its server authorization guard`);
    assert.equal((await discoverTestIds(new Set([email]))).length, 0,
      "Unauthorized action must never create an account");
  }
  await page.getByRole("button", { name: "Esci", exact: true }).click();
  await page.waitForURL(new URL("/login", base).href);
  await page.goto(new URL("/admin/cleanup", base).href);
  await page.waitForURL(new URL("/login", base).href);
  await login(page, missing);
  await expect(page.getByRole("alert").filter({ hasText: "Profilo non configurato" })).toBeVisible();
  await noOverflow(page);
  await page.getByRole("button", { name: "Esci", exact: true }).click();
  await page.waitForURL(new URL("/login", base).href);

  // Desktop web user dropdown menu checks
  const desktopContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const desktopPage = await desktopContext.newPage();
  await login(desktopPage, admin);
  await desktopPage.getByRole("button", { name: new RegExp(admin.displayName) }).click();
  await expect(desktopPage.getByRole("menuitem", { name: "Il mio profilo" })).toBeVisible();
  await expect(desktopPage.getByRole("menuitem", { name: "Impostazioni profilo" })).toBeVisible();
  await expect(desktopPage.getByRole("menuitem", { name: "Gestione utenti" })).toBeVisible();
  await expect(desktopPage.getByRole("menuitem", { name: "Gestione sondaggi" })).toBeVisible();
  await expect(desktopPage.getByRole("menuitem", { name: "Pulizia post" })).toBeVisible();
  await desktopPage.getByRole("menuitem", { name: "Esci" }).click();
  await desktopPage.waitForURL(new URL("/login", base).href);

  await login(desktopPage, user);
  await desktopPage.getByRole("button", { name: new RegExp(user.displayName.slice(0, 20)) }).click();
  await expect(desktopPage.getByRole("menuitem", { name: "Il mio profilo" })).toBeVisible();
  await expect(desktopPage.getByRole("menuitem", { name: "Impostazioni profilo" })).toBeVisible();
  await expect(desktopPage.getByRole("menuitem", { name: "Gestione utenti" })).toHaveCount(0);
  await expect(desktopPage.getByRole("menuitem", { name: "Gestione sondaggi" })).toHaveCount(0);
  await expect(desktopPage.getByRole("menuitem", { name: "Pulizia post" })).toHaveCount(0);
  await desktopPage.getByRole("menuitem", { name: "Esci" }).click();
  await desktopPage.waitForURL(new URL("/login", base).href);
  await desktopContext.close();

  console.log("UI e Actions reali: login/logout, ruoli, menu utente desktop, creazione, collisioni/rollback, guard dirette e mobile verificati.");
} catch (error) {
  primaryError = error;
} finally {
  const errors = [];
  if (browser) {
    try {
      await browser.close();
    } catch (error) {
      errors.push(error);
    }
  }
  errors.push(...routingErrors);
  try {
    createdIds.push(...await discoverTestIds(attemptedEmails));
  } catch (error) {
    errors.push(error);
  }
  errors.push(...await cleanupTestUsers(createdIds));
  if (primaryError || errors.length) {
    for (const error of [primaryError, ...errors].filter(Boolean)) {
      let message = error instanceof Error ? error.message : String(error);
      for (const value of sensitive) {
        if (value) message = message.replaceAll(value, "[REDACTED]");
      }
      console.error(message);
    }
    process.exitCode = 1;
  } else {
    console.log("Cleanup UI completato: eliminati solo gli account creati o tentati dal test.");
  }
}
