# Design

## Context

L'applicazione **SdC Tessera** (Next.js 16 App Router, React 19, Tailwind CSS v4, Supabase PostgreSQL + RLS + Auth, Web Push tramite `web-push`, deploy su Vercel Hobby free tier) espone oggi due schede principali (`/` per i post e `/polls` per i sondaggi), le pagine profilo/impostazioni e le viste amministrative (`/admin/users`, `/admin/polls`, `/admin/cleanup`).

Stato attuale rilevante per questo change (vedi `proposal.md` per le motivazioni e `specs/*/spec.md` per i requisiti osservabili):
- Il nome `SdC Tessera` è cablato in `app/layout.tsx`, `app/manifest.ts`, `public/sw.js`, `app/actions/push.ts`, `app/page.tsx`, `app/polls/page.tsx`, `app/login/page.tsx`, `app/components/site-header.tsx` e `app/components/install-pwa-banner.tsx`.
- `SiteHeader` (`app/components/site-header.tsx`) mostra su desktop (`md+`) brand + link `Post` e `Sondaggi` + dropdown utente; su mobile (`< md`) mostra brand + `LogoutButton compact` + `ThemeToggle`.
- `MobileBottomNav` (`app/components/mobile-bottom-nav.tsx`) mostra 4 voci per `user` (`Post`, `Sondaggi`, `Profilo`, `Impostazioni`) e 5 voci per `admin` (`+ Admin`).
- `public.polls`, `public.poll_options` e `public.poll_votes` (`supabase/migrations/20261206120000_polls_and_voting.sql`) supportano solo sondaggi testuali con `protect_poll_fields` (trigger `BEFORE INSERT OR UPDATE`) e RPC `create_poll_with_options` / `set_poll_votes`.
- `proxy.ts` reindirizza a `/login` tutte le richieste non autenticate tranne le risorse statiche/PWA escluse dal `matcher`.
- Il vincolo di progetto (`openspec/project.md`) impone budget 0€ (Vercel Hobby + Supabase free tier), RLS abilitata nella stessa migration, verifiche `profiles.role === 'admin'` lato server per ogni azione privilegiata e uso esclusivo lato server di `SUPABASE_SECRET_KEY` e chiavi private VAPID.

## Goals / Non-Goals

**Goals:**
- Rinominare uniformemente il prodotto in **Riprendiamoci** in tutta la UI, nei metadati del documento/tab del browser, nel manifest PWA e nei titoli delle notifiche Web Push, senza alterare le chiavi tecniche locali esistenti (`sdc:*`).
- Introdurre la scheda **Calendario** (`/calendar`) con griglia mensile, cerchi colorati selezionabili, dettaglio completo degli eventi (inclusi i votanti provenienti da sondaggio) e CRUD completo riservato agli amministratori.
- Estendere i sondaggi con la tipologia `event` creabile da qualsiasi membro autenticato, con date candidate e orari facoltativi indipendenti per ciascuna opzione, colore evento e scadenza obbligatoria.
- Garantire la finalizzazione atomica, concorrenza-sicura e idempotente dei sondaggi evento (sia alla scadenza naturale sia alla chiusura manuale anticipata), gestendo vincitore unico, 0 voti e pareggio con notifica push singola agli amministratori e risoluzione manuale riservata agli admin.

**Non-Goals:**
- Nessuna ricorrenza automatica né eventi multi-giorno.
- Nessuna integrazione esterna (Google Calendar, iCal/ICS) o sistema RSVP separato dai sondaggi.
- Nessuna modifica alle opzioni di un sondaggio dopo la creazione.
- Nessun servizio di job esterni a pagamento: tutta l'orchestrazione resta nei limiti gratuiti di Vercel Hobby e Supabase free tier.

## Decisions

### 1. Rebranding `Riprendiamoci` con preservazione delle chiavi tecniche
- **Scelta**: aggiornare tutte le stringhe visibili all'utente e ai metadati del browser/PWA a **`Riprendiamoci`**:
  - `app/layout.tsx`: `metadata.title = "Riprendiamoci"`, `description = "La community Riprendiamoci"`, `appleWebApp.title = "Riprendiamoci"`.
  - `app/manifest.ts`: `name = "Riprendiamoci"`, `short_name = "Riprendiamoci"`, `description = "La community Riprendiamoci"`.
  - `public/sw.js`: `DEFAULT_TITLE = "Riprendiamoci"`.
  - `app/actions/push.ts`: `title = "Riprendiamoci"` nella notifica di prova.
  - `app/components/site-header.tsx`, `app/login/page.tsx`, `app/components/install-pwa-banner.tsx`, `app/page.tsx`, `app/polls/page.tsx` (e nuova `app/calendar/page.tsx`): sostituire `"SdC Tessera"` con `"Riprendiamoci"`.
  - Mantenere invariate le chiavi tecniche `sdc:theme`, `sdc:theme-change`, `sdc:pwa-banner-dismissed`, `sdc:open-composer`, `SdCTesseraLinkPreview/1.0` e `package.json#name`.
- **Alternative considerate**: migrare anche `localStorage["sdc:theme"]` e `localStorage["sdc:pwa-banner-dismissed"]` verso nuove chiavi `riprendiamoci:*`. Scartata perché resetterebbe le preferenze di tema e chiusura banner già salvate sui dispositivi degli utenti senza alcun beneficio visibile.

### 2. Modello dati calendario & sondaggi evento (`supabase/migrations/20261208120000_calendar_and_event_polls.sql`)
- **Scelta**:
  1. **Nuova tabella `public.calendar_events`**:
     - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
     - `title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 300)`
     - `description text CHECK (description IS NULL OR char_length(description) <= 2000)`
     - `event_date date NOT NULL`
     - `event_time time NULL` (senza fuso orario, rappresenta l'orario locale dell'evento in formato `HH:MM`)
     - `color text NOT NULL DEFAULT 'blue' CHECK (color IN ('blue','emerald','rose','amber','violet','cyan','orange','slate'))`
     - `created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE`
     - `source_poll_id uuid NULL UNIQUE REFERENCES public.polls (id) ON DELETE SET NULL` (garantisce al massimo un evento generato per sondaggio; eliminando il sondaggio l'evento resta a calendario)
     - `source_option_id uuid NULL REFERENCES public.poll_options (id) ON DELETE SET NULL`
     - `created_at timestamptz NOT NULL DEFAULT now()`
     - `updated_at timestamptz NOT NULL DEFAULT now()`
     - Indice `calendar_events_date_idx ON public.calendar_events (event_date ASC, event_time ASC NULLS LAST, created_at ASC, id ASC)`.
     - Trigger `calendar_events_protect_fields` (`BEFORE INSERT OR UPDATE`): imposta `created_at` e `updated_at` dal server e rende immutabili `id`, `created_at`, `created_by`, `source_poll_id`, `source_option_id`.
     - RLS: `SELECT` per tutti gli `authenticated`; `INSERT`/`UPDATE`/`DELETE` esclusivamente con `(SELECT public.is_admin())`.
  2. **Nuova tabella `public.calendar_event_voters`** (snapshot dei votanti che hanno selezionato la data vincente):
     - `event_id uuid NOT NULL REFERENCES public.calendar_events (id) ON DELETE CASCADE`
     - `user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE`
     - `created_at timestamptz NOT NULL DEFAULT now()`
     - `PRIMARY KEY (event_id, user_id)` e indice su `user_id`.
     - RLS: solo `SELECT` per `authenticated`; nessuna policy di scrittura per ruoli client (popolata solo da funzioni `SECURITY DEFINER` o `service_role`).
  3. **Estensione `public.polls`**:
     - `poll_type text NOT NULL DEFAULT 'standard' CHECK (poll_type IN ('standard', 'event'))`
     - `event_color text NULL CHECK (event_color IS NULL OR event_color IN ('blue','emerald','rose','amber','violet','cyan','orange','slate'))`
     - `resolution_status text NOT NULL DEFAULT 'none' CHECK (resolution_status IN ('none', 'pending', 'resolved', 'tie_pending', 'no_votes'))`
     - `tie_notified_at timestamptz NULL`
     - Vincolo tabellare di coerenza `polls_event_fields_check`:
       - Se `poll_type = 'standard'`: `event_color IS NULL` e `resolution_status = 'none'`.
       - Se `poll_type = 'event'`: `event_color IS NOT NULL`, `closes_at IS NOT NULL`, e `resolution_status IN ('pending', 'resolved', 'tie_pending', 'no_votes')`.
     - Indice parziale `polls_pending_event_due_idx ON public.polls (closes_at) WHERE poll_type = 'event' AND resolution_status = 'pending'`.
     - Aggiornamento del trigger `protect_poll_fields`:
       - Rende immutabile anche `poll_type`.
       - Impedisce a chiamanti client (`auth.uid() IS NOT NULL` / ruoli non `service_role` e non contesto interno controllato tramite GUC transazionale `app.internal_poll_resolution = 'on'`) di modificare arbitrariamente `resolution_status` e `tie_notified_at`, consentendo solo il reset a `'pending'` / `NULL` quando `poll_type = 'event'` e `resolution_status IN ('tie_pending', 'no_votes')` viene prorogato o riaperto con `closes_at > clock_timestamp()` e `closed_at IS NULL`.
  4. **Estensione `public.poll_options`**:
     - `event_date date NULL`
     - `event_time time NULL`
     - Vincolo `poll_options_event_time_requires_date`: `event_time IS NULL OR event_date IS NOT NULL`.
     - Indice univoco parziale `poll_options_event_slot_unique ON public.poll_options (poll_id, event_date, COALESCE(to_char(event_time, 'HH24:MI'), '__none__')) WHERE event_date IS NOT NULL` per impedire opzioni duplicate con stessa data e stesso orario (o entrambe senza orario).
- **Alternative considerate**:
  - Salvare i votanti dell'evento leggendo dinamicamente `poll_votes` tramite `source_option_id` senza `calendar_event_voters`. Scartata perché se il sondaggio venisse eliminato (`ON DELETE SET NULL`) o modificato, l'evento perderebbe l'elenco dei partecipanti che avevano votato quella data; la tabella snapshot `calendar_event_voters` conserva la lista anche dopo l'eventuale rimozione del sondaggio.
  - Usare `timestamptz` per `event_date` + `event_time`. Scartata perché le date del calendario senza orario soffrirebbero di shift di giorno tra fusi orari diversi; `date` + `time` rappresentano direttamente giorno e ora locali della community (`Europe/Rome`).

### 3. Motore di finalizzazione atomico, idempotente ed esecuzione ibrida a costo 0€
- **Scelta**:
  - **Funzioni DB (`SECURITY DEFINER`, `SET search_path = public`)**:
    1. `create_event_poll_with_options(p_question, p_description, p_event_color, p_allow_multiple, p_closes_at, p_dates date[], p_times time[])` (`SECURITY INVOKER`, eseguita come `authenticated`): valida da 2 a 10 date (`p_dates[i] >= (now() AT TIME ZONE 'Europe/Rome')::date`), unicità `(event_date, event_time)`, `p_closes_at > now()`, `p_event_color` valido, genera le etichette testuali leggibili in italiano (es. `"15/12/2026"` o `"15/12/2026 · 20:30"`) per compatibilità con le card e liste esistenti, e inserisce sondaggio (`poll_type = 'event'`, `resolution_status = 'pending'`) e opzioni in un'unica transazione.
    2. `finalize_event_poll(p_poll_id uuid) RETURNS TABLE(outcome text, event_id uuid, should_notify_tie boolean)`:
       - Revocata da `PUBLIC`, `anon`, `authenticated`; eseguibile solo da `service_role` (o tramite chiamata server controllata).
       - Acquisisce `pg_advisory_xact_lock(hashtext('event_poll:' || p_poll_id::text))` e blocca la riga `polls FOR UPDATE`.
       - Verifica che `poll_type = 'event'`, `resolution_status = 'pending'` e `(closed_at IS NOT NULL OR closes_at <= clock_timestamp())`. Se non soddisfa (es. già finalizzato o ancora aperto), esce in modo idempotente (`outcome = 'noop'`).
       - Imposta `app.internal_poll_resolution = 'on'` in locale transazionale (`set_config(..., true)`), conta i voti per ciascuna `poll_options` del sondaggio:
         - **0 voti totali**: aggiorna `resolution_status = 'no_votes'`, ritorna `('no_votes', NULL, false)`.
         - **1 sola opzione al massimo (`max_votes > 0`)**: inserisce in `calendar_events` (con `ON CONFLICT (source_poll_id) DO NOTHING`), copia i `user_id` di `poll_votes` di quell'opzione in `calendar_event_voters`, aggiorna `resolution_status = 'resolved'`, ritorna `('resolved', v_event_id, false)`.
         - **2+ opzioni al massimo (`max_votes > 0`)**: imposta `resolution_status = 'tie_pending'`, e solo se `tie_notified_at IS NULL` imposta `tie_notified_at = clock_timestamp()` e restituisce `should_notify_tie = true`; altrimenti `false`.
    3. `resolve_event_poll_tie(p_poll_id uuid, p_option_id uuid) RETURNS uuid`:
       - Eseguita da `service_role` dopo verifica `requireAdmin()` lato Next.js (oppure con controllo esplicito `auth.uid()` + `is_admin()`).
       - Acquisisce lock transazionale + `FOR UPDATE`, verifica `poll_type = 'event'` e `resolution_status = 'tie_pending'`, calcola il massimo dei voti tra le opzioni del sondaggio, verifica che `p_option_id` appartenga al sondaggio e abbia esattamente `vote_count = max_votes` (`> 0`), inserisce `calendar_events` + `calendar_event_voters`, aggiorna `resolution_status = 'resolved'` e restituisce `event_id`.
  - **Orchestrazione applicativa (`lib/calendar/finalize.ts`)**:
    - `finalizeDueEventPolls(pollId?: string)` interroga con `createAdminClient()` i sondaggi evento `pending` con `closed_at IS NOT NULL OR closes_at <= now()` (o il singolo `pollId`), invoca `finalize_event_poll`, e raccoglie quelli con `should_notify_tie = true` per chiamare `notifyAdminsOfEventPollTie`.
    - **Tre punti di attivazione complementari**:
      1. **Immediato su chiusura manuale**: `togglePollClosed(pollId, true)` in `app/actions/polls.ts` invoca subito `finalizeDueEventPolls(pollId)` (con `after()` per le notifiche push), così il risultato (evento o pareggio) è immediato nella risposta UI.
      2. **Lazy idempotente**: `getCalendarMonthData`, `getFeedPage` (quando `filter === "poll"` o `"all"`), `getAdminPolls` e `votePoll` (su errore `poll_closed`) eseguono `finalizeDueEventPolls()` (con invio push asincrono in `after()`) prima di restituire i dati, garantendo che qualsiasi utente che apre l'app dopo una scadenza veda subito l'evento o lo stato aggiornato.
      3. **Endpoint Cron protetto**: `GET /api/cron/finalize-event-polls` verifica `Authorization: Bearer ${process.env.CRON_SECRET}` (con confronto timing-safe; se `CRON_SECRET` non è configurato risponde `503` senza esporre dati), esegue `finalizeDueEventPolls()` attendendo la consegna delle notifiche push (`await`) e restituisce un riepilogo numerico (`processed`, `resolved`, `ties`, `noVotes`). La rotta `/api/cron/finalize-event-polls` viene esclusa dal `matcher` di `proxy.ts` (altrimenti il middleware redirigerebbe a `/login`).
- **Alternative considerate**:
  - Affidarsi solo a Vercel Cron giornaliero (unico piano gratuito su Vercel Hobby): troppo lento tra la scadenza del sondaggio e la creazione dell'evento.
  - Affidarsi solo alla lazy finalization al caricamento pagina: senza visite dopo la scadenza, gli admin non riceverebbero la notifica di pareggio in tempo utile.
  - L'approccio ibrido (chiusura immediata + lazy server reads + route cron invocabile anche da `pg_cron`/`pg_net` Supabase o cron esterno gratuito ogni pochi minuti) garantisce sia UX istantanea sia notifiche puntuali a costo 0€.

### 4. Palette colori accessibile e visualizzazione del cerchio nel calendario
- **Scelta**:
  - Creare `lib/calendar/colors.ts` (modulo puro condiviso client/server) con le 8 varianti fisse: `blue`, `emerald`, `rose`, `amber`, `violet`, `cyan`, `orange`, `slate`.
  - Ogni voce espone etichetta italiana (es. `"Blu"`, `"Smeraldo"`, `"Rosa"`, `"Ambra"`, `"Viola"`, `"Ciano"`, `"Arancione"`, `"Ardesia"`), classi statiche Tailwind per il **cerchio** sulla cella giorno (anello/riempimento ad alto contrasto Light/Dark che mantiene leggibile il numero del giorno), badge evento e swatch di selezione (`role="radiogroup"` accessibile sul modello di `ThemeSelector`).
  - Se un giorno ha 1 evento: il cerchio usa il colore di quell'evento (ordinati per `event_time ASC NULLS LAST, created_at ASC`).
  - Se un giorno ha > 1 evento: il cerchio principale usa il colore del primo evento della giornata, affiancato da piccoli indicatori/pallini (fino a 3 + contatore) per segnalare gli eventi multipli senza rompere la griglia a 320px.
- **Alternative considerate**: permettere colori HEX arbitrari con `<input type="color">`. Scartata per problemi di contrasto imprevedibili su testo chiaro/scuro in Light e Dark mode e per coerenza con la palette controllata già usata in `lib/profile-themes.ts`.

### 5. Scheda `/calendar` e navigazione desktop/mobile a 320px
- **Scelta**:
  - **Navigazione desktop (`SiteHeader` `md+`)**: aggiunge il tab `Calendario` (`/calendar`, icona `Calendar`) accanto a `Post` (`/`) e `Sondaggi` (`/polls`); brand aggiornato a `Riprendiamoci`.
  - **Navigazione mobile (`MobileBottomNav` `< md`)**: la griglia mantiene **4 colonne per `user`** (`Post`, `Sondaggi`, `Calendario`, `Profilo`) e **5 colonne per `admin`** (`Post`, `Sondaggi`, `Calendario`, `Profilo`, `Admin`), evitando di passare a 6 colonne che comprimerebbe eccessivamente le etichette a 320 CSS pixel. L'accesso a `/settings/profile` resta raggiungibile su mobile tramite un pulsante icona `Impostazioni` (`min-h-11 min-w-11`, `aria-label="Impostazioni profilo"`) nella top bar mobile di `SiteHeader` accanto a logout e toggle tema.
  - **Pagina `/calendar` (`app/calendar/page.tsx`)**:
    - Guardia `getCurrentProfile()` (redirect a `/login` se non autenticato).
    - Legge `searchParams` (`mese=YYYY-MM`, `giorno=YYYY-MM-DD`) con default al mese e giorno correnti nel fuso `Europe/Rome`.
    - Mostra:
      1. Intestazione `Calendario` + pulsante primario `Nuovo evento` (visibile solo se `profile.role === "admin"`).
      2. Se `profile.role === "admin"` ed esistono sondaggi evento in `tie_pending`, un **banner dedicato agli spareggi in attesa** che consente di aprire/risolvere subito la scelta della data vincente.
      3. Griglia mensile interattiva (`CalendarView`) con pulsanti mese precedente/successivo/Oggi, celle `min-h-11` con evidenziazione a cerchio colorato sulle date con eventi e selezione del giorno.
      4. Pannello dettaglio del giorno selezionato (e lista degli appuntamenti del mese) con nome, data, orario facoltativo, descrizione facoltativa, badge colore, eventuale link al sondaggio d'origine, elenco avatar/link `/u/[username]` dei votanti (se nato da sondaggio) e azioni `Modifica` / `Elimina` (con `ConfirmDialog`) visibili solo agli admin.
      5. Form modale/pannello `CalendarEventForm` (solo admin) per creare o modificare un evento.
- **Alternative considerate**: mettere 6 voci nella bottom bar per gli admin. Scartata perché 6 colonne su 320px (≈53px ciascuna) causano troncamento delle parole italiane (`Impostazioni`, `Calendario`) e affollamento tattile.

### 6. Sondaggi evento nella UI e notifiche push di pareggio agli admin
- **Scelta**:
  - **`PollComposer` (`app/components/poll-composer.tsx`)**: aggiunge un selettore accessibile (`role="radiogroup"`) `Sondaggio classico` / `Sondaggio evento`. Passando a `Sondaggio evento`:
    - Imposta `allowMultiple` a `true` di default (rimane modificabile).
    - Mostra selettore colore cerchio (`CalendarColorPicker`), scadenza obbligatoria (`datetime-local`), e lista dinamica 2–10 righe ciascuna con `<input type="date">` + `<input type="time">` facoltativo e pulsante `Rimuovi`.
  - **`PollCard` (`app/components/poll-card.tsx`)**: mostra il badge `"Sondaggio evento"` con pallino del colore scelto, le opzioni con data formattata in italiano e orario facoltativo, e sotto i risultati:
    - Se `resolution_status === 'resolved'`: box di conferma con link `"Vedi nel calendario"` (`/calendar?mese=...&giorno=...`).
    - Se `resolution_status === 'no_votes'`: avviso `"Sondaggio chiuso senza voti: nessun evento aggiunto al calendario."`.
    - Se `resolution_status === 'tie_pending'`: per i `user`, avviso `"Pareggio tra più date: in attesa della scelta di un amministratore."`; per gli `admin`, pannello con le sole opzioni a pari merito in testa e pulsante di conferma `"Conferma data nel calendario"` che invoca `resolveEventPollTie`.
  - **`PollEditForm` (`app/components/poll-edit-form.tsx`)**: per i sondaggi evento mantiene la scadenza obbligatoria (nasconde `"Rimuovi scadenza"`), permette di aggiornare anche il colore evento se non ancora `resolved`, e blocca la modifica della scadenza se già `resolved`.
  - **`AdminPollsPanel` (`app/components/admin-polls-panel.tsx`)**: mostra badge `"Evento"` e stato di risoluzione, inibisce `"Riapri sondaggio"` se `resolved` (e guida a prorogare via Modifica se scaduto), e include l'azione rapida inline per risolvere i `tie_pending`.
  - **Push agli admin (`lib/push/send-notifications.ts`)**: aggiungere `sendPushToAdmins` e `notifyAdminsOfEventPollTie({ pollId, question })` che seleziona con `createAdminClient()` i profili con `role = 'admin'`, legge le loro `push_subscriptions`, invia `title: "Pareggio nel sondaggio evento"`, `body: "Scegli la data per: <question>"` (troncata a 100 caratteri), `url: "/polls"`, `tag: "event-poll-tie-<pollId>"` (così più sondaggi distinti in pareggio non si sovrascrivono a vicenda). Nel Service Worker (`public/sw.js`) la gestione `notificationclick` supporta già qualsiasi URL interno all'origine (`/polls`, `/calendar`).
- **Alternative considerate**: rispettare il toggle utente `notify_new_polls` anche per la notifica di pareggio admin. Scartata perché la notifica di pareggio è un'azione operativa richiesta agli amministratori per sbloccare il calendario; l'invio a tutti i dispositivi degli utenti `role = 'admin'` assicura che almeno un admin riceva l'avviso anche se ha silenziato i nuovi sondaggi generici.

## Risks / Trade-offs

- **[Ritardo nella notifica push se il cron esterno/Vercel gira una sola volta al giorno sul piano Hobby]** → Mitigation: documentare chiaramente in `README.md` / `.env.example` l'endpoint `GET /api/cron/finalize-event-polls` con `CRON_SECRET` (compatibile con Vercel Cron giornaliero e con un job `pg_cron`/`pg_net` su Supabase o scheduler HTTP gratuito ogni 5 minuti), mentre la finalizzazione lazy su `/calendar`, `/polls` e `/admin/polls` assicura l'aggiornamento immediato alla prima visita.
- **[Incoerenza di fuso orario tra server UTC e date locali italiane]** → Mitigation: validare "oggi" (`event_date >= oggi`) e formattare date/orari esplicitamente nel fuso `Europe/Rome` (`Intl.DateTimeFormat(..., { timeZone: "Europe/Rome" })`) sia in SQL (`now() AT TIME ZONE 'Europe/Rome'`) sia in TypeScript.
- **[Rottura di fixture e selettori nei test esistenti]** → Mitigation: aggiornare sistematicamente `lib/supabase/database.types.ts` (via `npm run db:types`), le fixture in `app/pages.test.ts` e `app/actions/polls.test.ts`, le asserzioni su `"SdC Tessera"` in `app/manifest.test.ts`, `lib/push/sw.test.ts` e negli script Playwright `scripts/*-ui.mjs` (in particolare per il pulsante impostazioni su mobile `< md`).

## Migration Plan

1. Applicare `supabase/migrations/20261208120000_calendar_and_event_polls.sql` sul progetto Supabase (aggiunge tabelle, colonne, vincoli, trigger, RLS e RPC in una singola transazione; i sondaggi preesistenti ricevono automaticamente `poll_type = 'standard'`, `resolution_status = 'none'`).
2. Rigenerare `lib/supabase/database.types.ts` tramite `npm run db:types`.
3. Impostare `CRON_SECRET` nelle variabili d'ambiente di produzione (Vercel) e, opzionalmente, in `.env.local` per test locali dell'endpoint cron; configurare lo scheduler (Vercel Cron / `pg_cron`+`pg_net`).
4. Distribuire il codice Next.js aggiornato: il Service Worker `public/sw.js` ha `Cache-Control: no-store` e `skipWaiting()`, quindi i dispositivi installati ricevono subito il nuovo nome `"Riprendiamoci"` e la gestione aggiornata.
5. Rollback applicativo sicuro: la migration è puramente additiva rispetto a `posts`, `polls` e `push_subscriptions`; nessun dato precedente viene rimosso o alterato.
