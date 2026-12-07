# Design

## Context

L'applicazione attuale è costruita con **Next.js 16.4.6** (App Router), **React 19.3.1**, **Tailwind CSS v4** (`@tailwindcss/postcss`, `@import "tailwindcss";` in `app/globals.css`) e configurazione PWA (manifest + Service Worker `public/sw.js` + Web Push).
I componenti di presentazione usano classi utilità statiche chiare (`bg-slate-50`, `bg-white`, `bg-slate-900`) senza un sistema di token o Dark mode, `SiteHeader` rende in flusso lineare avatar, badge ruolo, link impostazioni, logout e link admin (`w-full`), `app/layout.tsx` non imposta `viewportFit: "cover"` né gestisce `safe-area-inset-*`, e le eliminazioni usano `window.confirm()`. Inoltre la suite di test UI (`scripts/*-ui.mjs`) e i test unitari (`lib/profile-themes.test.ts`, `app/pages.test.ts`) verificano selettori accessibili specifici, assenza di overflow orizzontale a `320x720` e classi esatte della mappa `PROFILE_THEME_CLASSES`.

## Goals / Non-Goals

**Goals:**
- Introdurre un design system coerente con supporto nativo **Light / Dark / System** senza sfarfallio al caricamento (FOUC), token semantici CSS/Tailwind v4, tipografia `next/font` (`Plus_Jakarta_Sans`) e icone vettoriali (`lucide-react`).
- Offrire un'esperienza **Web desktop + Mobile PWA native-like** su iOS 16.4+ e Android tramite shell unificata (`AppShell`), Bottom Navigation Bar mobile, Top Bar sticky desktop, `viewportFit: "cover"`, `safe-area-inset-*` e `themeColor` dinamico.
- Mantenere subito visibile il feed sopra la piega grazie a un composer compatto espandibile (`ComposerTabs`) che conserva le bozze.
- Uniformare `PostCard` e `PollCard`, aggiungere feedback visivo netto sulle opzioni dei sondaggi, proteggere il lightbox foto dalle safe-area e sostituire `window.confirm()` con un dialogo in-app accessibile (`ConfirmDialog`).
- Garantire piena compatibilità a 320 CSS pixel, accessibilità da tastiera/screen reader (WCAG AA) e aggiornamento coerente della suite di test.

**Non-Goals:**
- Nessuna modifica a database, migration SQL, policy RLS, Server Actions o contratti di errore/esito.
- Nessuna aggiunta di librerie UI pesanti o componenti con runtime CSS-in-JS.
- Nessuna nuova feature di prodotto (niente commenti, reazioni, messaggistica o ricerca testuale).

## Decisions

### 1. Sistema di token e Light/Dark Mode senza FOUC (`Tailwind v4` + script inline)
- **Scelta**: Dichiarare `@custom-variant dark (&:where(.dark, .dark *));` in `app/globals.css` e definire variabili CSS semantiche (`--bg-app`, `--bg-surface`, `--bg-surface-muted`, `--border-subtle`, `--text-primary`, `--text-secondary`, `--accent`, `--accent-fg`, `--danger`, `--danger-fg`) per `:root` e `.dark`, esposte a Tailwind tramite `@theme inline`.
- **Persistenza e anti-FOUC**: `localStorage["sdc:theme"]` accetta `"system" | "light" | "dark"` (default `"system"`). Uno script sincrono inline nel `<head>` di `app/layout.tsx` legge `localStorage["sdc:theme"]` e `window.matchMedia("(prefers-color-scheme: dark)")`, applica o rimuove la classe `.dark` su `<html>` (`suppressHydrationWarning`) e aggiorna `<meta name="theme-color">` prima del primo paint.
- **Helper client (`lib/theme/client.ts`) + `ThemeToggle`**: espone lettura/scrittura della preferenza, ascolta `matchMedia("change")` quando la modalità è `"system"` e sincronizza `<meta name="theme-color">` (`#f8fafc` in chiaro, `#09090b` in scuro) e un evento locale per mantenere sincronizzati il toggle rapido nella Top Bar e il selettore in `/settings/profile`.
- **Alternativa scartata**: `next-themes` come dipendenza esterna oppure salvataggio su DB (`profiles`). Scartate per evitare una dipendenza extra, una migration DB non necessaria e chiamate server per una preferenza puramente visiva del dispositivo.

### 2. Tipografia e Iconografia
- **Scelta**: `Plus_Jakarta_Sans` da `next/font/google` in `app/layout.tsx` (subset `latin`, pesi `400`, `500`, `600`, `700`, `display: "swap"`, variabile `--font-sans`) e `lucide-react` per icone vettoriali compatte e tree-shakeable (navigazione, tema, azioni, condividi iOS, spunta opzioni, chiusura dialoghi).
- **Alternativa scartata**: Font di sistema puro o icone SVG inline scritte a mano in ogni componente. `next/font` garantisce resa uniforme tra iOS/Android/Windows senza layout shift, e `lucide-react` evita duplicazione di path SVG.

### 3. Shell Unificata Web + Mobile PWA (`AppShell`, `SiteHeader`, `MobileBottomNav`)
- **Scelta**: Estrarre un componente `AppShell` condiviso da `/`, `/u/[username]`, `/settings/profile` e dalle pagine `/admin/*` (`users`, `users/[id]/edit`, `polls`, `cleanup`). Le pagine admin, che oggi non renderizzano `SiteHeader`, riceveranno il profilo corrente da `requireAdmin()` e renderizzeranno `AppShell`.
- **Desktop (`md+`)**: Top Bar sticky (`backdrop-blur`, `border-b`) con:
  1. Brand `SdC Tessera` cliccabile verso `/`.
  2. Link primario `Feed` (`/`), menu `Admin` espandibile/popover con `"Gestione utenti"`, `"Gestione sondaggi"` e `"Pulizia post"` (solo se `profile.role === "admin"`).
  3. Toggle tema compatto (`Sistema / Chiaro / Scuro`), collegamento a `"Impostazioni profilo"` (`/settings/profile`), chip avatar+nome verso `/u/[username]` e `"Esci"`.
- **Mobile (`< md`)**:
  1. Top Bar compatta con `pt-[env(safe-area-inset-top)]`, brand verso `/`, toggle tema compatto e link rapido al proprio profilo / uscita.
  2. **Bottom Navigation Bar** fissa in basso (`pb-[env(safe-area-inset-bottom)]`, altezza utile ≥ 56px, voci con area cliccabile ≥ 44×44px):
     - `Feed` (`/`)
     - `Crea` (su `/` apre ed espande `ComposerTabs` portando il focus al campo attivo; dalle altre rotte naviga a `/?compose=post`)
     - `Profilo` (`/u/${profile.username}`)
     - `Impostazioni` (`/settings/profile`)
     - `Admin` (solo se `role === "admin"`, apre un sheet/drawer compatto con i link esatti `"Gestione utenti"`, `"Gestione sondaggi"`, `"Pulizia post"`, oppure su desktop è nel menu Admin).
- **Padding del contenuto**: `<main>` applica `pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-10` così l'ultima card o il pulsante "Carica altri" non vengano mai coperti dalla bottom bar.
- **PWA Chrome**: `viewport` esportato in `app/layout.tsx` con `viewportFit: "cover"` e array `themeColor` con `media` light/dark; `app/globals.css` imposta `overscroll-behavior-y: contain` in modalità standalone/mobile e `touch-action: manipulation` su pulsanti/link per rimuovere il ritardo al tap.

### 4. Composer Compatto ed Espandibile (`ComposerTabs`)
- **Scelta**: Di default su `/`, `ComposerTabs` mostra una barra compatta ("Condividi qualcosa con il gruppo…") con due pulsanti rapidi `"Nuovo post"` e `"Nuovo sondaggio"` (oppure l'apertura automatica se l'URL ha `?compose=post|poll`). Quando espanso, mostra lo switch `"Post"` / `"Sondaggio"` e un pulsante `"Chiudi"` / `"Riduci"` che nasconde il pannello senza smontare o resettare i campi (`hidden`), preservando bozze di testo, link, immagine e opzioni.
- **Alternativa scartata**: Modale a schermo intero per il composer. Scartata perché su desktop un pannello inline espandibile è più fluido e conserva naturalmente lo stato React senza rischi di perdita bozza alla chiusura accidentale.

### 5. Unificazione Card (`PostCard` & `PollCard`), Stato Selezione e Lightbox
- **Header comune**: Entrambe le card usano la medesima testata: `Avatar` cliccabile + nome cliccabile + `@username` + `time` relativo + eventuale menu `Azioni` (`ActionMenu` accessibile con chiusura al clic esterno/Escape) in alto a destra.
- **Stato selezione nei sondaggi (`PollCard`)**: Le opzioni selezionate/votate mostrano bordo accento (`border-accent`), sfondo morbido (`bg-accent/10`), testo evidenziato e icona di spunta (`Check`), oltre a `aria-pressed={selected}`. La barra percentuale usa gradazione ad alto contrasto distinta tra opzioni votate dall'utente e altre opzioni.
- **Lightbox foto (`PostCard`)**: Pulsante `"Chiudi"` ancorato con `top-[max(1rem,env(safe-area-inset-top))] right-4`; il clic/tocco sul backdrop esterno all'immagine chiude il lightbox mantenendo `Escape` e focus trap.

### 6. Dialogo di conferma accessibile (`ConfirmDialog`) al posto di `window.confirm()`
- **Scelta**: Nuovo componente client riutilizzabile `ConfirmDialog` (`role="alertdialog"`, `aria-modal="true"`, titolo, descrizione, pulsante `"Annulla"` e pulsante di conferma con variante `danger`, focus iniziale sicuro su `"Annulla"` o titolo, chiusura su `Escape` o backdrop, ripristino focus al trigger). Usato in `PostCard`, `PollCard`, `AdminPollsPanel` e `CleanupPanel`.
- **Alternativa scartata**: Mantenere `window.confirm()`. Scartata perché in modalità PWA standalone su iOS/Android produce finestre di sistema scollegate visivamente dall'app e spesso troncate su stringhe lunghe (es. `CleanupPanel`).

### 7. Temi Profilo in Light e Dark Mode (`lib/profile-themes.ts`)
- **Scelta**: Estendere `PROFILE_THEME_CLASSES` mantenendo i 6 nomi (`slate`, `indigo`, `emerald`, `rose`, `amber`, `violet`) e i 5 slot tipizzati (`banner`, `avatarRing`, `badge`, `button`, `swatch`), arricchendo gli slot con varianti `dark:` (es. `badge: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200"`, `avatarRing` con `ring-offset-surface` definito su `Avatar`).
- **Impatto su test esistenti**: `lib/profile-themes.test.ts` oggi verifica corrispondenze rigide senza prefissi `dark:`; andrà aggiornato per validare sia la forma light sia i token `dark:`.

## Risks / Trade-offs

- **[Rottura selettori nei test Playwright esistenti (`scripts/*-ui.mjs`)]** → Mitigation: I test attuali usano `viewport: { width: 320, height: 720 }`, si aspettano che il composer sia già espanso su `/` (`getByLabel("Testo")`, `getByLabel("Domanda")`), usano `page.once("dialog", ...)` per `window.confirm()`, e cercano i link admin/impostazioni visibili nella pagina (`getByRole("link", { name: "Gestione utenti" })`, ecc.). Durante l'implementazione:
  1. Aggiornare `scripts/feed-ui.mjs`, `scripts/polls-ui.mjs` e `scripts/cleanup-ui.mjs` per espandere il composer quando chiuso e confermare/annullare tramite il `ConfirmDialog` (`getByRole("alertdialog")`).
  2. In `scripts/auth-ui.mjs` e `scripts/polls-ui.mjs` a `320px`, garantire che i collegamenti Admin siano raggiungibili tramite il pannello/menu Admin mobile con nomi accessibili identici (o aprire il menu Admin prima del click nei test).
- **[Contrasto dei 6 temi profilo in Dark mode]** → Mitigation: Verificare contrasto ≥ 4.5:1 per tutti i `badge` e `button` in `PROFILE_THEME_CLASSES` su sfondo scuro (`#09090b` / `#18181b`), evitando sfondi chiari con testo chiaro.
- **[Mocking in `app/pages.test.ts`]** → Mitigation: Poiché le pagine admin adotteranno `AppShell`, aggiornare i mock e le fixture in `app/pages.test.ts` affinché `requireAdmin()` restituisca un profilo valido o i test continuino a verificare redirect e stato autorizzazione senza errori.
- **[Input zoom su iOS Safari]** → Mitigation: Mantenere `font-size: 16px` (`text-base`) su tutti gli `<input>`, `<textarea>` e `<select>` in `.field` così iOS Safari non effettua auto-zoom inattesi al focus.

## Migration Plan

1. Nessuna migration database o variabile d'ambiente richiesta; distribuzione atomica tramite normale build Next.js.
2. Eventuale rollback completamente reversibile lato frontend senza impatto sui dati persistenti.
