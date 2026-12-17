import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import {
  secretKey, request, expectSuccess,
  createTestUser, cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const base = new URL(process.env.LOCAL_TEST_URL || "http://localhost:3000");
assert.ok(["127.0.0.1", "localhost"].includes(base.hostname),
  "UI tests must run only against a local server");
const createdIds = [];
const sensitive = new Set([secretKey, process.env.SUPABASE_ACCESS_TOKEN]);
const cleanupErrors = [];
let browser;
let primaryError;
let stage = "setup";

try {
  browser = await chromium.launch();
  const admin = await createTestUser("admin", createdIds, "Cleanup UI Administrator");
  sensitive.add(admin.password);
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const preexisting = expectSuccess(await request(
    secretKey,
    `/rest/v1/posts?created_at=lt.${encodeURIComponent(cutoff)}&select=id,image_path`,
  ), "Count preexisting cleanup candidates");
  const imagePaths = [...new Set(
    preexisting.flatMap((post) => post.image_path ? [post.image_path] : []),
  )];
  let expectedImageCount = 0;
  for (const path of imagePaths) {
    const [folder, fileName, ...extra] = path.split("/");
    assert.ok(folder && fileName && extra.length === 0, "Candidate path must be relative");
    const files = expectSuccess(await request(
      secretKey,
      "/storage/v1/object/list/post-images",
      "POST",
      { prefix: folder, search: fileName, limit: 10 },
    ), "Count present cleanup image");
    if (files.some((file) => file.name === fileName)) expectedImageCount++;
  }

  const context = await browser.newContext({ viewport: { width: 320, height: 760 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  await page.goto(new URL("/login", base).href);
  await page.getByLabel("Email", { exact: true }).fill(admin.email);
  await page.getByLabel("Password", { exact: true }).fill(admin.password);
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await page.waitForURL(new URL("/", base).href);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Menu amministrazione" }).click();
  await page.getByRole("link", { name: "Pulizia post" }).click();
  await expect(page.getByRole("heading", { name: "Pulizia post" })).toBeVisible();
  stage = "preview";

  await page.getByLabel("Post piu vecchi di", { exact: true }).selectOption("custom");
  const daysInput = page.getByLabel("Numero di giorni", { exact: true });
  await daysInput.fill("0");
  await expect(page.getByRole("button", { name: "Mostra anteprima" })).toBeDisabled();
  await daysInput.fill("30");
  let previewActionCalls = 0;
  const delayPreview = async (route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      previewActionCalls++;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    await route.continue();
  };
  await page.route("**/admin/cleanup", delayPreview);
  await page.getByRole("button", { name: "Mostra anteprima" }).click();
  const pendingButton = page.getByRole("button", { name: "Attendi...", exact: true });
  await expect(pendingButton).toBeDisabled();
  await pendingButton.evaluate((button) => button.click());
  const expectedCandidates = preexisting.length;
  await expect(page.getByRole("heading", { name: "Anteprima non distruttiva" })).toBeVisible();
  await page.unroute("**/admin/cleanup", delayPreview);
  assert.equal(previewActionCalls, 1, "Pending preview must not issue duplicate requests");
  await expect(
    page.locator("dl > div").filter({ hasText: "Post da rimuovere" }).locator("dd"),
  ).toHaveText(String(expectedCandidates));
  const imageCount = Number(await page.locator("dl > div")
    .filter({ hasText: "File immagine presenti" }).locator("dd").innerText());
  assert.equal(imageCount, expectedImageCount);
  assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth <= window.innerWidth),
  "Cleanup page must fit a 320px viewport");

  if (expectedCandidates > 0) {
    stage = "confirmation dialog";
    const confirmationButton = page.getByRole("button", {
      name: `Elimina ${expectedCandidates} post e ${imageCount} file`,
    });
    await confirmationButton.click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(`${expectedCandidates} post`);
    await expect(dialog).toContainText(`${imageCount} file`);
    await dialog.getByRole("button", { name: "Annulla" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(confirmationButton).toBeVisible();
  } else {
    await expect(page.getByText("Nessun post corrisponde alla soglia selezionata.")).toBeVisible();
    assert.equal(await page.getByRole("button", { name: /Elimina .* post/ }).count(), 0);
  }
  await daysInput.fill("90");
  await expect(page.getByRole("heading", { name: "Anteprima non distruttiva" })).toHaveCount(0);
  assert.deepEqual(pageErrors, [], "Admin cleanup interactions must not raise browser errors");
  console.log("Cleanup UI: admin guard, custom threshold, preview counts, confirmation and mobile layout verified.");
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
