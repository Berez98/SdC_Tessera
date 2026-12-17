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
  await page.getByRole("button", { name: "Menu amministrazione" }).click();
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

  // Password reset for another user from the admin edit page.
  await page.goto(new URL(`/admin/users/${profile.id}/edit`, base).href);
  await noOverflow(page);
  const resetCard = page.getByRole("region", { name: "Password" });
  await expect(resetCard.getByLabel("Nuova password", { exact: true })).toHaveValue("");
  await expect(resetCard.getByLabel("Conferma nuova password", { exact: true })).toHaveValue("");
  const editHeadingBox = await page.getByRole("heading", { name: "Modifica utente" }).boundingBox();
  const resetCardBox = await resetCard.boundingBox();
  assert.ok(resetCardBox.y > editHeadingBox.y, "Password card must sit below the profile form");
  const displayNameInput = page.getByLabel("Nome visualizzato", { exact: true });
  await displayNameInput.fill("Un nome non salvato");

  const resetNewPassword = randomBytes(32).toString("base64url");
  sensitive.add(resetNewPassword);
  let capturedResetAction;
  let capturingReset = false;
  const captureReset = (req) => {
    if (capturingReset && req.method() === "POST" && req.headers()["next-action"]) {
      capturedResetAction = { headers: req.headers(), body: req.postDataBuffer() };
    }
  };
  page.on("request", captureReset);
  const resetResponsePromise = page.waitForResponse((response) =>
    response.request().method() === "POST" && !!response.request().headers()["next-action"]);
  resetResponsePromise.catch(() => {});
  await resetCard.getByLabel("Nuova password", { exact: true }).fill(resetNewPassword);
  await resetCard.getByLabel("Conferma nuova password", { exact: true }).fill(resetNewPassword);
  capturingReset = true;
  await resetCard.getByRole("button", { name: "Aggiorna password", exact: true }).click();
  const resetResponseText = await (await resetResponsePromise).text();
  capturingReset = false;
  page.off("request", captureReset);
  assert.ok(capturedResetAction, "Password reset action request must be captured");
  const resetAction = capturedResetAction;
  assert.ok(!resetResponseText.includes(resetNewPassword),
    "Password reset response must not echo the new password");
  await expect(resetCard.getByRole("status")).toContainText("Password aggiornata.");
  await expect(resetCard.getByLabel("Nuova password", { exact: true })).toHaveValue("");
  await expect(resetCard.getByLabel("Conferma nuova password", { exact: true })).toHaveValue("");
  // Unsaved profile edits are neither submitted nor lost by the password submit.
  await expect(displayNameInput).toHaveValue("Un nome non salvato");
  const previousCreatedPassword = created.password;
  created.password = resetNewPassword;
  const resetOldLogin = await request(publicKey, "/auth/v1/token?grant_type=password", "POST",
    { email: created.email, password: previousCreatedPassword });
  assert.equal(resetOldLogin.status, 400, "Previous password must be rejected after the reset");
  const resetNewLogin = expectSuccess(
    await request(publicKey, "/auth/v1/token?grant_type=password", "POST",
      { email: created.email, password: resetNewPassword }),
    "Reset user can log in with the new password",
  );
  assert.equal(resetNewLogin.user.id, profile.id);

  // The admin sets their own password from their own edit page.
  await page.goto(new URL(`/admin/users/${admin.id}/edit`, base).href);
  const selfCard = page.getByRole("region", { name: "Password" });
  const adminNewPassword = randomBytes(32).toString("base64url");
  sensitive.add(adminNewPassword);
  await selfCard.getByLabel("Nuova password", { exact: true }).fill(adminNewPassword);
  await selfCard.getByLabel("Conferma nuova password", { exact: true }).fill(adminNewPassword);
  await selfCard.getByRole("button", { name: "Aggiorna password", exact: true }).click();
  await expect(selfCard.getByRole("status")).toContainText("Password aggiornata.");
  const adminNewLogin = expectSuccess(
    await request(publicKey, "/auth/v1/token?grant_type=password", "POST",
      { email: admin.email, password: adminNewPassword }),
    "Admin can log in with the new password",
  );
  assert.equal(adminNewLogin.user.id, admin.id);
  admin.password = adminNewPassword;
  // Observed on the dev project: an admin-set password revokes the target's sessions,
  // so the admin's own session is revoked too and they land on the login page.
  await page.goto(new URL("/", base).href);
  await page.waitForURL(new URL("/login", base).href);
  await login(page, admin);
  await expect(page.getByRole("heading", { name: "Post", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Esci", exact: true }).click();
  await page.waitForURL(new URL("/login", base).href);
  await page.goto(new URL("/", base).href);
  await page.waitForURL(new URL("/login", base).href);

  await login(page, user);
  await expect(page.getByRole("heading", { name: "Post", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Profilo", exact: true })).toHaveAttribute("href", `/u/${user.username}`);
  assert.equal(await page.getByRole("button", { name: "Menu amministrazione" }).count(), 0);
  assert.equal(await page.getByRole("link", { name: "Gestione utenti" }).count(), 0);
  assert.equal(await page.getByRole("link", { name: "Pulizia post" }).count(), 0);
  await noOverflow(page);
  await page.goto(new URL("/admin/users", base).href);
  await page.waitForURL(new URL("/", base).href);
  await page.goto(new URL("/admin/cleanup", base).href);
  await page.waitForURL(new URL("/", base).href);

  // Password change from the profile settings.
  await page.goto(new URL("/settings/profile", base).href);
  await noOverflow(page);
  const profileCard = page.getByRole("region", { name: "Dati del profilo" });
  const passwordCard = page.getByRole("region", { name: "Password" });
  const notificationsCard = page.getByRole("region", { name: "Notifiche" });
  const profileY = (await profileCard.boundingBox()).y;
  const passwordY = (await passwordCard.boundingBox()).y;
  const notificationsY = (await notificationsCard.boundingBox()).y;
  assert.ok(profileY < passwordY && passwordY < notificationsY,
    "Password card must sit between the profile form and the notifications");
  const currentInput = page.getByLabel("Password attuale", { exact: true });
  const newInput = page.getByLabel("Nuova password", { exact: true });
  const confirmInput = page.getByLabel("Conferma nuova password", { exact: true });
  const changeButton = passwordCard.getByRole("button", { name: "Aggiorna password", exact: true });
  const changeSubmit = passwordCard.locator('button[type="submit"]');
  await expect(currentInput).toHaveValue("");
  await expect(newInput).toHaveValue("");
  await expect(confirmInput).toHaveValue("");
  await currentInput.focus();
  await expect(currentInput).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(newInput).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(confirmInput).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(changeButton).toBeFocused();

  const previousUserPassword = user.password;
  const memberNewPassword = randomBytes(32).toString("base64url");
  sensitive.add(memberNewPassword);

  // A confirmation mismatch is reported on the field without contacting the provider.
  await currentInput.fill(previousUserPassword);
  await newInput.fill(memberNewPassword);
  await confirmInput.fill(`${memberNewPassword}x`);
  await changeButton.click();
  await expect(page.locator("#error-password-confirm")).toContainText("Le due password non coincidono.");
  await expect(currentInput).toHaveValue(previousUserPassword);

  // A wrong current password is reported on the field and never updates the password.
  await currentInput.fill("NotTheCurrentPassword!");
  await confirmInput.fill(memberNewPassword);
  await changeButton.click();
  await expect(page.locator("#error-password-current")).toContainText("Password attuale non corretta.");

  // The valid change keeps the session, clears the fields and echoes no password.
  let releaseChange;
  const changeGate = new Promise((resolve) => { releaseChange = resolve; });
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      await changeGate;
    }
    await route.continue().catch((error) => { routingErrors.push(error); });
  });
  const changeResponsePromise = page.waitForResponse((response) =>
    response.request().method() === "POST" && !!response.request().headers()["next-action"]);
  changeResponsePromise.catch(() => {});
  await currentInput.fill(previousUserPassword);
  await changeButton.click();
  await expect(changeSubmit).toBeDisabled();
  await expect(changeSubmit).toHaveText(/Aggiornamento/);
  await expect(currentInput).toBeDisabled();
  releaseChange();
  const changeResponseText = await (await changeResponsePromise).text();
  await page.unrouteAll({ behavior: "wait" });
  assert.ok(!changeResponseText.includes(previousUserPassword),
    "Password change response must not echo the current password");
  assert.ok(!changeResponseText.includes(memberNewPassword),
    "Password change response must not echo the new password");
  await expect(passwordCard.getByRole("status")).toContainText("Password aggiornata.");
  await expect(currentInput).toHaveValue("");
  await expect(newInput).toHaveValue("");
  await expect(confirmInput).toHaveValue("");
  await page.goto(new URL("/", base).href);
  await expect(page.getByRole("heading", { name: "Post", exact: true })).toBeVisible();

  // The provider rejects the previous password and accepts the new one.
  const memberOldLogin = await request(publicKey, "/auth/v1/token?grant_type=password", "POST",
    { email: user.email, password: previousUserPassword });
  assert.equal(memberOldLogin.status, 400, "Previous password must be rejected after the change");
  const memberNewLogin = expectSuccess(
    await request(publicKey, "/auth/v1/token?grant_type=password", "POST",
      { email: user.email, password: memberNewPassword }),
    "Member can log in with the new password",
  );
  assert.equal(memberNewLogin.user.id, user.id);
  user.password = memberNewPassword;
  await noOverflow(page);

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

  // The password action replay must be denied without changing any password. Next
  // forwards the action to its owning /admin route, where the proxy blocks members
  // before the action runs; the observable invariant is the unchanged password.
  for (const [label, cookies] of [
    ["user", await context.cookies(base.href)],
    ["anonymous", []],
  ]) {
    const response = await fetch(new URL("/", base), {
      method: "POST", redirect: "manual",
      headers: {
        "Next-Action": resetAction.headers["next-action"],
        "Content-Type": resetAction.headers["content-type"],
        Origin: base.origin,
        Cookie: cookies.map(({ name, value }) => `${name}=${value}`).join("; "),
      },
      body: resetAction.body,
    });
    const text = await response.text();
    console.log(`Direct ${label} password action denied: HTTP ${response.status}`);
    assert.ok(!text.includes("Password aggiornata."),
      `Direct ${label} password action must never report success`);
    assert.ok(!text.includes(resetNewPassword),
      `Direct ${label} password action must not echo passwords`);
  }
  const unchangedLogin = expectSuccess(
    await request(publicKey, "/auth/v1/token?grant_type=password", "POST",
      { email: created.email, password: created.password }),
    "Denied password invocations must not change the password",
  );
  assert.equal(unchangedLogin.user.id, profile.id);

  await page.getByRole("button", { name: "Esci", exact: true }).click();
  await page.waitForURL(new URL("/login", base).href);
  // The previous password is rejected on the real login form, the new one is accepted.
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(previousUserPassword);
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Accesso non riuscito" })).toBeVisible();
  await login(page, user);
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

  console.log("UI e Actions reali: login/logout, ruoli, menu utente desktop, creazione, collisioni/rollback, guard dirette, cambio della propria password, impostazione admin della password e mobile verificati.");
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
