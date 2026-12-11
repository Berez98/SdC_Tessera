# Proposal

## Why

La community di **Riprendiamoci** usa già il calendario condiviso per coordinare gli appuntamenti, ma non dispone di uno spazio dedicato per raccogliere, ricercare e collegare gli appunti degli incontri in formato leggero. Introdurre una sezione **Appunti** in Markdown essenziale (con editor leggero, anteprima sicura e ricerca full-text), estendere gli eventi del calendario esistenti con luogo facoltativo, dettaglio dedicato e creazione aperta ai membri, e offrire agli amministratori strumenti controllati di moderazione e merge consente di trasformare ogni riunione in documentazione condivisa senza introdurre upload PDF o complessità di editing collaborativo in tempo reale.

## What Changes

- **Nuova sezione Appunti in Markdown (`public.notes` e rotte `/notes/*`)**:
  - Persistenza degli appunti in `public.notes` collegati opzionalmente a `public.calendar_events(id)` (`ON DELETE SET NULL`), con titolo (2–150 caratteri), contenuto Markdown (1–50.000 caratteri), fino a 5 tag normalizzati, elenco autori originali da merge (`merged_from_authors`), indice full-text italiano `search_vector` (`GIN`) e trigger di immutabilità/timestamp.
  - Componenti leggeri `MarkdownViewer` (`react-markdown` + `remark-gfm`, senza `rehype-raw`, allowlist protocolli `http:`, `https:`, `mailto:`, stili tipografici espliciti per Light/Dark mode) e `MarkdownEditor` (textarea custom con toolbar compatta `H2`, `Grassetto`, `Corsivo`, `Elenco`, `Checklist`, `Citazione`, `Link`, switch mobile `Scrivi`/`Anteprima`, vista affiancata desktop `lg:grid-cols-2`, salvataggio automatico bozza in `localStorage`, import client-side `.md`/`.txt` fino a 200 KB).
  - Pagine `/notes` (ricerca full-text, filtri per evento/tag/autore, paginazione a cursore da 20 elementi, badge evento e badge `Unito da ...`), `/notes/new` (con `?eventId=` opzionale e checkbox `Invia notifica al gruppo`), `/notes/[id]` (lettura, `Esporta .md` client-side, modifica/eliminazione per autore o admin) e `/notes/[id]/edit`.
- **Estensione di Calendario ed Eventi (`public.calendar_events`, `/calendar`, `/calendar/[id]`)**:
  - Integrazione sulla tabella esistente `public.calendar_events` con aggiunta della colonna facoltativa `location` (`text`, max 200 caratteri) senza creare una tabella eventi duplicata.
  - Apertura della gestione manuale degli eventi a tutti i membri autenticati per i propri eventi (`INSERT` con `created_by = auth.uid()`, `UPDATE`/`DELETE` consentiti a creatore o admin tramite RLS e Server Actions), mantenendo riservata agli admin la risoluzione dei pareggi nei sondaggi evento.
  - Arricchimento della griglia mensile `/calendar` con `location`, conteggio degli appunti collegati e accesso alla nuova pagina dettaglio `/calendar/[id]`, che mostra dettagli nel fuso locale, eventuali votanti da sondaggio e la sezione `Appunti dell'incontro` con pulsanti contestuali `Scrivi i tuoi appunti` / `Modifica i tuoi appunti` e collegamento rapido admin al merge quando sono presenti almeno 2 appunti.
- **Gestione e Merge controllato per Admin (`/admin/notes`, `/admin/notes/merge`)**:
  - Console `/admin/notes` con filtri per evento/autore/ricerca, selezione multipla, azioni rapide e barra contestuale `Unisci selezionati (N)`.
  - Workbench `/admin/notes/merge?ids=...` con pre-compilazione di `MarkdownEditor` (intestazioni `## Appunti di [DisplayName] (@[username])` separate da `---`, titolo suggerito, evento condiviso e unione tag max 5), checkbox esplicito di sicurezza non selezionato di default `Elimina gli appunti originali dopo il merge` e funzione SQL atomica `SECURITY INVOKER` `public.merge_notes_as_admin`.
- **Navigazione e Notifiche Push**:
  - Aggiornamento navigazione desktop (`Post`, `Sondaggi`, `Appunti`, `Calendario` + voce admin `Gestione appunti`) e barra inferiore mobile a 5 voci (`Post`, `Sondaggi`, `Appunti`, `Calendario`, `Profilo`) con spostamento del pulsante condizionale `Admin` nella top bar mobile (`< md`) per garantire target ≥ 44×44px e zero overflow a 320 CSS pixel.
  - Estensione di `public.profiles` con `notify_new_notes` (boolean, default `true`), preferenza `Avvisami per nuovi appunti` nelle impostazioni profilo e invio push tramite `sendPushToGroup` quando `createNote` ha `sendNotification` attivo.
- **Fuori scope**: upload o visualizzazione di file PDF, editing collaborativo in tempo reale (CRDT), cronologia delle revisioni/versioning, sincronizzazione bidirezionale con Google Calendar.

## Capabilities

### New Capabilities
- `markdown-notes`: Scrittura, import/export client-side, anteprima e lettura XSS-safe in Markdown, ricerca full-text in italiano, filtraggio e gestione CRUD degli appunti indipendenti dei membri con collegamento facoltativo agli eventi del calendario.
- `admin-notes-management`: Console amministrativa per filtrare, modificare, eliminare e fondere manualmente in modo atomico e controllato più appunti in un documento unificato tracciando gli autori originali.

### Modified Capabilities
- `calendar-events`: Aggiunta del campo facoltativo `location` su `public.calendar_events`, apertura della creazione eventi a tutti i membri autenticati (modifica/eliminazione per autore o admin), conteggio appunti nella vista `/calendar` e introduzione della pagina dettaglio `/calendar/[id]` con la sezione `Appunti dell'incontro`.
- `push-notifications`: Aggiunta della preferenza `notify_new_notes` su `public.profiles`, del toggle `Avvisami per nuovi appunti` in `/settings/profile` e della notifica Web Push opzionale alla pubblicazione di un nuovo appunto.
- `responsive-navigation-and-pwa-chrome`: Aggiunta della voce `Appunti` (`/notes`) nella navigazione desktop e nella barra inferiore mobile (5 tab fissi), spostamento del menu `Admin` nella top bar mobile `< md` con accesso a `Gestione appunti` (`/admin/notes`) e inclusione delle nuove rotte nella shell persistente e nel precaricamento.

## Impact

- **Database e tipi**: nuova migration SQL in `supabase/migrations/` (`calendar_events.location`, aggiornamento RLS `calendar_events`, nuova tabella `public.notes` con indici/trigger/RLS, colonna `profiles.notify_new_notes`, RPC `merge_notes_as_admin`), rigenerazione di `lib/supabase/database.types.ts` e aggiornamento/aggiunta dei test SQL e REST RLS.
- **Dipendenze**: installazione di `react-markdown` e `remark-gfm` in `package.json` (nessuna libreria PDF né `rehype-raw`).
- **Nuovi moduli e componenti**: `components/notes/MarkdownViewer.tsx`, `components/notes/MarkdownEditor.tsx`, `lib/notes/*`, `app/actions/notes.ts`, rotte `app/(app)/notes/*`, `app/(app)/calendar/[id]/page.tsx`, `app/(app)/admin/notes/*`.
- **Moduli e UI esistenti modificati**: `lib/calendar/*`, `app/actions/calendar.ts`, `app/(app)/calendar/page.tsx`, `app/components/calendar-view.tsx`, `app/components/calendar-event-form.tsx`, `lib/push/*`, `app/actions/push.ts`, `app/components/notification-settings.tsx`, `app/(app)/settings/profile/page.tsx`, `app/components/site-header.tsx`, `app/components/mobile-bottom-nav.tsx`, `app/pages.test.ts` e suite di test esistenti.
