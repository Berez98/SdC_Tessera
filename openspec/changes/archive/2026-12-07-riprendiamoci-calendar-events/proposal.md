# Proposal

## Why

L'applicazione si chiama ancora **SdC Tessera** e non dispone di uno spazio condiviso per consultare e coordinare gli appuntamenti della community. Rinominare il prodotto in **Riprendiamoci** su ogni punto di contatto (interfaccia, schede del browser e manifest PWA) e introdurre una scheda **Calendario** alimentata sia dall'inserimento diretto da parte degli amministratori sia da sondaggi di tipo evento a scadenza risolve la frammentazione dell'organizzazione delle date e trasforma direttamente le votazioni del gruppo in eventi pianificati.

## What Changes

- **Rebranding dell'applicazione in `Riprendiamoci`**:
  - Aggiornamento del nome visibile in tutta l'interfaccia (`SiteHeader`, `/login`, `InstallPwaBanner` e schermate di fallback profilo), nei metadati delle tab del browser (`app/layout.tsx`) e nel nome della PWA (`app/manifest.ts`, `appleWebApp.title`, titolo fallback del Service Worker `public/sw.js` e notifica di prova in `app/actions/push.ts`).
  - Conservazione delle chiavi tecniche interne (`sdc:theme`, `sdc:pwa-banner-dismissed`, `sdc:open-composer`, `sdc:theme-change` e nome del pacchetto) per non rompere preferenze locali e compatibilità esistente.
- **Nuova scheda Calendario (`/calendar`) e navigazione aggiornata**:
  - Aggiunta della rotta `/calendar`, accessibile a tutti i membri autenticati dalla navigazione principale desktop (`Post`, `Sondaggi`, `Calendario`) e dalla barra inferiore mobile (`Post`, `Sondaggi`, `Calendario`, `Profilo`, più `Admin` condizionale, spostando l'accesso rapido `Impostazioni profilo` nella barra superiore mobile `< md` per mantenere target tattili ≥ 44×44px e zero overflow orizzontale a 320px).
  - Vista mensile navigabile con evidenziazione delle date che ospitano uno o più eventi tramite un **cerchio del colore selezionabile** in fase di creazione o modifica da una palette predefinita accessibile in Light e Dark mode.
  - Dettaglio evento con nome, descrizione facoltativa, data, orario facoltativo e, quando l'evento è generato da un sondaggio, l'elenco degli utenti che hanno selezionato quella data.
  - Pulsante **Nuovo evento** e azioni di modifica ed eliminazione (con `ConfirmDialog`) visibili ed eseguibili esclusivamente dagli amministratori (`profiles.role === 'admin'`).
- **Sondaggi di tipo evento e finalizzazione automatica**:
  - Estensione del composer sondaggi per consentire a qualsiasi membro autenticato di scegliere tra **Sondaggio classico** e **Sondaggio evento**.
  - Il sondaggio evento raccoglie nome dell'evento, descrizione facoltativa, colore del cerchio, scadenza obbligatoria nel futuro, scelta multipla predefinita attiva e 2–10 date candidate ciascuna con data obbligatoria e orario facoltativo indipendente.
  - Alla scadenza naturale o alla chiusura manuale anticipata, il sondaggio evento viene finalizzato atomicamente e idempotentemente:
    - Se una sola data è in testa (> 0 voti), inserisce automaticamente l'evento nel calendario con i relativi votanti.
    - In caso di pareggio tra due o più date in testa (> 0 voti), invia una notifica Web Push agli amministratori (una sola volta) e abilita nella card del sondaggio (`/polls`, `/admin/polls`) e nel banner di `/calendar` la scelta della data vincente tra quelle a pari merito.
    - In caso di 0 voti, chiude la risoluzione senza creare alcun evento.
  - Esecuzione garantita tramite chiusura manuale, finalizzazione lazy al caricamento server delle pagine e nuovo endpoint cron protetto `GET /api/cron/finalize-event-polls` (`CRON_SECRET`).
- **Fuori scope**: eventi ricorrenti, eventi su più giorni, sincronizzazione esterna Google Calendar / `.ics`, conferme di partecipazione (RSVP) indipendenti dai sondaggi, modifica delle opzioni dopo la pubblicazione di un sondaggio, sostituzione delle chiavi tecniche `sdc:*`.

## Capabilities

### New Capabilities

- `calendar-events`: Gestione della scheda calendario condivisa (`/calendar`), evidenziazione delle date con cerchio colorato selezionabile, visualizzazione dei dettagli evento (inclusi i votanti associati quando originato da un sondaggio) e creazione/modifica/eliminazione riservata agli amministratori con persistenza ed RLS su Supabase.

### Modified Capabilities

- `installable-pwa`: Aggiornamento del nome e nome breve nel manifest `/manifest.webmanifest`, dei metadati Apple e titolo del documento HTML e del testo del banner di installazione a **Riprendiamoci**.
- `responsive-navigation-and-pwa-chrome`: Aggiornamento del brand a **Riprendiamoci** nell'header e nella pagina `/login`, aggiunta della voce `Calendario` (`/calendar`) nella navigazione desktop e nella barra inferiore mobile (con accesso rapido alle impostazioni profilo nella top bar mobile `< md`).
- `group-polls`: Estensione dello schema e dei flussi sondaggi per supportare `poll_type = 'event'` aperto a tutti i membri autenticati, opzioni con data e orario facoltativo, colore evento, scadenza obbligatoria, finalizzazione automatica/idempotente a scadenza o chiusura manuale (evento automatico, gestione 0 voti e spareggio riservato agli admin).
- `admin-poll-management`: Visualizzazione del tipo evento e dello stato di risoluzione in `/admin/polls` e controllo rapido inline per risolvere eventuali pareggi dei sondaggi evento.
- `push-notifications`: Aggiornamento del titolo di fallback del Service Worker e della notifica di prova a **Riprendiamoci** e aggiunta della notifica Web Push agli amministratori in caso di pareggio di un sondaggio evento.

## Impact

- **Database e tipi**: nuova migration `supabase/migrations/20261208120000_calendar_and_event_polls.sql` (tabelle `public.calendar_events` e `public.calendar_event_voters`, nuove colonne su `public.polls` e `public.poll_options`, funzioni `create_event_poll_with_options`, `finalize_event_poll` e `resolve_event_poll_tie`, RLS e trigger); rigenerazione di `lib/supabase/database.types.ts`.
- **Nuovi moduli e rotte**: `lib/calendar/colors.ts`, `lib/calendar/validation.ts`, `lib/calendar/queries.ts`, `lib/calendar/finalize.ts`, `lib/calendar/action-types.ts`, `lib/calendar/types.ts`, `app/calendar/page.tsx`, `app/actions/calendar.ts`, `app/api/cron/finalize-event-polls/route.ts`, componenti `app/components/calendar-*`.
- **Moduli e UI modificati**: `app/layout.tsx`, `app/manifest.ts`, `public/sw.js`, `proxy.ts`, `.env.example`, `app/page.tsx`, `app/polls/page.tsx`, `app/login/page.tsx`, `app/components/site-header.tsx`, `app/components/mobile-bottom-nav.tsx`, `app/components/install-pwa-banner.tsx`, `app/components/poll-composer.tsx`, `app/components/poll-card.tsx`, `app/components/poll-edit-form.tsx`, `app/components/admin-polls-panel.tsx`, `app/actions/polls.ts`, `app/actions/push.ts`, `lib/polls/*`, `lib/push/send-notifications.ts`.
- **Test e verifica**: nuovi test SQL/RLS (`supabase/tests/calendar_and_event_polls.sql`, `scripts/supabase-calendar-rls.mjs`), nuovi test Node (`npm run test:calendar`), nuova suite Playwright (`scripts/calendar-ui.mjs`) e aggiornamento dei test e fixture esistenti (`app/manifest.test.ts`, `lib/push/sw.test.ts`, `lib/push/send-notifications.test.ts`, `app/pages.test.ts`, `app/actions/polls.test.ts`, `lib/polls/*.test.ts`, `proxy.test.ts`, `scripts/*-ui.mjs`).
