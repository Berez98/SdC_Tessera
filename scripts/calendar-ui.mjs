import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import {
  secretKey,
  request,
  createTestUser,
  cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const base = new URL(process.env.LOCAL_TEST_URL || "http://localhost:3000");
assert.ok(
  ["127.0.0.1", "localhost"].includes(base.hostname),
  "UI tests must run only against a local server",
);

const createdUserIds = [];
const createdEventIds = [];
const createdPollIds = [];
let browser;
let primaryError;

function romeDateIso(offsetDays = 0) {
  const target = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(target);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "12";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

function futureDatetimeLocalValue(hoursAhead = 24) {
  const d = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

async function noOverflow(page) {
  const { scrollWidth, width } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    width: window.innerWidth,
  }));
  assert.ok(scrollWidth <= width, `Horizontal overflow (${scrollWidth} > ${width}) at ${page.url()}`);
}

async function login(page, identity) {
  await page.goto(new URL("/login", base).href);
  await page.getByLabel("Email", { exact: true }).fill(identity.email);
  await page.getByLabel("Password", { exact: true }).fill(identity.password);
  await page.getByRole("button", { name: "Accedi", exact: true }).click();
  await page.waitForURL(new URL("/", base).href);
}

async function logout(page, desktop = false) {
  if (desktop) {
    await page.locator("header button[aria-haspopup='menu']").click();
    await page.getByRole("menuitem", { name: "Esci" }).click();
  } else {
    await page.getByRole("button", { name: "Esci" }).click();
  }
  await page.waitForURL(new URL("/login", base).href);
}

try {
  const adminUser = await createTestUser("admin", createdUserIds, "Cal UI Admin");
  const memberUser = await createTestUser("user", createdUserIds, "Cal UI Member");
  const voterUser = await createTestUser("user", createdUserIds, "Cal UI Voter");

  browser = await chromium.launch();

  // 1. Mobile 320px Dark mode: branding, manifest, non-admin restrictions & event poll creation
  const mobileCtx = await browser.newContext({
    viewport: { width: 320, height: 760 },
    timezoneId: "Europe/Rome",
    colorScheme: "dark",
  });
  const page = await mobileCtx.newPage();
  page.setDefaultTimeout(15000);
  expect.configure({ timeout: 15000 });

  await page.goto(new URL("/login", base).href);
  await expect(page.getByRole("heading", { name: "Accedi a Riprendiamoci" })).toBeVisible();
  assert.equal(await page.title(), "Riprendiamoci");
  await noOverflow(page);

  const manifestRes = await page.request.get(new URL("/manifest.webmanifest", base).href);
  assert.equal(manifestRes.status(), 200);
  const manifestJson = await manifestRes.json();
  assert.equal(manifestJson.name, "Riprendiamoci");
  assert.equal(manifestJson.short_name, "Riprendiamoci");

  await login(page, memberUser);
  await expect(page.locator("header").getByText("Riprendiamoci")).toBeVisible();
  await noOverflow(page);

  // Navigate to Calendar as member
  await page.getByRole("link", { name: "Calendario", exact: true }).click();
  await page.waitForURL(new URL("/calendar", base).href);
  await expect(page.getByRole("heading", { name: "Calendario", exact: true })).toBeVisible();
  assert.equal(await page.getByRole("button", { name: "Nuovo evento" }).count(), 0);
  await noOverflow(page);

  // Member creates an event poll with 2 candidate dates (one with time, one without)
  const dateA = romeDateIso(2);
  const dateB = romeDateIso(3);
  const deadlineVal = futureDatetimeLocalValue(24);

  await page.getByRole("link", { name: "Sondaggi", exact: true }).click();
  await page.waitForURL(new URL("/polls", base).href);
  await page.getByRole("button", { name: "Nuovo sondaggio" }).click();
  await page.getByRole("radio", { name: "Sondaggio evento" }).click();
  await page.getByLabel("Nome evento").fill("Uscita UI Domenica");
  await page.getByLabel("Descrizione (facoltativa)").fill("Portare scarpe comode");
  await page.getByRole("radio", { name: "Smeraldo" }).click();
  await page.getByLabel("Data opzione 1").fill(dateA);
  await page.getByLabel("Orario opzione 1 (facoltativo)").fill("10:00");
  await page.getByLabel("Data opzione 2").fill(dateB);
  await page.getByLabel("Scadenza (obbligatoria)").fill(deadlineVal);
  await page.getByRole("button", { name: "Pubblica sondaggio" }).click();

  const pollCard = page.locator("article").filter({ hasText: "Uscita UI Domenica" }).first();
  await expect(pollCard).toBeVisible();
  await expect(pollCard.getByText("Sondaggio evento")).toBeVisible();
  await noOverflow(page);

  // Member votes for first option
  await pollCard.getByRole("button", { name: /10:00/ }).click();
  await pollCard.getByRole("button", { name: "Salva voto" }).click();
  await expect(pollCard.getByText("Voto registrato.")).toBeVisible();

  await logout(page);

  // Second voter also votes for first option
  await login(page, voterUser);
  await page.getByRole("link", { name: "Sondaggi", exact: true }).click();
  const voterCard = page.locator("article").filter({ hasText: "Uscita UI Domenica" }).first();
  await voterCard.getByRole("button", { name: /10:00/ }).click();
  await voterCard.getByRole("button", { name: "Salva voto" }).click();
  await expect(voterCard.getByText("Voto registrato.")).toBeVisible();
  await logout(page);

  // Author closes the event poll -> auto-creates calendar event with both voters
  await login(page, memberUser);
  await page.getByRole("link", { name: "Sondaggi", exact: true }).click();
  const authorCard = page.locator("article").filter({ hasText: "Uscita UI Domenica" }).first();
  await authorCard.getByRole("button", { name: "Azioni", exact: true }).click();
  await authorCard.getByRole("menuitem", { name: "Chiudi sondaggio" }).click();
  await expect(authorCard.getByText(/Evento inserito in calendario/)).toBeVisible();
  await authorCard.getByRole("link", { name: "Vedi nel calendario" }).click();
  await page.waitForURL(/\/calendar/);
  await expect(page.getByRole("heading", { name: "Uscita UI Domenica" })).toBeVisible();
  await expect(page.getByText("Utenti che hanno selezionato questa data (2)")).toBeVisible();
  await expect(page.getByRole("link", { name: "Cal UI Member" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Cal UI Voter" })).toBeVisible();
  await noOverflow(page);

  // 2. Tie event poll scenario: 1 vote on each option -> close -> tie_pending
  await page.getByRole("link", { name: "Sondaggi", exact: true }).click();
  await page.getByRole("button", { name: "Nuovo sondaggio" }).click();
  await page.getByRole("radio", { name: "Sondaggio evento" }).click();
  await page.getByLabel("Nome evento").fill("Cena UI Pareggio");
  await page.getByRole("radio", { name: "Ambra" }).click();
  await page.getByLabel("Data opzione 1").fill(romeDateIso(4));
  await page.getByLabel("Data opzione 2").fill(romeDateIso(5));
  await page.getByLabel("Scadenza (obbligatoria)").fill(deadlineVal);
  await page.getByRole("button", { name: "Pubblica sondaggio" }).click();

  const tieCardMember = page.locator("article").filter({ hasText: "Cena UI Pareggio" }).first();
  await tieCardMember.locator("ul button").nth(0).click();
  await tieCardMember.getByRole("button", { name: "Salva voto" }).click();
  await expect(tieCardMember.getByText("Voto registrato.")).toBeVisible();
  await logout(page);

  await login(page, voterUser);
  await page.getByRole("link", { name: "Sondaggi", exact: true }).click();
  const tieCardVoter = page.locator("article").filter({ hasText: "Cena UI Pareggio" }).first();
  await tieCardVoter.locator("ul button").nth(1).click();
  await tieCardVoter.getByRole("button", { name: "Salva voto" }).click();
  await expect(tieCardVoter.getByText("Voto registrato.")).toBeVisible();
  await logout(page);

  await login(page, memberUser);
  await page.getByRole("link", { name: "Sondaggi", exact: true }).click();
  const tieCardAuthor = page.locator("article").filter({ hasText: "Cena UI Pareggio" }).first();
  await tieCardAuthor.getByRole("button", { name: "Azioni", exact: true }).click();
  await tieCardAuthor.getByRole("menuitem", { name: "Chiudi sondaggio" }).click();
  await expect(tieCardAuthor.getByText(/in attesa della scelta di un amministratore/)).toBeVisible();
  assert.equal(await tieCardAuthor.getByRole("button", { name: "Conferma data nel calendario" }).count(), 0);
  await logout(page);

  // 3. Desktop Light mode as Admin: resolve tie + manual CRUD with colored circle + ConfirmDialog
  const desktopCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    timezoneId: "Europe/Rome",
    colorScheme: "light",
  });
  const dPage = await desktopCtx.newPage();
  dPage.setDefaultTimeout(15000);
  expect.configure({ timeout: 15000 });

  await login(dPage, adminUser);
  await dPage.getByRole("link", { name: "Calendario", exact: true }).click();
  await dPage.waitForURL(new URL("/calendar", base).href);

  // Resolve tie from the admin banner on /calendar
  const tieBanner = dPage.locator("section[aria-label='Pareggi sondaggi evento da risolvere']");
  await expect(tieBanner).toBeVisible();
  const tieBox = tieBanner.locator("div").filter({ hasText: "Cena UI Pareggio" }).first();
  await tieBox.getByRole("radio").nth(1).click();
  await tieBox.getByRole("button", { name: "Conferma data nel calendario" }).click();
  await expect(dPage.getByText("Evento inserito nel calendario.")).toBeVisible();

  // Admin creates a manual event today with rose circle, edits to violet, deletes with ConfirmDialog
  const todayIso = romeDateIso(0);
  await dPage.getByRole("button", { name: "Nuovo evento" }).click();
  await dPage.getByLabel("Nome evento").fill("Evento Manuale UI");
  await dPage.getByLabel("Data").fill(todayIso);
  await dPage.getByLabel("Orario (facoltativo)").fill("18:00");
  await dPage.getByLabel("Descrizione (facoltativa)").fill("Sala riunioni");
  await dPage.getByRole("radio", { name: "Rosa" }).click();
  await dPage.getByRole("button", { name: "Crea evento" }).click();

  await expect(dPage.getByRole("heading", { name: "Evento Manuale UI" })).toBeVisible();
  await expect(dPage.locator("[role='grid'] span.bg-rose-600").first()).toBeVisible();

  const manualCard = dPage.locator("li").filter({ hasText: "Evento Manuale UI" }).first();
  await manualCard.getByRole("button", { name: "Modifica" }).click();
  await dPage.getByLabel("Orario (facoltativo)").fill("20:15");
  await dPage.getByRole("radio", { name: "Viola" }).click();
  await dPage.getByRole("button", { name: "Salva modifiche" }).click();
  await expect(dPage.getByText("20:15", { exact: true })).toBeVisible();
  await expect(dPage.locator("[role='grid'] span.bg-violet-600").first()).toBeVisible();

  const updatedCard = dPage.locator("li").filter({ hasText: "Evento Manuale UI" }).first();
  await updatedCard.getByRole("button", { name: "Elimina" }).click();
  const dialog = dPage.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Elimina" }).click();
  await expect(dPage.getByText("Evento eliminato dal calendario.")).toBeVisible();
  await expect(dPage.getByRole("heading", { name: "Evento Manuale UI" })).toHaveCount(0);

  await logout(dPage, true);
  console.log("Calendar UI: branding, 320px dark/light, CRUD admin, cerchi colorati, sondaggi evento, votanti e spareggio verificati.");
} catch (error) {
  primaryError = error;
} finally {
  if (browser) await browser.close();

  // Clean up created events and polls belonging to our temporary users
  if (createdUserIds.length > 0) {
    const idFilter = `(${createdUserIds.join(",")})`;
    const eventsRes = await request(
      secretKey,
      `/rest/v1/calendar_events?created_by=in.${idFilter}&select=id`,
      "GET",
      undefined,
      secretKey,
    ).catch(() => null);
    if (eventsRes && eventsRes.status >= 200 && eventsRes.status < 300 && Array.isArray(eventsRes.data)) {
      for (const row of eventsRes.data) createdEventIds.push(row.id);
    }
    const pollsRes = await request(
      secretKey,
      `/rest/v1/polls?author_id=in.${idFilter}&select=id`,
      "GET",
      undefined,
      secretKey,
    ).catch(() => null);
    if (pollsRes && pollsRes.status >= 200 && pollsRes.status < 300 && Array.isArray(pollsRes.data)) {
      for (const row of pollsRes.data) createdPollIds.push(row.id);
    }
  }

  for (const evId of createdEventIds) {
    await request(secretKey, `/rest/v1/calendar_events?id=eq.${evId}`, "DELETE", undefined, secretKey).catch(() => {});
  }
  for (const pId of createdPollIds) {
    await request(secretKey, `/rest/v1/polls?id=eq.${pId}`, "DELETE", undefined, secretKey).catch(() => {});
  }

  const userCleanupErrors = await cleanupTestUsers(createdUserIds);
  if (primaryError || userCleanupErrors.length) {
    for (const err of [primaryError, ...userCleanupErrors].filter(Boolean)) {
      console.error(err);
    }
    process.exitCode = 1;
  }
}
