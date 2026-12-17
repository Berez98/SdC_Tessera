import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import {
  url, publicKey, secretKey, request, expectSuccess,
  createTestUser, discoverTestIds, cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const base = new URL(process.env.LOCAL_TEST_URL || "http://localhost:3000");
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

async function deleteCard(page, card, confirm) {
  await card.getByRole("button", { name: "Azioni", exact: true }).click();
  await card.getByRole("menuitem", { name: "Elimina", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: confirm ? "Elimina" : "Annulla", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  if (confirm) await expect(card).toHaveCount(0);
  else await expect(card).toBeVisible();
}

try {
  browser = await chromium.launch();
  const user = await createTestUser("user", createdIds, "Feed UI Member");
  const otherMember = await createTestUser("user", createdIds, "Other Feed Member");
  const admin = await createTestUser("admin", createdIds, "Feed UI Administrator");
  attemptedEmails.add(user.email);
  attemptedEmails.add(otherMember.email);
  attemptedEmails.add(admin.email);
  sensitive.add(user.password);
  sensitive.add(otherMember.password);
  sensitive.add(admin.password);
  const context = await browser.newContext({ viewport: { width: 320, height: 760 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  await page.addInitScript(() => {
    const state = { created: [], revoked: [] };
    Object.defineProperty(window, "__feedObjectUrls", { value: state });
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (value) => {
      const objectUrl = create(value);
      state.created.push(objectUrl);
      return objectUrl;
    };
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (objectUrl) => {
      state.revoked.push(objectUrl);
      return revoke(objectUrl);
    };
  });
  page.on("response", (response) => {
    const request = response.request();
    const match = new URL(response.url()).pathname.match(
      /\/storage\/v1\/object\/post-images\/(.+)$/,
    );
    if (request.method() === "POST" && response.ok() && match) {
      uploadedPaths.add(decodeURIComponent(match[1]));
    }
  });
  await login(page, user);
  await page.waitForLoadState("networkidle");
  stage = "logged-in feed";
  assert.equal(await page.getByRole("link", { name: "Pulizia post" }).count(), 0);
  await noOverflow(page);

  await page.getByRole("button", { name: "Nuovo post" }).click();
  const content = page.getByLabel("Testo", { exact: true });
  const photoInput = page.getByLabel("Foto (facoltativa, una sola)", { exact: true });
  assert.equal(await page.getByLabel("Link a un articolo (facoltativo)").count(), 0);
  const pngData = await page.evaluate(() => ["#2463eb", "#b91c1c"].map((color) => {
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 2;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is unavailable in the test browser");
    context.fillStyle = color;
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png").split(",")[1];
  }));
  const photo = {
    name: "feed-test.png",
    mimeType: "image/png",
    buffer: Buffer.from(pngData[0], "base64"),
  };
  const replacementPhoto = {
    name: "feed-replacement.png",
    mimeType: "image/png",
    buffer: Buffer.from(pngData[1], "base64"),
  };

  await content.fill("Retry draft\nwith a preserved line break");
  await photoInput.setInputFiles(photo);
  await expect(page.getByAltText("Anteprima della foto selezionata")).toBeVisible();
  stage = "failed upload";
  let rejectedUploads = 0;
  const rejectUpload = async (route) => {
    if (route.request().method() === "POST") {
      rejectedUploads++;
      await route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ statusCode: "403", error: "test upload rejection" }),
      });
    } else {
      await route.continue();
    }
  };
  await page.route("**/storage/v1/object/post-images/**", rejectUpload);
  await page.getByRole("button", { name: "Pubblica", exact: true }).click();
  await expect(page.getByText("Impossibile caricare la foto. Riprova.", { exact: true })).toBeVisible();
  assert.equal(rejectedUploads, 1, "The failed upload should be attempted once");
  await expect(content).toHaveValue("Retry draft\nwith a preserved line break");
  await expect(page.getByAltText("Anteprima della foto selezionata")).toBeVisible();
  await page.unroute("**/storage/v1/object/post-images/**", rejectUpload);

  stage = "photo replacement and post creation";
  await photoInput.setInputFiles(replacementPhoto);
  await expect(page.getByText("feed-replacement.png", { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() =>
    window.__feedObjectUrls.revoked.length)).toBe(1);
  await page.getByRole("button", { name: "Rimuovi foto" }).click();
  await expect(page.getByAltText("Anteprima della foto selezionata")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() =>
    window.__feedObjectUrls.revoked.length)).toBe(2);
  await photoInput.setInputFiles(photo);
  await content.fill("Link da rimuovere https://example.com/to-remove");
  const previewCard = page.getByLabel("Anteprima del link rilevato");
  await expect(previewCard).toBeVisible();
  await expect(previewCard.getByText("Anteprima link", { exact: true })).toBeVisible({ timeout: 10000 });
  await previewCard.getByRole("button", { name: "Rimuovi anteprima" }).click();
  await expect(previewCard).toHaveCount(0);

  const postTextWithLink = "Feed UI post\nwith a preserved line break\nhttps://example.com/feed-ui-article";
  await content.fill(postTextWithLink);
  await expect(previewCard).toBeVisible();
  await expect(previewCard.getByText("Anteprima link", { exact: true })).toBeVisible({ timeout: 10000 });
  let rejectedPublishes = 0;
  const rejectPublish = async (route) => {
    const request = route.request();
    if (
      new URL(request.url()).origin === base.origin
      && request.method() === "POST"
      && request.headers()["next-action"]
    ) {
      rejectedPublishes++;
      await route.abort("failed");
    } else {
      await route.continue();
    }
  };
  await page.route("**/*", rejectPublish);
  await page.getByRole("button", { name: "Pubblica", exact: true }).click();
  await expect(page.getByText("Impossibile pubblicare il post. Riprova.", { exact: true }))
    .toBeVisible();
  assert.equal(rejectedPublishes, 1, "The failed publish request should be attempted once");
  await expect(content).toHaveValue(postTextWithLink);
  await expect(previewCard).toBeVisible();
  await page.unroute("**/*", rejectPublish);
  await page.getByRole("button", { name: "Pubblica", exact: true }).click();

  const article = page.locator("article").filter({ hasText: `@${user.username}` });
  await expect(article).toContainText(postTextWithLink);
  const rows = expectSuccess(await request(secretKey,
    `/rest/v1/posts?author_id=eq.${user.id}&select=id,image_path,created_at`), "Read UI post fixture");
  assert.equal(rows.length, 1, "Exactly one feed post should be created");
  assert.equal(
    await article.locator("p.whitespace-pre-wrap").textContent(),
    postTextWithLink,
  );
  await expect(article.getByText("Feed UI Member", { exact: true })).toBeVisible();
  await expect(article.getByText(`@${user.username}`, { exact: true })).toBeVisible();
  await expect(article.locator("time")).toHaveAttribute("datetime", rows[0].created_at);
  await expect(article.locator("time")).not.toHaveAttribute("title", "");
  const previewLink = article.locator('a[target="_blank"]');
  await expect(previewLink).toHaveAttribute("rel", "noopener noreferrer");
  await expect(previewLink).toHaveAttribute("href", "https://example.com/feed-ui-article");
  await expect(article.getByRole("button", {
    name: "Ingrandisci la foto del post di Feed UI Member",
  })).toBeVisible();
  stage = "lightbox";
  await noOverflow(page);

  const imageButton = article.getByRole("button", {
    name: "Ingrandisci la foto del post di Feed UI Member",
  });
  await imageButton.locator("img").evaluate((image) =>
    image.dispatchEvent(new Event("error")));
  await expect(article.getByRole("button", { name: "Ricarica foto" })).toBeVisible();
  await article.getByRole("button", { name: "Ricarica foto" }).click();
  await expect(imageButton).toBeVisible();
  await imageButton.click();
  const lightbox = page.getByRole("dialog", { name: "Foto del post di Feed UI Member" });
  await expect(lightbox).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(lightbox).toHaveCount(0);
  await expect(imageButton).toBeFocused();

  stage = "edit";
  await article.getByRole("button", { name: "Azioni", exact: true }).click();
  await article.getByRole("menuitem", { name: "Modifica", exact: true }).click();
  await article.getByLabel("Testo", { exact: true }).fill("Edited feed post");
  await article.getByRole("button", { name: "Salva modifiche", exact: true }).click();
  await expect(article).toContainText("Edited feed post");

  stage = "delete";
  const postId = rows[0].id;
  const imagePath = rows[0].image_path;
  assert.equal(typeof imagePath, "string", "The compressed photo should have a storage path");
  uploadedPaths.add(imagePath);
  await deleteCard(page, article, false);
  const preservedRows = expectSuccess(await request(secretKey,
    `/rest/v1/posts?id=eq.${postId}&select=id`), "Verify canceled UI deletion");
  assert.equal(preservedRows.length, 1, "Canceling must preserve the post");
  await deleteCard(page, article, true);

  const deletedRows = expectSuccess(await request(secretKey,
    `/rest/v1/posts?id=eq.${postId}&select=id`), "Verify UI post deletion");
  assert.deepEqual(deletedRows, [], "Deleting the post must remove its database row");
  const remainingImages = expectSuccess(await request(
    secretKey,
    "/storage/v1/object/list/post-images",
    "POST",
    { prefix: user.id, search: imagePath.split("/")[1], limit: 10 },
  ), "Verify UI image deletion");
  assert.deepEqual(remainingImages, [], "Deleting the post must remove its image");

  const hostileText = "<img src=x onerror=alert(1)> & plain text";
  await content.fill(hostileText);
  await page.getByRole("button", { name: "Pubblica", exact: true }).click();
  const textOnlyCard = page.locator("article").filter({ hasText: hostileText });
  await expect(textOnlyCard).toContainText(hostileText);
  assert.equal(await textOnlyCard.locator('img[src="x"]').count(), 0,
    "Post text must remain inert text, not executable markup");
  await deleteCard(page, textOnlyCard, true);

  await content.fill("https://example.com/feed-ui-link-only");
  await expect(previewCard).toBeVisible();
  await expect(previewCard.getByText("Anteprima link", { exact: true })).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Pubblica", exact: true }).click();
  const linkOnlyCard = page.locator("article").filter({ hasText: "feed-ui-link-only" });
  await expect(linkOnlyCard.locator('a[target="_blank"]'))
    .toHaveAttribute("rel", "noopener noreferrer");
  await expect(linkOnlyCard.locator("p.whitespace-pre-wrap")).toHaveCount(0);
  await deleteCard(page, linkOnlyCard, true);

  await photoInput.setInputFiles(photo);
  await page.getByRole("button", { name: "Pubblica", exact: true }).click();
  const photoOnlyCard = page.locator("article").filter({ hasText: `@${user.username}` }).first();
  await expect(photoOnlyCard.getByRole("button", {
    name: "Ingrandisci la foto del post di Feed UI Member",
  })).toBeVisible();
  const photoOnlyRow = expectSuccess(await request(secretKey,
    `/rest/v1/posts?author_id=eq.${user.id}&select=id,image_path`), "Read photo-only fixture")[0];
  assert.ok(photoOnlyRow.image_path);
  uploadedPaths.add(photoOnlyRow.image_path);
  await deleteCard(page, photoOnlyCard, true);

  const paginationPrefix = `Pagination fixture ${randomUUID()}`;
  const paginationRows = expectSuccess(await request(secretKey, "/rest/v1/posts", "POST",
    Array.from({ length: 21 }, (_, index) => ({
      author_id: user.id,
      content: `${paginationPrefix} ${index}`,
    }))), "Create pagination fixtures");
  assert.equal(paginationRows.length, 21);
  await page.reload();
  await page.waitForLoadState("networkidle");
  const paginationCards = page.locator("article").filter({ hasText: paginationPrefix });
  await expect(paginationCards).toHaveCount(20);
  await page.getByRole("button", { name: "Carica altri", exact: true }).click();
  await expect(paginationCards).toHaveCount(21);
  const paginatedContent = await paginationCards.locator("p.whitespace-pre-wrap").allTextContents();
  assert.equal(new Set(paginatedContent).size, 21, "Paging must not duplicate posts");

  const foreignContent = `Foreign role fixture ${randomUUID()}`;
  const foreignPost = expectSuccess(await request(secretKey, "/rest/v1/posts", "POST", {
    author_id: otherMember.id,
    content: foreignContent,
    link_url: "https://example.com/hostile-metadata",
    link_title: '<img src=x onerror="alert(1)">',
    link_description: '<svg onload="alert(1)">',
    link_image_url: "javascript:alert(1)",
  }), "Create another member's post")[0];
  await page.reload();
  await page.waitForLoadState("networkidle");
  const foreignCard = page.locator("article").filter({
    hasText: foreignContent,
  });
  await expect(foreignCard).toContainText("Other Feed Member");
  await expect(foreignCard).toContainText('<img src=x onerror="alert(1)">');
  assert.equal(await foreignCard.locator('img[src="x"], img[src^="javascript:"]').count(), 0,
    "Untrusted metadata must not become executable markup or an unsafe image URL");
  await expect(foreignCard.locator('a[target="_blank"]'))
    .toHaveAttribute("rel", "noopener noreferrer");
  assert.equal(await foreignCard.getByRole("button", { name: "Azioni", exact: true }).count(), 0,
    "A different member must not see post mutation actions");

  stage = "internal link preview";
  const internalNote = expectSuccess(await request(secretKey, "/rest/v1/notes", "POST", {
    author_id: user.id,
    title: "Verbale riunione di quartiere",
    content: "Contenuto del verbale interno.",
  }), "Create internal note fixture")[0];
  const internalContent = `Riepilogo: ${base.origin}/notes/${internalNote.id}`;
  const composerToggle = page.getByRole("button", { name: "Nuovo post", exact: true });
  await composerToggle.click();
  await expect(composerToggle).toHaveAttribute("aria-expanded", "true");
  await content.fill(internalContent);
  await expect(previewCard.getByText("Verbale riunione di quartiere", { exact: true })).toBeVisible({ timeout: 10000 });
  await expect(previewCard.getByText("Appunti · di Feed UI Member", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pubblica", exact: true }).click();
  const internalCard = page.locator("article").filter({ hasText: internalContent });
  await expect(internalCard.getByText("Verbale riunione di quartiere", { exact: true })).toBeVisible();
  await expect(internalCard.getByText("Appunti · di Feed UI Member", { exact: true })).toBeVisible();
  await expect(internalCard.locator(`a[href="/notes/${internalNote.id}"]`)).toHaveCount(1);
  assert.equal(await internalCard.locator('a[target="_blank"]').count(), 0,
    "An internal preview must navigate inside the app");
  await deleteCard(page, internalCard, true);

  const adminContext = await browser.newContext({ viewport: { width: 320, height: 760 } });
  const adminPage = await adminContext.newPage();
  const adminPageErrors = [];
  adminPage.on("pageerror", (error) => adminPageErrors.push(error));
  await login(adminPage, admin);
  await adminPage.waitForLoadState("networkidle");
  await adminPage.getByRole("button", { name: "Menu amministrazione" }).click();
  await expect(adminPage.getByRole("link", { name: "Pulizia post" })).toBeVisible();
  await adminPage.getByRole("button", { name: "Chiudi menu amministrazione" }).click();
  const adminForeignCard = adminPage.locator("article").filter({
    hasText: foreignContent,
  });
  await expect(adminForeignCard).toContainText("Other Feed Member");
  await expect(adminForeignCard.getByRole("button", { name: "Azioni", exact: true })).toHaveCount(1);
  await adminForeignCard.getByRole("button", { name: "Azioni", exact: true }).click();
  await expect(adminForeignCard.getByRole("menuitem", { name: "Modifica", exact: true }))
    .toHaveCount(0);
  await adminForeignCard.getByRole("button", { name: "Azioni", exact: true }).click();
  await deleteCard(adminPage, adminForeignCard, true);
  const foreignRows = expectSuccess(await request(
    secretKey,
    `/rest/v1/posts?id=eq.${foreignPost.id}&select=id`,
  ), "Verify admin deletion");
  assert.deepEqual(foreignRows, []);
  await noOverflow(adminPage);
  assert.deepEqual(adminPageErrors, [], "Admin feed interactions must not raise browser errors");

  await noOverflow(page);
  assert.deepEqual(pageErrors, [], "The feed interactions must not raise browser errors");
  console.log("Feed UI: combinations, retry/media cleanup, safe metadata, author/admin actions, lightbox, paging and 320px layout verified.");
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
    const response = await fetch(new URL("/storage/v1/object/post-images", url), {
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
