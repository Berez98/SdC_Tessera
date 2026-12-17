import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import {
  url, publicKey, secretKey, createTestUser, discoverTestIds, cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const base = new URL(process.env.LOCAL_TEST_URL || "http://localhost:3000");
const jsqrPath = path.join(process.cwd(), "node_modules", "jsqr", "dist", "jsQR.js");
assert.ok(["127.0.0.1", "localhost"].includes(base.hostname),
  "UI tests must run only against a local server");
const createdIds = [];
const attemptedEmails = new Set();
const uploadedPaths = new Set();
const sensitive = new Set([publicKey, secretKey, process.env.SUPABASE_ACCESS_TOKEN]);
const cleanupErrors = [];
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

async function addJsQrDecoder(page) {
  await page.addScriptTag({ path: jsqrPath });
}

async function decodeQr(page, locator) {
  const screenshot = await locator.screenshot();
  const dataUrl = `data:image/png;base64,${screenshot.toString("base64")}`;
  return page.evaluate(async (source) => {
    const image = document.createElement("img");
    image.src = source;
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("QR screenshot could not be loaded"));
    });
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is unavailable in the test browser");
    context.drawImage(image, 0, 0);
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    const decoder = globalThis.jsQR;
    if (typeof decoder !== "function") throw new Error("jsQR is not loaded in the page");
    const decoded = decoder(imageData.data, imageData.width, imageData.height);
    return decoded ? decoded.data : null;
  }, dataUrl);
}

function trackAvatarUploads(page) {
  page.on("response", (response) => {
    const request = response.request();
    const match = new URL(response.url()).pathname.match(
      /\/storage\/v1\/object\/avatars\/(.+)$/,
    );
    if (request.method() === "POST" && response.ok() && match) {
      uploadedPaths.add(decodeURIComponent(match[1]));
    }
  });
}

try {
  browser = await chromium.launch();
  const member = await createTestUser("user", createdIds, "Profile UI Member");
  const other = await createTestUser("user", createdIds, "Other Profile Member");
  const admin = await createTestUser("admin", createdIds, "Profile UI Administrator");
  attemptedEmails.add(member.email);
  attemptedEmails.add(other.email);
  attemptedEmails.add(admin.email);
  sensitive.add(member.password);
  sensitive.add(other.password);
  sensitive.add(admin.password);

  const setupContext = await browser.newContext({ viewport: { width: 320, height: 760 } });
  const setupPage = await setupContext.newPage();
  const pngData = await setupPage.evaluate(() => {
    return ["#2463eb", "#b91c1c"].map((color) => {
      const canvas = document.createElement("canvas");
      canvas.width = 2;
      canvas.height = 2;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas 2D is unavailable in the test browser");
      context.fillStyle = color;
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png").split(",")[1];
    });
  });
  await setupContext.close();
  const memberAvatar = {
    name: "profile-test.png",
    mimeType: "image/png",
    buffer: Buffer.from(pngData[0], "base64"),
  };
  const adminUploadedAvatar = {
    name: "admin-avatar-test.png",
    mimeType: "image/png",
    buffer: Buffer.from(pngData[1], "base64"),
  };

  const context = await browser.newContext({ viewport: { width: 320, height: 760 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  trackAvatarUploads(page);

  await login(page, member);
  await page.waitForLoadState("networkidle");
  stage = "header links";
  await expect(page.getByRole("link", { name: "Profilo", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Impostazioni profilo" })).toBeVisible();
  await noOverflow(page);

  stage = "settings form";
  await page.getByRole("link", { name: "Impostazioni profilo" }).click();
  await page.waitForURL(new URL("/settings/profile", base).href);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("dd").getByText(`@${member.username}`)).toBeVisible();
  await expect(page.getByText("solo un amministratore puo cambiare username e ruolo")).toBeVisible();
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Cognome", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Contenuto QR della tessera")).toHaveCount(0);
  await expect(page.getByText("Aspetto dell'app")).toHaveCount(0);
  await expect(page.getByAltText("Avatar di Profile UI Member")).toHaveCount(0);
  await noOverflow(page);

  stage = "settings preview";
  const bioField = page.getByLabel("Bio");
  const initialBioBox = await bioField.boundingBox();
  await bioField.fill("Riga 1\nRiga 2\nRiga 3\nRiga 4\nRiga 5\nRiga 6");
  const expandedBioBox = await bioField.boundingBox();
  assert.ok(
    expandedBioBox && initialBioBox && expandedBioBox.height > initialBioBox.height,
    "Settings bio textarea must auto-expand on multiline input",
  );
  await bioField.fill("Ciao dal profilo");
  const shrunkBioBox = await bioField.boundingBox();
  assert.ok(
    shrunkBioBox && expandedBioBox && shrunkBioBox.height < expandedBioBox.height,
    "Settings bio textarea must shrink back on shorter text",
  );
  await expect(page.getByText("16/300")).toBeVisible();
  await page.getByRole("radio", { name: "rose", exact: true }).click();
  await expect(page.getByRole("radio", { name: "rose" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".from-rose-500")).toBeVisible();
  await page.getByLabel("Nuovo avatar").setInputFiles(memberAvatar);
  await expect(page.getByAltText("Avatar di Profile UI Member")).toBeVisible();
  await expect(page.getByText("Anteprima locale", { exact: false })).toBeVisible();

  stage = "settings save";
  await page.getByLabel("Nome visualizzato").fill("Profile UI Member Renamed");
  await page.getByRole("button", { name: "Salva modifiche" }).click();
  await expect(page.getByText("Profilo aggiornato.")).toBeVisible();
  await expect(page.getByText("Anteprima locale", { exact: false })).toHaveCount(0);

  stage = "own profile";
  await page.getByRole("link", { name: "Profilo", exact: true }).click();
  await page.waitForURL(new URL(`/u/${member.username}`, base).href);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Profile UI Member Renamed", level: 1 })).toBeVisible();
  await expect(page.getByText("Ciao dal profilo")).toBeVisible();
  await expect(page.getByRole("main").getByAltText("Avatar di Profile UI Member Renamed")).toBeVisible();
  await expect(page.locator(".from-rose-500").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Modifica profilo" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Modifica utente" })).toHaveCount(0);
  await noOverflow(page);

  stage = "other member profile";
  await page.goto(new URL(`/u/${other.username}`, base).href);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Other Profile Member", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Modifica profilo" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Modifica utente" })).toHaveCount(0);
  await noOverflow(page);

  stage = "admin view";
  const adminContext = await browser.newContext({ viewport: { width: 320, height: 760 } });
  const adminPage = await adminContext.newPage();
  const adminPageErrors = [];
  adminPage.on("pageerror", (error) => adminPageErrors.push(error));
  trackAvatarUploads(adminPage);
  await login(adminPage, admin);
  await adminPage.goto(new URL(`/u/${member.username}`, base).href);
  await adminPage.waitForLoadState("networkidle");
  await expect(adminPage.getByRole("link", { name: "Modifica utente" })).toBeVisible();
  await adminPage.getByRole("link", { name: "Modifica utente" }).click();
  await adminPage.waitForURL(new URL(`/admin/users/${member.id}/edit`, base).href);
  await adminPage.waitForLoadState("networkidle");
  await expect(adminPage.getByLabel("Username")).toHaveValue(member.username);
  await noOverflow(adminPage);

  stage = "admin avatar upload";
  await adminPage.getByLabel("Nuovo avatar").setInputFiles(adminUploadedAvatar);
  await adminPage.getByRole("button", { name: "Salva modifiche" }).click();
  await expect(adminPage.getByText("Profilo aggiornato.")).toBeVisible();

  stage = "admin username change";
  const newUsername = `renamed_${randomUUID().replaceAll("-", "").slice(0, 10)}`;
  await adminPage.getByLabel("Username").fill(newUsername);
  await adminPage.getByRole("button", { name: "Salva modifiche" }).click();
  await expect(adminPage.getByText("Profilo aggiornato.")).toBeVisible();

  stage = "admin sets the card fields";
  await adminPage.goto(new URL(`/admin/users/${other.id}/edit`, base).href);
  await adminPage.waitForLoadState("networkidle");
  const qrId = randomUUID().replaceAll("-", "").slice(0, 12);
  const qrLine1 = "Tessera Riprendiamoci";
  const qrLine2 = "Socio: René Bianchi";
  const qrLine3 = `ID: ${qrId}`;
  const qrContent = `${qrLine1}\n${qrLine2}\n${qrLine3}`;
  await adminPage.getByLabel("Nome", { exact: true }).fill("Renata");
  await adminPage.getByLabel("Cognome", { exact: true }).fill("Bianchi Neri");
  const qrField = adminPage.getByLabel("Contenuto QR della tessera");
  const initialQrBox = await qrField.boundingBox();
  await qrField.click();
  await qrField.pressSequentially(qrLine1);
  await qrField.press("Enter");
  await qrField.pressSequentially(qrLine2);
  await qrField.press("Enter");
  await qrField.pressSequentially(qrLine3);
  const expandedQrBox = await qrField.boundingBox();
  assert.ok(
    expandedQrBox && initialQrBox && expandedQrBox.height > initialQrBox.height,
    "Admin QR textarea must auto-expand when pressing Enter across lines",
  );
  await expect(adminPage.getByText(`${Array.from(qrContent).length}/200`)).toBeVisible();
  await adminPage.getByRole("button", { name: "Salva modifiche" }).click();
  await expect(adminPage.getByText("Profilo aggiornato.")).toBeVisible();

  stage = "card of the other member";
  await page.goto(new URL(`/u/${other.username}`, base).href);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Tessera Socio", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Renata Bianchi Neri", level: 1 })).toBeVisible();
  await expect(page.getByText("Nome", { exact: true })).toBeVisible();
  await expect(page.getByText("Cognome", { exact: true })).toBeVisible();
  const qrImage = page.getByRole("img", { name: "QR code della tessera" });
  await expect(qrImage).toBeVisible();
  await expect(page.getByText(`Contenuto: ${qrContent}`)).toBeAttached();
  await expect(page.locator("a", { hasText: "Tessera Riprendiamoci" })).toHaveCount(0);
  await expect(page.locator("a", { hasText: qrId })).toHaveCount(0);
  await noOverflow(page);

  stage = "desktop loyalty card layout";
  const desktopCardContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const desktopCardPage = await desktopCardContext.newPage();
  await login(desktopCardPage, member);
  await desktopCardPage.goto(new URL(`/u/${other.username}`, base).href);
  await desktopCardPage.waitForLoadState("networkidle");
  const desktopHeadingBox = await desktopCardPage.getByRole("heading", { name: "Renata Bianchi Neri", level: 1 }).boundingBox();
  const desktopQrBox = await desktopCardPage.getByRole("img", { name: "QR code della tessera" }).boundingBox();
  assert.ok(desktopHeadingBox && desktopQrBox, "Desktop card must render heading and QR");
  assert.ok(
    desktopQrBox.x > desktopHeadingBox.x + desktopHeadingBox.width,
    "Desktop loyalty card should place the QR beside the member identity",
  );
  await noOverflow(desktopCardPage);
  await desktopCardContext.close();

  stage = "QR decode at 320px in light mode";
  const lightQrContext = await browser.newContext({
    viewport: { width: 320, height: 760 },
    deviceScaleFactor: 3,
    colorScheme: "light",
  });
  const lightQrPage = await lightQrContext.newPage();
  await login(lightQrPage, member);
  await lightQrPage.goto(new URL(`/u/${other.username}`, base).href);
  await lightQrPage.waitForLoadState("networkidle");
  const lightQr = lightQrPage.getByRole("img", { name: "QR code della tessera" });
  await expect(lightQr).toBeVisible();
  await addJsQrDecoder(lightQrPage);
  assert.equal(await decodeQr(lightQrPage, lightQr), qrContent);
  await noOverflow(lightQrPage);
  await lightQrContext.close();

  stage = "QR decode at 320px in dark mode";
  const darkQrContext = await browser.newContext({
    viewport: { width: 320, height: 760 },
    deviceScaleFactor: 3,
    colorScheme: "dark",
  });
  const darkQrPage = await darkQrContext.newPage();
  await login(darkQrPage, member);
  await darkQrPage.goto(new URL(`/u/${other.username}`, base).href);
  await darkQrPage.waitForLoadState("networkidle");
  const darkQr = darkQrPage.getByRole("img", { name: "QR code della tessera" });
  await expect(darkQr).toBeVisible();
  await addJsQrDecoder(darkQrPage);
  assert.equal(await decodeQr(darkQrPage, darkQr), qrContent);
  await noOverflow(darkQrPage);
  await darkQrContext.close();

  stage = "admin clears the QR content";
  await adminPage.goto(new URL(`/admin/users/${other.id}/edit`, base).href);
  await adminPage.waitForLoadState("networkidle");
  const prefilledQrBox = await adminPage.getByLabel("Contenuto QR della tessera").boundingBox();
  await adminPage.getByLabel("Contenuto QR della tessera").fill("");
  const clearedQrBox = await adminPage.getByLabel("Contenuto QR della tessera").boundingBox();
  assert.ok(
    prefilledQrBox && clearedQrBox && clearedQrBox.height < prefilledQrBox.height,
    "Admin QR textarea must shrink back when cleared",
  );
  await adminPage.getByRole("button", { name: "Salva modifiche" }).click();
  await expect(adminPage.getByText("Profilo aggiornato.")).toBeVisible();

  stage = "card without QR";
  await page.goto(new URL(`/u/${other.username}`, base).href);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Renata Bianchi Neri", level: 1 })).toBeVisible();
  await expect(page.getByRole("img", { name: "QR code della tessera" })).toHaveCount(0);
  await expect(page.getByText("Contenuto:", { exact: false })).toHaveCount(0);
  await noOverflow(page);

  stage = "renamed profile";
  await page.goto(new URL(`/u/${newUsername}`, base).href);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Profile UI Member Renamed", level: 1 })).toBeVisible();
  await expect(page.getByRole("main").getByAltText("Avatar di Profile UI Member Renamed")).toBeVisible();
  await expect(page.getByRole("link", { name: "Profilo", exact: true }))
    .toHaveAttribute("href", `/u/${newUsername}`);
  await page.goto(new URL(`/u/${member.username}`, base).href);
  await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
  await expect(page.getByText("This page could not be found")).toBeVisible();
  await expect(page.locator('meta[name="robots"][content="noindex"]').first()).toBeAttached();
  await expect(page.getByRole("heading", { name: "Profile UI Member Renamed", level: 1 })).toHaveCount(0);

  stage = "settings reflect the rename";
  await page.goto(new URL("/settings/profile", base).href);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("dd").getByText(`@${newUsername}`)).toBeVisible();

  stage = "anonymous redirect";
  const anonContext = await browser.newContext({ viewport: { width: 320, height: 760 } });
  const anonPage = await anonContext.newPage();
  await anonPage.goto(new URL(`/u/${newUsername}`, base).href);
  await anonPage.waitForURL(/\/login/);
  await anonContext.close();

  stage = "theme toggle dark system default";
  const darkContext = await browser.newContext({
    viewport: { width: 320, height: 760 },
    colorScheme: "dark",
  });
  const darkPage = await darkContext.newPage();
  await login(darkPage, member);
  await expect.poll(() => darkPage.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(true);
  const switchToLightBtn = darkPage.getByRole("button", { name: "Passa alla modalità chiara" });
  await expect(switchToLightBtn).toBeVisible();
  await expect(switchToLightBtn.locator('[data-theme-icon="sun"]')).toBeVisible();
  await expect(switchToLightBtn.locator('[data-theme-icon="moon"]')).toBeHidden();
  await switchToLightBtn.click();
  await expect.poll(() => darkPage.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(false);
  const switchToDarkBtn = darkPage.getByRole("button", { name: "Passa alla modalità scura" });
  await expect(switchToDarkBtn).toBeVisible();
  await expect(switchToDarkBtn.locator('[data-theme-icon="moon"]')).toBeVisible();
  await expect(switchToDarkBtn.locator('[data-theme-icon="sun"]')).toBeHidden();
  await darkContext.close();

  stage = "theme toggle light system default";
  const lightContext = await browser.newContext({
    viewport: { width: 320, height: 760 },
    colorScheme: "light",
  });
  const lightPage = await lightContext.newPage();
  await login(lightPage, member);
  await expect.poll(() => lightPage.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(false);
  const lightBtn = lightPage.getByRole("button", { name: "Passa alla modalità scura" });
  await expect(lightBtn).toBeVisible();
  await expect(lightBtn.locator('[data-theme-icon="moon"]')).toBeVisible();
  await expect(lightBtn.locator('[data-theme-icon="sun"]')).toBeHidden();
  await lightBtn.click();
  await expect.poll(() => lightPage.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(true);
  await expect(lightPage.getByRole("button", { name: "Passa alla modalità chiara" }).locator('[data-theme-icon="sun"]')).toBeVisible();
  await lightContext.close();

  await noOverflow(adminPage);
  assert.deepEqual(adminPageErrors, [], "Admin interactions must not raise browser errors");
  await noOverflow(page);
  assert.deepEqual(pageErrors, [], "Profile interactions must not raise browser errors");
  console.log("Profile UI: header, impostazioni, temi, avatar, tessera con nome, cognome e QR decodificato, azioni contestuali, modifica admin, cambio username, 404 e 320px verificati.");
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
  const storageResults = await Promise.allSettled([...uploadedPaths].map(async (path) => {
    const response = await fetch(new URL("/storage/v1/object/avatars", url), {
      method: "DELETE",
      headers: {
        apikey: secretKey,
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefixes: [path] }),
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`Storage fixture cleanup: HTTP ${response.status}`);
  }));
  cleanupErrors.push(...storageResults
    .filter((result) => result.status === "rejected")
    .map((result) => result.reason));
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
