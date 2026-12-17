# Design

## Context

L'applicazione **Riprendiamoci** è costruita con Next.js 16 (App Router, React 19, TypeScript con `rewriteRelativeImportExtensions` e `erasableSyntaxOnly`), Tailwind CSS v4 (via `@tailwindcss/postcss` senza plugin `@tailwindcss/typography`), Supabase PostgreSQL con Row Level Security (RLS) abilitata su ogni tabella e Web Push API nativa (`web-push` + VAPID) in `lib/push/send-notifications.ts`.

Esiste già la tabella `public.calendar_events` (migration `20261208120000_calendar_and_event_polls.sql`) integrata con i sondaggi evento e la vista mensile `/calendar` (`app/components/calendar-view.tsx`, `lib/calendar/queries.ts`, `app/actions/calendar.ts`). La shell autenticata (`app/(app)/layout.tsx`, `SiteHeader`, `MobileBottomNav`) deve mantenere zero overflow orizzontale fino a 320 CSS pixel e target tattili minimi di 44×44 CSS pixel su mobile.

Per le motivazioni del change vedere `proposal.md`; per i contratti comportamentali vedere i file `specs/*/spec.md`.

## Goals / Non-Goals

**Goals:**
- Estendere `public.calendar_events` in modo retrocompatibile con i sondaggi evento esistenti, aprendo creazione e gestione manuale propria ai membri autenticati e collegando gli appunti agli eventi.
- Introdurre `public.notes` con ricerca full-text in italiano (`tsvector` generato + GIN), paginazione a cursore e RLS rigorosa.
- Fornire un editor Markdown essenziale (`MarkdownEditor`) e un renderer XSS-safe (`MarkdownViewer`) leggibili in Light/Dark mode e a 320px senza editor WYSIWYG pesanti né plugin tipografici esterni.
- Garantire un flusso di merge manuale controllato lato admin (`merge_notes_as_admin`) atomico in database e sicuro per default (nessuna eliminazione automatica delle sorgenti senza consenso esplicito).
- Integrare `Appunti` nella navigazione desktop/mobile e nelle notifiche push esistenti senza superare 5 tab nella bottom bar mobile.

**Non-Goals:**
- Upload, parsing o visualizzazione di file PDF.
- Editing collaborativo in tempo reale (CRDT/WebSocket) o cronologia delle revisioni/versioning.
- Sincronizzazione bidirezionale con Google Calendar o altri calendari esterni.
- Creazione di una seconda tabella eventi separata da `public.calendar_events`.

## Decisions

### 1. Estensione di `public.calendar_events` al posto di una nuova tabella `public.events`
- **Scelta**: Aggiungere `location text` (nullable, `char_length(location) <= 200`) a `public.calendar_events`, collegare `public.notes.event_id` a `public.calendar_events(id) ON DELETE SET NULL`, aggiornare le policy RLS di `calendar_events` (`INSERT` per autenticati con `created_by = auth.uid()`, `UPDATE`/`DELETE` per `created_by = auth.uid()` o `public.is_admin()`) e mantenere la vista mensile `/calendar` arricchendola con `location`, conteggio appunti collegati e link alla nuova pagina dettaglio `/calendar/[id]`.
- **Alternative scartate**: Creare una tabella parallela `public.events` avrebbe duplicato il modello calendario, scollegando gli appunti dagli eventi generati automaticamente dai sondaggi evento.
- **Impatto**: I test RLS e Server Action di `calendar_events` vanno aggiornati per riflettere la possibilità per i membri `user` di creare eventi propri e modificare/eliminare solo i propri, lasciando all'admin la gestione globale e la risoluzione dei pareggi dei sondaggi evento.

### 2. Schema `public.notes`, ricerca full-text italiana e paginazione a cursore
- **Scelta**:
  - Tabella `public.notes` con `id`, `author_id` (`REFERENCES public.profiles(id) ON DELETE CASCADE`), `event_id` (`REFERENCES public.calendar_events(id) ON DELETE SET NULL`), `title` (2–150 char dopo `btrim`), `content` (1–50.000 char, non vuoto dopo `btrim`), `tags` (`text[]`, default `'{}'`, max 5 elementi), `merged_from_authors` (`text[]`, default `'{}'`), `search_vector` (`tsvector GENERATED ALWAYS AS (setweight(to_tsvector('italian', coalesce(title, '')), 'A') || setweight(to_tsvector('italian', coalesce(content, '')), 'B')) STORED`), `created_at`, `updated_at`.
  - Indici: `notes_created_at_idx (created_at DESC, id DESC)`, `notes_event_id_idx (event_id)`, `notes_search_vector_idx USING GIN (search_vector)`.
  - Trigger `BEFORE INSERT OR UPDATE` (`protect_note_fields`): imposta `created_at` e `updated_at` dal server (`clock_timestamp()`), blocca mutazioni di `id`, `created_at` e `author_id`, e impedisce ai client autenticati non-admin (salvo dentro la RPC di merge o privilegi elevati) di alterare `merged_from_authors`.
  - Query `getNotes({ query, eventId, authorId, tag, cursor })`: paginazione a cursore `(created_at, id)` a 20 elementi per pagina (`limit + 1` per rilevare `hasMore`), filtro testuale tramite `.textSearch("search_vector", query, { type: "websearch", config: "italian" })`, filtro tag con `.contains("tags", [normalizedTag])`.
- **Alternative scartate**: Ricerca `ILIKE` non indicizzata (lenta e priva di stemming italiano) e paginazione offset (instabile all'inserimento di nuovi appunti).

### 3. Merge atomico lato admin via `SECURITY INVOKER` RPC
- **Scelta**: Funzione SQL `public.merge_notes_as_admin(p_source_note_ids uuid[], p_title text, p_content text, p_event_id uuid, p_tags text[], p_delete_sources boolean)` con `SECURITY INVOKER` e `SET search_path = public`:
  1. Verifica `(SELECT public.is_admin())` (altrimenti `RAISE EXCEPTION ... USING ERRCODE = '42501'`).
  2. Deduplica `p_source_note_ids` e verifica che esistano almeno 2 righe distinte in `public.notes`.
  3. Raccoglie i `display_name` distinti degli autori delle note sorgente più eventuali elementi già presenti in `merged_from_authors` delle sorgenti (preservando la genealogia in caso di merge multi-livello).
  4. Inserisce la nuova nota con `author_id = auth.uid()` e `merged_from_authors` calcolato.
  5. Se `p_delete_sources = true`, esegue `DELETE FROM public.notes WHERE id = ANY(...)` nella stessa transazione SQL.
  6. Restituisce l'UUID della nuova nota.
  - Lato Server Action (`mergeNotesAsAdmin`): verifica prima `requireAdmin()` e valida input (`title`, `content`, `tags` normalizzati max 5, almeno 2 UUID validi), poi chiama `.rpc("merge_notes_as_admin", ...)`.
  - Lato UI (`/admin/notes/merge?ids=...`): la checkbox `Elimina gli appunti originali dopo il merge` è **deselezionata per default**; il contenuto pre-compilato concatena `## Appunti di [DisplayName] (@[username])\n\n[content]` separati da `\n\n---\n\n`.
- **Alternative scartate**: Eseguire `insert` + `delete` separati via client/Server Action (non atomico: un fallimento a metà lascerebbe dati duplicati o parziali).

### 4. Rendering Markdown XSS-safe e tipografia Tailwind v4 esplicita
- **Scelta**: Installare esclusivamente `react-markdown` e `remark-gfm` (senza `rehype-raw`). In `components/notes/MarkdownViewer.tsx`:
  - Applicare una `urlTransform` esplicita che accetta solo URL relativi sicuri (`/` o `#` senza `//`) oppure schemi `http:`, `https:`, `mailto:`, scartando `javascript:`, `data:` e `vbscript:` con stringa vuota.
  - Mappare esplicitamente i componenti `h1`, `h2`, `h3`, `p`, `ul`, `ol`, `li`, `input` (checklist disabilitate ma visibili), `blockquote`, `a`, `code`, `pre`, `table`, `th`, `td`, `hr` con classi Tailwind CSS compatibili Light/Dark (`text-ink`, `text-ink-muted`, `border-border-subtle`, `bg-surface-muted`), `break-words` e wrapper `overflow-x-auto` su `pre` e `table`.
- **Alternative scartate**: Aggiungere `@tailwindcss/typography` (dipendenza extra non necessaria e meno allineata ai custom token CSS di `app/globals.css`) o `rehype-raw` (rischio XSS).

### 5. `MarkdownEditor` leggero con bozza `localStorage` e I/O file client-side
- **Scelta**: `components/notes/MarkdownEditor.tsx` usa una `<textarea>` controllata con ref per leggere `selectionStart`/`selectionEnd`, applicare le trasformazioni della toolbar (`H2`, `Grassetto`, `Corsivo`, `Elenco`, `Checklist`, `Citazione`, `Link`) e ripristinare il focus/selezione.
  - Layout: tab `Scrivi` / `Anteprima` sotto `lg`, opzione vista affiancata (`lg:grid-cols-2`) su desktop.
  - Bozza locale: salvataggio debounced in `localStorage` con chiave contestuale (`sdc:note-draft:new` oppure `sdc:note-draft:edit:<id>` oppure `sdc:note-draft:merge`), protetto da `try/catch`; all'apertura, se esiste una bozza diversa dal valore iniziale, mostra un banner con pulsanti `Ripristina bozza` e `Scarta`. Al salvataggio riuscito sul server la chiave viene rimossa prima del redirect.
  - Import/Export: `Importa .md/.txt` legge via `file.text()` lato client controllando estensione `.md`/`.txt` e dimensione massima `200 * 1024` byte; `Esporta .md` su `/notes/[id]` genera un `Blob` `text/markdown;charset=utf-8` client-side.

### 6. Riuso delle notifiche Web Push esistenti
- **Scelta**: Aggiungere `notify_new_notes boolean NOT NULL DEFAULT true` a `public.profiles`, estendere `PushEventType` (`"post" | "poll" | "note"`), mappare `notify_new_notes` in `sendPushToGroup` (`lib/push/send-notifications.ts`), aggiungere `notifyGroupOfNewNote` invocato tramite `after()` in `createNote` solo quando `sendNotification === true`, ed estendere `validateNotificationPreferences`, `updateNotificationPreferences` e `NotificationSettings` con il checkbox `Avvisami per nuovi appunti`.
- **Alternative scartate**: Inviare notifiche sempre senza checkbox o creare una tabella preferenze separata.

### 7. Navigazione responsiva a 320px
- **Scelta**:
  - Desktop (`SiteHeader`, `md+`): `Post` (`/`), `Sondaggi` (`/polls`), `Appunti` (`/notes`), `Calendario` (`/calendar`), più voce `Gestione appunti` (`/admin/notes`) nel menu utente admin.
  - Mobile (`MobileBottomNav`, `< md`): esattamente 5 tab in `grid-cols-5` (`Post`, `Sondaggi`, `Appunti`, `Calendario`, `Profilo`) per mantenere target ≥ 44×44px e zero overflow a 320px. Il pulsante condizionale `Admin` (con relativo dialog sheet che include `Gestione appunti`) si sposta nella top bar mobile di `SiteHeader`.

## Risks / Trade-offs

- **Impatto sui test calendario esistenti** → Aprendo `INSERT`/`UPDATE`/`DELETE` su `calendar_events` ai creatori oltre che agli admin, gli script/test esistenti che verificavano il rifiuto di creazione evento per `user` (`supabase-calendar-rls.mjs`, `calendar.test.ts`, `calendar-ui.mjs`, `pages.test.ts`) dovranno essere aggiornati per verificare la nuova regola (creatore può modificare/eliminare i propri eventi, ma non quelli altrui; solo admin gestisce tutti gli eventi e i pareggi).
- **Disponibilità `localStorage` o contenuto corrotto** → In modalità navigazione privata restrittiva o quota piena `localStorage` può lanciare eccezioni: tutti gli accessi saranno incapsulati in helper sicuri con `try/catch`.
- **Overflow orizzontale su mobile 320px con contenuti Markdown (URL lunghi, tabelle, blocchi codice)** → Mitigato applicando `min-w-0`, `break-words`, `overflow-wrap: anywhere` sui link e contenitori `overflow-x-auto max-w-full` intorno a `<table>` e `<pre>`.
- **Impatto su `createCalendarEvent` e tipo `CalendarEventItem`** → L'aggiunta di `location` e `notesCount` richiede l'aggiornamento coordinato di `lib/calendar/types.ts`, `lib/calendar/validation.ts`, `lib/calendar/queries.ts` e `CalendarEventForm`.

## Migration Plan

1. Creare una nuova migration `supabase/migrations/<timestamp>_notes_and_calendar.sql` contenente in una singola transazione:
   - `ALTER TABLE public.calendar_events ADD COLUMN location text ...` + aggiornamento policy RLS di `calendar_events`.
   - `CREATE TABLE public.notes (...)` + indici (`notes_created_at_idx`, `notes_event_id_idx`, `notes_search_vector_idx`) + funzione/trigger `protect_note_fields` + RLS + `GRANT`.
   - `ALTER TABLE public.profiles ADD COLUMN notify_new_notes boolean NOT NULL DEFAULT true`.
   - `CREATE FUNCTION public.merge_notes_as_admin(...)` (`SECURITY INVOKER`, `SET search_path = public`, `GRANT EXECUTE TO authenticated, service_role`).
   - `NOTIFY pgrst, 'reload schema'`.
2. Applicare la migration su Supabase (`npm run db:migrate`) e rigenerare `lib/supabase/database.types.ts` (`npm run db:types`).
3. Rollback manuale in caso di emergenza prima del rilascio: migration inversa che rimuove `merge_notes_as_admin`, `public.notes`, `profiles.notify_new_notes`, `calendar_events.location` e ripristina le policy admin-only precedenti su `calendar_events`.
