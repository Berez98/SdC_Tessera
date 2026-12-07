# Tasks

## 1. Dipendenze, Design Tokens, Tipografia e Sistema Light/Dark

- [x] 1.1 Aggiungere `lucide-react` in `package.json` e verificare che `npm install` e `npm run typecheck` completino senza errori.
- [x] 1.2 Configurare i token semantici Light/Dark (`@custom-variant dark`, `:root`, `.dark`, `@theme inline`), le varianti `.field`, `.button`, `.button-secondary`, `.button-ghost`, `.button-danger`, `.card`, `.badge`, `overscroll-behavior-y: contain` e `touch-action: manipulation` in `app/globals.css`, verificando con `npm run build` che il CSS si compili senza errori.
- [x] 1.3 Aggiornare `app/layout.tsx` con `Plus_Jakarta_Sans` (`next/font/google`), `viewportFit: "cover"`, `themeColor` per Light e Dark mode, `suppressHydrationWarning` su `<html>` e script sincrono anti-FOUC nel `<head>`, e allineare `app/manifest.ts`; verificare su browser che non ci siano flash chiari in modalità scura al reload.
- [x] 1.4 Creare `lib/theme/client.ts` e il componente `app/components/theme-toggle.tsx` (`Sistema`, `Chiaro`, `Scuro` con sincronizzazione `localStorage["sdc:theme"]`, classe `.dark` e `<meta name="theme-color">`), verificando con test unitario Node dedicato la logica di lettura/fallback/persistenza della preferenza tema.
- [x] 1.5 Estendere `lib/profile-themes.ts` con classi compatibili con Light e Dark mode per tutti i 6 temi (`slate`, `indigo`, `emerald`, `rose`, `amber`, `violet`) e aggiornare `lib/profile-themes.test.ts`; verificare che `npm run test:profile` e `npm run build` passino.

## 2. Primitivi UI Riutilizzabili e Conferme Accessibili

- [x] 2.1 Implementare `app/components/confirm-dialog.tsx` (`role="alertdialog"`, `aria-modal="true"`, focus management, chiusura con `Escape` e clic su backdrop, variante distruttiva per conferma) e verificare navigazione da tastiera e ripristino del focus al trigger.
- [x] 2.2 Implementare un componente `app/components/action-menu.tsx` accessibile (bottone trigger con icona, apertura/chiusura con `Escape` e clic esterno, slot azioni con variante distruttiva) e aggiornare `app/components/avatar.tsx` affinché `ring-offset` usi il colore della superficie corrente in Light e Dark mode.

## 3. Navigazione Unificata Web + Mobile PWA

- [x] 3.1 Creare `app/components/mobile-bottom-nav.tsx` (barra inferiore fissa `< md` con `env(safe-area-inset-bottom)`, target ≥ 44×44px per `Feed`, `Crea`, `Profilo`, `Impostazioni` e sheet/pannello `Admin` condizionale) e aggiornare `app/components/site-header.tsx` + `app/components/app-shell.tsx` per offrire la Top Bar sticky desktop (`md+`) con brand cliccabile verso `/`, menu Admin, toggle tema e identità utente; verificare assenza di overflow orizzontale a `320px`.
- [x] 3.2 Integrare `AppShell` in `app/page.tsx`, `app/u/[username]/page.tsx`, `app/settings/profile/page.tsx`, `app/admin/users/page.tsx`, `app/admin/users/[id]/edit/page.tsx`, `app/admin/polls/page.tsx` e `app/admin/cleanup/page.tsx`, aggiornando fixture e mock in `app/pages.test.ts`; verificare che `npm run test:pages` passi.

## 4. Feed, Composer Espandibile, Card e Lightbox

- [x] 4.1 Ridisegnare `app/components/composer-tabs.tsx` come pannello compatto/collassabile sopra il feed (trigger rapido "Nuovo post" / "Nuovo sondaggio", supporto apertura via `?compose=post|poll` o evento dal tasto `Crea` mobile, bozze preservate in `PostComposer` e `PollComposer`) e aggiornare `app/components/post-composer.tsx`, `app/components/poll-composer.tsx` e `app/components/feed-filter-bar.tsx` (stile segmented control).
- [x] 4.2 Ridisegnare `app/components/install-pwa-banner.tsx` con guida illustrata iOS Safari (icona Condividi) e CTA installazione Android/desktop compatibile con Light/Dark; verificare i test in `scripts/push-ui.mjs`.
- [x] 4.3 Unificare `app/components/post-card.tsx` (testata coerente, `ActionMenu`, link preview rifinita, `ConfirmDialog` per eliminazione, lightbox safe-area `env(safe-area-inset-top)` chiudibile anche toccando lo sfondo) e aggiornare `app/components/feed-list.tsx` per stati vuoti ed errori; aggiornare e verificare `scripts/feed-ui.mjs` (`npm run test:feed-ui`).
- [x] 4.4 Unificare `app/components/poll-card.tsx` e `app/components/poll-edit-form.tsx` (stessa testata di `PostCard`, `ActionMenu` con `ConfirmDialog`, stato selezionato/votato visivamente distinto con bordo/sfondo accento e icona spunta, barre percentuali ad alto contrasto Light/Dark); aggiornare e verificare `scripts/polls-ui.mjs` (`npm run test:polls-ui`).

## 5. Profilo, Impostazioni, Login e Pagine Admin

- [x] 5.1 Ridisegnare l'intestazione profilo in `app/u/[username]/page.tsx` con card unificata e sovrapposizione pulita avatar/banner compatibile Light/Dark; aggiornare e verificare `scripts/profile-ui.mjs` (`npm run test:profile-ui`).
- [x] 5.2 Riorganizzare `app/settings/profile/page.tsx`, `app/components/profile-settings-form.tsx`, `app/components/theme-selector.tsx`, `app/components/avatar-uploader.tsx` e `app/components/notification-settings.tsx` in card coerenti includendo la sezione Aspetto (`ThemeToggle` `Sistema / Chiaro / Scuro`); verificare su `npm run test:profile-ui` e `npm run test:push-ui`.
- [x] 5.3 Rinnovare `app/login/page.tsx` e `app/components/auth-forms.tsx` con card centrata, identità SdC Tessera e contrasto Light/Dark, e aggiornare le pagine/componenti admin (`app/admin/users/page.tsx`, `app/admin/users/[id]/edit/page.tsx`, `app/components/admin-user-edit-form.tsx`, `app/admin/polls/page.tsx`, `app/components/admin-polls-panel.tsx`, `app/admin/cleanup/page.tsx`, `app/components/cleanup-panel.tsx`) sostituendo `window.confirm()` con `ConfirmDialog`; aggiornare e verificare `scripts/auth-ui.mjs` e `scripts/cleanup-ui.mjs`.

## 6. Verifica Finale e Controllo Cross-Platform

- [x] 6.1 Eseguire `npm run typecheck`, `npm run build`, i test unitari (`test:pwa`, `test:profile`, `test:actions`, `test:polls`, `test:feed`, `test:pages`) e l'intera suite Playwright UI (`test:ui`, `test:feed-ui`, `test:polls-ui`, `test:profile-ui`, `test:cleanup-ui`, `test:push-ui`), confermando assenza di errori e zero overflow orizzontale a `320px` e su viewport desktop in Light e Dark mode.
