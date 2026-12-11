import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {
  url, publicKey, secretKey, createTestUser, cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const base = new URL(process.env.LOCAL_TEST_URL || "http://localhost:3000");
assert.ok(["127.0.0.1", "localhost"].includes(base.hostname),
  "UI tests must run only against a local server");
const createdIds = [];
const createdPollIds = [];
let browser;
let primaryError;

async function logout(page) {
  await page.goto(new URL("/", base).href);
  await page.getByRole("button", { name: "Esci" }).click();
  await page.waitForURL(new URL("/login", base).href);
}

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

async function tokenFor(identity) {
  const client = createClient(url, publicKey);
  const { data, error } = await client.auth.signInWithPassword({
    email: identity.email,
    password: identity.password,
  });
  assert.ok(!error && data.session, "Temporary test login failed");
  return data.session.access_token;
}

async function openActions(card, actionLabel) {
  const action = card.getByRole("menuitem", { name: actionLabel });
  if (await action.isVisible().catch(() => false)) return action;
  await card.getByRole("button", { name: "Azioni", exact: true }).click();
  await action.waitFor();
  return action;
}

try {
  const adminUser = await createTestUser("admin", createdIds, "Polls UI admin");
  const authorUser = await createTestUser("user", createdIds, "Polls UI author");
  const voterUser = await createTestUser("user", createdIds, "Polls UI voter");
  const admin = { email: adminUser.email, password: adminUser.password };
  const author = { email: authorUser.email, password: authorUser.password };
  const voter = { email: voterUser.email, password: voterUser.password };

  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 320, height: 760 },
    timezoneId: "Europe/Rome",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  expect.configure({ timeout: 15000 });

  // The author publishes a poll from the dedicated /polls tab
  await login(page, author);
  await page.getByRole("link", { name: "Sondaggi", exact: true }).click();
  await page.waitForURL(new URL("/polls", base).href);
  await expect(page.getByRole("heading", { name: "Sondaggi", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Nuovo sondaggio" }).click();
  await page.getByLabel("Domanda").fill("Dove facciamo la cena di Natale?");
  const pollDescInput = page.getByLabel("Descrizione (facoltativa)");
  const initialPollDescBox = await pollDescInput.boundingBox();
  await pollDescInput.fill("Riga 1\nRiga 2\nRiga 3\nRiga 4\nRiga 5\nRiga 6");
  const expandedPollDescBox = await pollDescInput.boundingBox();
  assert.ok(
    expandedPollDescBox && initialPollDescBox && expandedPollDescBox.height > initialPollDescBox.height,
    "Poll description textarea must auto-expand on multiline text",
  );
  await pollDescInput.fill("");
  const resetPollDescBox = await pollDescInput.boundingBox();
  assert.ok(
    resetPollDescBox && expandedPollDescBox && resetPollDescBox.height < expandedPollDescBox.height,
    "Poll description textarea must shrink back when cleared",
  );
  await page.getByLabel("Opzione 1", { exact: true }).fill("Trattoria");
  await page.getByLabel("Opzione 2", { exact: true }).fill("Pizzeria");
  await page.getByRole("button", { name: "Aggiungi opzione" }).click();
  await page.getByLabel("Opzione 3", { exact: true }).fill("A casa");
  await page.getByRole("button", { name: "Rimuovi opzione 3" }).click();
  await page.getByRole("button", { name: "Pubblica sondaggio" }).click();
  await page.getByText("Sondaggio pubblicato.").waitFor();

  const card = page.locator("article").filter({ hasText: "Dove facciamo la cena di Natale?" });
  await card.getByText("Aperto").waitFor();

  // Separate tabs keep posts on / and polls on /polls, and legacy ?filter=poll redirects
  await page.getByRole("link", { name: "Post", exact: true }).click();
  await page.waitForURL(new URL("/", base).href);
  await expect(page.getByRole("heading", { name: "Post", exact: true })).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.goto(new URL("/?filter=poll", base).href);
  await page.waitForURL(new URL("/polls", base).href);
  await card.waitFor();

  // The poll draft survives collapsing and reopening the composer
  await page.getByRole("button", { name: "Nuovo sondaggio" }).click();
  await page.getByLabel("Domanda").fill("Bozza sondaggio conservata");
  await page.getByRole("button", { name: "Riduci" }).click();
  await page.getByRole("button", { name: "Nuovo sondaggio" }).click();
  await expect(page.getByLabel("Domanda")).toHaveValue("Bozza sondaggio conservata");

  // A member votes, changes and withdraws the single choice ballot
  await logout(page);
  await login(page, voter);
  await page.getByRole("link", { name: "Sondaggi", exact: true }).click();
  await page.waitForURL(new URL("/polls", base).href);
  let releaseSingleVote;
  const singleVoteDelayed = new Promise((resolve) => {
    releaseSingleVote = resolve;
  });
  let singleIntercepted = false;
  await page.route("**/polls", async (route) => {
    const request = route.request();
    if (!singleIntercepted && request.method() === "POST" && request.headers()["next-action"]) {
      singleIntercepted = true;
      await singleVoteDelayed;
    }
    await route.continue();
  });
  await card.getByRole("button", { name: "Trattoria" }).click();
  await expect(card).toHaveAttribute("aria-busy", "true");
  await expect(card.getByText("Registrazione voto...")).toBeVisible();
  await expect(card.getByRole("button", { name: "Trattoria" })).toBeDisabled();
  await expect(card.getByRole("button", { name: "Pizzeria" })).toBeDisabled();
  releaseSingleVote();
  await card.getByText("Voto registrato.").waitFor();
  await page.unroute("**/polls");
  await expect(card.getByRole("button", { name: "Trattoria" })).toBeEnabled();
  await expect(card.getByRole("button", { name: "Pizzeria" })).toBeEnabled();
  await card.getByText("1 voto (100%)").waitFor();
  await card.getByText("Vedi votanti (1)").click();
  await card.getByRole("link", { name: "Polls UI voter" }).waitFor();

  await card.getByRole("button", { name: "Pizzeria" }).click();
  await card.getByText("1 voto (100%)").waitFor();
  await card.getByRole("button", { name: "Pizzeria" }).click();
  await card.getByText("Voto ritirato.").waitFor();
  await card.getByText("0 voti (0%)").first().waitFor();

  // An expired poll refuses votes and switches to the closed state
  const authorToken = await tokenFor(author);
  const expiredPoll = (await fetch(new URL("/rest/v1/rpc/create_poll_with_options", url), {
    method: "POST",
    headers: {
      apikey: publicKey, Authorization: `Bearer ${authorToken}`, "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_question: "Sondaggio gia scaduto?", p_description: null, p_allow_multiple: false,
      p_closes_at: null, p_options: ["Si", "No"],
    }),
  }).then((response) => response.json()));
  createdPollIds.push(expiredPoll);

  const expiredCard = page.locator("article").filter({ hasText: "Sondaggio gia scaduto?" });
  await page.reload();
  await expiredCard.getByText("Aperto").waitFor();
  await fetch(new URL(`/rest/v1/polls?id=eq.${expiredPoll}`, url), {
    method: "PATCH",
    headers: {
      apikey: publicKey, Authorization: `Bearer ${authorToken}`, "Content-Type": "application/json",
    },
    body: JSON.stringify({ closes_at: new Date(Date.now() - 3600 * 1000).toISOString() }),
  });
  await expiredCard.getByRole("button", { name: "Si", exact: true }).click();
  await expiredCard.getByText("Il sondaggio e chiuso o scaduto.").waitFor();
  await expiredCard.getByText("Chiuso").first().waitFor();

  // The author edits the poll from the card
  await logout(page);
  await login(page, author);
  await page.getByRole("link", { name: "Sondaggi", exact: true }).click();
  await page.waitForURL(new URL("/polls", base).href);
  await (await openActions(card, "Modifica")).click();
  await card.getByLabel("Domanda").fill("Dove facciamo la cena di Natale? Edizione 2027");
  await card.getByRole("button", { name: "Salva modifiche" }).click();
  await card.getByText("Modifiche salvate.").waitFor();

  // Close and reopen from the card
  await (await openActions(card, "Chiudi sondaggio")).click();
  await card.getByText("Chiuso").first().waitFor();
  await card.getByText("Sondaggio chiuso.").waitFor();
  await (await openActions(card, "Riapri sondaggio")).click();
  await card.getByText("Sondaggio riaperto.").waitFor();
  await card.getByText("Aperto").first().waitFor();

  // A multi choice ballot with save and withdraw
  const multiPoll = (await fetch(new URL("/rest/v1/rpc/create_poll_with_options", url), {
    method: "POST",
    headers: {
      apikey: publicKey, Authorization: `Bearer ${authorToken}`, "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_question: "Quali giochi portiamo?", p_description: null, p_allow_multiple: true,
      p_closes_at: null, p_options: ["Carte", "Dadi", "Indovinelle"],
    }),
  }).then((response) => response.json()));
  createdPollIds.push(multiPoll);
  await page.reload();
  const multiCard = page.locator("article").filter({ hasText: "Quali giochi portiamo?" });
  await multiCard.getByText("Scelta multipla").waitFor();
  await multiCard.getByRole("button", { name: "Carte" }).click();
  await multiCard.getByRole("button", { name: "Dadi" }).click();
  let releaseMultiVote;
  const multiVoteDelayed = new Promise((resolve) => {
    releaseMultiVote = resolve;
  });
  let multiIntercepted = false;
  await page.route("**/polls", async (route) => {
    const request = route.request();
    if (!multiIntercepted && request.method() === "POST" && request.headers()["next-action"]) {
      multiIntercepted = true;
      await multiVoteDelayed;
    }
    await route.continue();
  });
  await multiCard.getByRole("button", { name: "Salva voto" }).click();
  await expect(multiCard).toHaveAttribute("aria-busy", "true");
  await expect(multiCard.getByRole("button", { name: "Salvataggio..." })).toBeDisabled();
  await expect(multiCard.getByRole("button", { name: "Carte" })).toBeDisabled();
  await expect(multiCard.getByRole("button", { name: "Dadi" })).toBeDisabled();
  await expect(multiCard.getByRole("button", { name: "Indovinelle" })).toBeDisabled();
  releaseMultiVote();
  await multiCard.getByText("Voto registrato.").waitFor();
  await page.unroute("**/polls");
  await expect(multiCard.getByRole("button", { name: "Carte" })).toBeEnabled();
  await multiCard.getByText("1 voto (50%)").first().waitFor();

  await noOverflow(page);

  // Admin quick actions on /admin/polls
  await logout(page);
  await login(page, admin);
  await page.getByRole("button", { name: "Menu amministrazione" }).click();
  await page.getByRole("link", { name: "Gestione sondaggi" }).click();
  await page.waitForURL(new URL("/admin/polls", base).href);
  const dinnerRow = () => page.locator("li").filter({ hasText: "Edizione 2027" });
  const multiRow = () => page.locator("li").filter({ hasText: "Quali giochi portiamo?" });
  await expect(dinnerRow()).toBeVisible();

  const adminRow = dinnerRow();
  await adminRow.getByRole("button", { name: "Chiudi sondaggio" }).click();
  await adminRow.getByRole("button", { name: "Riapri sondaggio" }).waitFor();
  await adminRow.getByRole("button", { name: "Riapri sondaggio" }).click();
  await adminRow.getByRole("button", { name: "Chiudi sondaggio" }).waitFor();

  const expiredRow = page.locator("li").filter({ hasText: "Sondaggio gia scaduto?" });
  await page.getByRole("link", { name: "Chiusi", exact: true }).click();
  await page.waitForURL(new URL("/admin/polls?stato=closed", base).href);
  await expect(expiredRow).toBeVisible({ timeout: 15000 });
  await expect(dinnerRow()).toHaveCount(0, { timeout: 15000 });
  await expect(multiRow()).toHaveCount(0, { timeout: 15000 });

  await page.getByRole("link", { name: "Aperti", exact: true }).click();
  await page.waitForURL(new URL("/admin/polls?stato=open", base).href);
  await expect(dinnerRow()).toBeVisible({ timeout: 15000 });
  await expect(multiRow()).toBeVisible({ timeout: 15000 });
  await expect(expiredRow).toHaveCount(0, { timeout: 15000 });

  await page.getByRole("link", { name: "Tutti", exact: true }).click();
  await page.waitForURL(new URL("/admin/polls", base).href);
  await expiredRow.getByRole("button", { name: "Elimina" }).click();
  const confirmDialog = page.getByRole("alertdialog");
  await expect(confirmDialog).toBeVisible();
  await confirmDialog.getByRole("button", { name: "Elimina", exact: true }).click();
  await expect(expiredRow).toHaveCount(0, { timeout: 15000 });

  // Members see no admin link and the guarded page redirects home
  await logout(page);
  await login(page, voter);
  await expect(page.getByRole("button", { name: "Menu amministrazione" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Gestione sondaggi" })).toHaveCount(0);
  await page.goto(new URL("/admin/polls", base).href);
  await page.waitForURL(new URL("/", base).href);
  await expect(page.getByRole("heading", { name: "Post", exact: true })).toBeVisible();

  await noOverflow(page);
  await browser.close();
  browser = undefined;
} catch (error) {
  primaryError = error;
} finally {
  if (browser) {
    await browser.close().catch(() => {});
    browser = undefined;
  }
  for (const pollId of createdPollIds) {
    try {
      const response = await fetch(new URL(`/rest/v1/polls?id=eq.${pollId}`, url), {
        method: "DELETE",
        headers: { apikey: secretKey, Authorization: `Bearer ${secretKey}` },
      });
      assert.ok(response.ok, `Cleanup of poll ${pollId} failed with HTTP ${response.status}`);
    } catch (cleanupError) {
      console.error(cleanupError);
    }
  }
  const cleanupErrors = await cleanupTestUsers(createdIds);
  if (primaryError || cleanupErrors.length) {
    for (const error of [primaryError, ...cleanupErrors].filter(Boolean)) console.error(error);
    process.exitCode = 1;
  } else {
    console.log("polls-ui: verifiche di interfaccia superate a 320 CSS pixel; fixture rimosse");
  }
  process.exit(process.exitCode ?? 0);
}
