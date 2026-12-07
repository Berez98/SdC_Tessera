# Proposal

## Why

L'interfaccia attuale di **SdC Tessera** ha raggiunto la completezza funzionale (feed misto, sondaggi, profili personalizzabili, amministrazione e PWA installabile con notifiche Web Push), ma presenta ancora un aspetto grezzo da prototipo: usa quasi esclusivamente `slate-50`/`slate-900` senza font tipografico né icone vettoriali, un unico stile scuro `.button` condiviso tra azioni primarie e distruttive (`Elimina`), un `SiteHeader` che su mobile impila i link impostazioni/admin a tutta larghezza e manca di un collegamento al feed principale (`/`), card `PostCard` e `PollCard` disallineate nei rispettivi header e menu azioni, opzioni dei sondaggi senza indicatore visivo chiaro dello stato selezionato, un composer sempre espanso che spinge il feed sotto la prima schermata e pagine admin scollegate dalla navigazione comune. Sul piano mobile (PWA su iOS 16.4+ e Android) mancano `viewportFit: "cover"`, la gestione delle `safe-area-inset-*`, il tema scuro adattivo per status bar e contenuti, un lightbox sicuro rispetto alla notch/Dynamic Island e dialoghi di conferma in-app al posto di `window.confirm()`.

## What Changes

- **Design System & Tema Light/Dark**:
  - Tipografia dedicata tramite `next/font/google` (`Plus_Jakarta_Sans`), set di icone SVG leggere (`lucide-react`), token semantici Tailwind CSS v4 (`surface`, `surface-muted`, `border`, `foreground`, `muted`, `accent`, `danger`) e varianti pulsante/badge/input coerenti.
  - Supporto completo a **Light e Dark mode** (`Sistema` di default via `prefers-color-scheme`, con selettore manuale `Sistema / Chiaro / Scuro` persistito in `localStorage` e script inline anti-FOUC in `app/layout.tsx`).
  - Estensione dei 6 temi profilo in `lib/profile-themes.ts` (`slate`, `indigo`, `emerald`, `rose`, `amber`, `violet`) con classi compatibili con Light e Dark mode.
  - Nuovo componente accessibile `ConfirmDialog` (`role="alertdialog"`, focus trap, Escape e click su backdrop) al posto di `window.confirm()` nelle eliminazioni di post, sondaggi e pulizia batch.
- **Navigazione Web + Mobile PWA (iOS & Android)**:
  - Nuova shell autenticata unificata (`AppShell` con `SiteHeader` + `MobileBottomNav`) usata da `/`, `/u/[username]`, `/settings/profile` e dalle rotte `/admin/*`.
  - **Desktop/Web (`md+`)**: Top Bar sticky compatta con brand/logo cliccabile verso `/`, voci di navigazione principali, menu dedicato alle sezioni Admin (solo `role === 'admin'`), toggle rapido tema e identità utente cliccabile.
  - **Mobile (`< md`, iOS 16.4+ & Android)**: Top Bar compatta safe-area-aware (`env(safe-area-inset-top)`) + **Bottom Navigation Bar** fissa (`env(safe-area-inset-bottom)`) con target touch ≥ 44×44px per Feed, Crea, Profilo, Impostazioni e Admin (per admin), oltre a `viewportFit: "cover"`, `themeColor` adattivo chiaro/scuro e `overscroll-behavior` nativo.
  - Restyling della pagina `/login` con card centrata, identità SdC Tessera e gestione ottimizzata degli input su mobile.
- **Feed, Composer espandibile e Card unificate**:
  - `ComposerTabs` compatto/collassabile in cima al feed (pulsante/barra rapida "Condividi con il gruppo" con accesso diretto a `Post` o `Sondaggio`) per rendere subito visibili i contenuti sopra la piega su mobile e desktop, preservando le bozze nel passaggio tra Post e Sondaggio.
  - `FeedFilterBar` con stile segmented control accessibile e `InstallPwaBanner` ridisegnato con guida visiva dedicata per iOS (icona Condividi) e pulsante di installazione immediata per Android/desktop.
  - Unificazione grafica di `PostCard` e `PollCard`: header autore coerente (avatar/iniziali cliccabili + display name + `@username` + timestamp relativo + menu contestuale `Azioni` in alto a destra), anteprima link migliorata, opzioni sondaggio con stato selezionato evidente (bordo/sfondo accento + icona spunta), barre percentuali rifinite per Light/Dark e lightbox immagine safe-area-aware chiudibile anche toccando lo sfondo.
- **Profilo, Impostazioni e Pagine Admin**:
  - Card intestazione profilo su `/u/[username]` unificata con sovrapposizione pulita di avatar e banner in entrambi i temi.
  - `/settings/profile` organizzata in card distinte per Dati profilo, Aspetto dell'app (`Sistema / Chiaro / Scuro`) e Notifiche push.
  - Restyling completo di `/admin/users`, `/admin/users/[id]/edit`, `/admin/polls` e `/admin/cleanup` allineato al nuovo design system e alla shell comune.
- **Allineamento test**: aggiornamento dei test UI Playwright (`scripts/*-ui.mjs`) e dei test unitari (`app/pages.test.ts`, `lib/profile-themes.test.ts`) ai nuovi controlli accessibili (espansione composer e `ConfirmDialog`) mantenendo copertura a 320 CSS pixel e zero overflow orizzontale.
- **Fuori scope**: nessuna modifica a schema database, migration SQL, policy RLS, Server Actions, endpoint API, autenticazione o nuove feature funzionali (niente chat, commenti, reazioni o feed algoritmico).

## Capabilities

### New Capabilities

- `design-system-and-theme`: Tipografia (`next/font`), libreria icone SVG, token semantici CSS/Tailwind v4 per Light e Dark mode con preferenza `Sistema / Chiaro / Scuro` priva di FOUC, varianti semantiche di pulsanti/badge/input/card, palette temi profilo compatibili con Light/Dark e dialogo di conferma accessibile (`ConfirmDialog`) al posto di `window.confirm()`.
- `responsive-navigation-and-pwa-chrome`: Shell di navigazione responsiva unificata tra tutte le viste autenticate (Top Bar sticky su desktop; Top Bar compatta + Bottom Navigation Bar fissa su mobile con supporto iOS/Android `viewportFit: "cover"`, `safe-area-inset-*`, `themeColor` chiaro/scuro e assenza di overflow orizzontale fino a 320px) e layout rinnovato per `/login`.

### Modified Capabilities

- `mixed-feed`: Il composer della home diventa compatto ed espandibile (con ingresso rapido a Post e Sondaggio e conservazione delle bozze), la barra filtri adotta stile segmented control, il banner di installazione PWA migliora la guida visiva iOS/Android, e la `PostCard` unifica header, menu azioni, conferma eliminazione accessibile e lightbox safe-area chiudibile anche dallo sfondo.
- `group-polls`: La `PollCard` allinea header, menu azioni contestuale e conferma eliminazione accessibile allo stesso pattern della `PostCard`, rende visivamente distinto lo stato selezionato/votato delle opzioni e aggiorna le barre percentuali per Light e Dark mode.
- `user-profiles`: La pagina profilo `/u/[username]` adotta la card intestazione unificata compatibile Light/Dark; `/settings/profile` integra il selettore del tema dell'app (`Sistema / Chiaro / Scuro`) accanto a profilo e notifiche; i sei temi profilo supportano correttamente superfici chiare e scure.
- `admin-poll-management`: Le viste di amministrazione (`/admin/polls`, `/admin/users`, `/admin/users/[id]/edit`, `/admin/cleanup`) condividono la shell di navigazione principale (con collegamento rapido da menu desktop e tab Admin mobile), adottano il nuovo design system per liste, filtri e badge e sostituiscono `window.confirm()` con `ConfirmDialog`.

## Impact

- **Dipendenze**: aggiunta di `lucide-react` in `package.json`.
- **Stili e layout radice**: `app/globals.css`, `app/layout.tsx`, `app/manifest.ts`, `lib/profile-themes.ts`.
- **Nuovi moduli/componenti UI**: helper tema client (`lib/theme/client.ts` o analogo), `app/components/theme-toggle.tsx`, `app/components/confirm-dialog.tsx`, `app/components/app-shell.tsx` (e `mobile-bottom-nav.tsx`).
- **Componenti e pagine esistenti modificati**: `app/components/site-header.tsx`, `app/components/composer-tabs.tsx`, `app/components/post-composer.tsx`, `app/components/poll-composer.tsx`, `app/components/feed-filter-bar.tsx`, `app/components/feed-list.tsx`, `app/components/post-card.tsx`, `app/components/poll-card.tsx`, `app/components/poll-edit-form.tsx`, `app/components/install-pwa-banner.tsx`, `app/components/profile-settings-form.tsx`, `app/components/theme-selector.tsx`, `app/components/avatar-uploader.tsx`, `app/components/avatar.tsx`, `app/components/notification-settings.tsx`, `app/components/auth-forms.tsx`, `app/components/admin-polls-panel.tsx`, `app/components/admin-user-edit-form.tsx`, `app/components/cleanup-panel.tsx`, più le pagine `app/page.tsx`, `app/login/page.tsx`, `app/u/[username]/page.tsx`, `app/settings/profile/page.tsx`, `app/admin/users/page.tsx`, `app/admin/users/[id]/edit/page.tsx`, `app/admin/polls/page.tsx`, `app/admin/cleanup/page.tsx`.
- **Test**: `lib/profile-themes.test.ts`, `app/pages.test.ts`, `scripts/auth-ui.mjs`, `scripts/feed-ui.mjs`, `scripts/polls-ui.mjs`, `scripts/profile-ui.mjs`, `scripts/cleanup-ui.mjs`, `scripts/push-ui.mjs`.
- **Invariati**: database PostgreSQL/Supabase, migration, policy RLS, bucket Storage, Service Worker (`public/sw.js`), Server Actions e relative firme/esiti.
