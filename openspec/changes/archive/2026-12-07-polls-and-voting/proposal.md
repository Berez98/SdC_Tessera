# Proposal

## Why

Il gruppo ha oggi un solo contenuto condiviso, i post del feed, e nessuno strumento per raccogliere una decisione: domande e proposte si perdono nei testi, le scadenze non sono visibili e il consenso non si può misurare. I sondaggi integrati nel feed, con votazione a scelta singola o multipla, scadenza opzionale, risultati immediati e gestione completa per autore e admin, sono già nel perimetro previsto dal progetto (`openspec/project.md`: "solo feed condiviso, profili e sondaggi") e vengono qui introdotti come terzo contenuto della community.

## What Changes

- **Database (migration SQL)**: nuove tabelle `public.polls`, `public.poll_options` e `public.poll_votes` con chiave esterna composita che lega ogni voto a un'opzione realmente appartenente al proprio sondaggio; trigger per `updated_at`, per l'immutabilità di autore e scelta multipla e per l'unicità del voto nella scelta singola; Row Level Security su tutte e tre le tabelle; funzioni `create_poll_with_options` e `set_poll_votes` (`SECURITY INVOKER`) per le scritture atomiche; vista `feed_items` (`security_invoker`) che unisce post e sondaggi.
- **Feed misto su `/`**: lettura paginata su `feed_items` (20 elementi, cursore `(created_at DESC, id DESC)`), filtro `Tutti | Post | Sondaggi`, dettagli dei sondaggi (opzioni, voti con identità dei votanti) caricati in batch e firma unica di tutti gli avatar della pagina.
- **Server Actions**: `createPoll`, `votePoll`, `updatePoll`, `togglePollClosed` e `deletePoll`, con sessione, validazione e autorizzazione autore/admin verificate sul server e applicate anche dal database tramite RLS e trigger.
- **UI mobile-first**: composer unico con switch `Post | Sondaggio` e nuovo `PollComposer`; `PollCard` con badge di stato, voto interattivo, barre percentuali, totale dei votanti unici, dettaglio "Vedi votanti" e menu azioni (Modifica, Chiudi/Riapri, Elimina con conferma).
- **Amministrazione**: nuova pagina `/admin/polls` con filtri `Tutti | Aperti | Chiusi`, autore, stato, numero di votanti e azioni rapide, collegata dalla navigazione admin.
- **Tipi, test e documentazione**: `lib/supabase/database.types.ts` rigenerato dal database; test SQL, Node, REST e Playwright affiancati ai gruppi di lavoro che li introducono; README aggiornato.
- **Fuori scope**: sondaggi anonimi, opzioni aggiunte da utenti diversi dall'autore, commenti sui sondaggi, notifiche push e configurazione PWA. La pagina profilo `/u/[username]` resta limitata ai post.

## Capabilities

### New Capabilities

- `group-polls`: contratto dei dati dei sondaggi (tabelle, vincoli, chiave esterna composita), integrità e transazioni (trigger, funzioni `create_poll_with_options` e `set_poll_votes`), stato aperto/chiuso, autorizzazioni con RLS, azioni di creazione, voto, modifica, chiusura/riapertura ed eliminazione, composer e scheda del sondaggio nel feed.
- `mixed-feed`: feed cronologico unico di post e sondaggi con paginazione a cursore stabile e filtro per tipo, caricamento in batch dei dettagli dei sondaggi e firma unica degli avatar, barra filtri e composer unico con switch; comprende la vista `feed_items`.
- `admin-poll-management`: pagina `/admin/polls` riservata agli amministratori con elenco, filtri di stato, numero di votanti e azioni rapide, più il collegamento nella navigazione admin.

### Modified Capabilities

Nessuna. `openspec/specs/` contiene solo `admin-profile-editing`, `profile-avatars` e `user-profiles`. La capability `shared-feed`, i cui requisiti "Feed cronologico con cursore stabile" e "Feed mobile-first e gestione accessibile" cambiano con questo change, non è presente nell'inventario principale: la sua delta esiste soltanto in `openspec/changes/archive/2026-12-05-feed-and-media/specs/shared-feed/spec.md`. I requisiti che li sostituiscono sono quindi introdotti come nuova capability `mixed-feed` invece che come delta `MODIFIED` su un percorso inesistente. I requisiti di `user-profiles` restano validi: le card del feed, compresa quella dei sondaggi, continuano a mostrare avatar e nome dell'autore collegati a `/u/[username]`.

## Impact

- **Database**: nuova migration in `supabase/migrations/`, con timestamp successivo a `20261205174500_user_profiles.sql`. Come per i change precedenti si applica una volta dal SQL Editor del progetto di sviluppo (`npm run db:migrate` esegue solo la migration auth iniziale) e i tipi si rigenerano con `npm run db:types`.
- **Tipi**: `lib/supabase/database.types.ts` acquista tre tabelle (`polls`, `poll_options`, `poll_votes`), la vista `feed_items` e le due funzioni; le fixture tipizzate dei test esistenti vanno allineate.
- **Query del feed**: `getFeedPage` in `lib/feed/queries.ts` passa dalla tabella `posts` alla vista `feed_items`; `FeedPage.posts` diventa `FeedPage.items`, unione di `FeedPost` e `FeedPoll`, con la nuova opzione `filter` (`all | post | poll`). Consumatori da aggiornare: `app/actions/feed.ts`, `app/page.tsx`, `app/components/feed-list.tsx`, `lib/profile/queries.ts` e `app/u/[username]/page.tsx`.
- **Nuovi moduli**: `lib/polls/` (tipi, validazione, query), `app/actions/polls.ts`, i componenti `PollComposer`, `PollCard`, `PollEditForm`, lo switch del composer, la barra filtri, il pannello `AdminPollsPanel` e la pagina `app/admin/polls/page.tsx`.
- **File modificati**: `app/components/site-header.tsx` (collegamento admin), `app/components/feed-list.tsx`, `app/page.tsx`, `package.json` (script di test), `README.md`.
- **Invariati**: `proxy.ts` (`/admin/polls` è già coperto dalla guardia su `/admin/*`), la configurazione Auth, i bucket Storage. Le nuove Actions usano il client cookie dell'utente che le invoca, mai la chiave `service_role`: RLS e trigger restano la barriera finale anche davanti a un bug dell'interfaccia.
- **Test**: da aggiornare `lib/feed/queries.test.ts`, `lib/profile/queries.test.ts` e `app/pages.test.ts`; da aggiungere il test SQL dei sondaggi, `scripts/supabase-polls-rls.mjs`, i test Node di validazione, query e Actions e `scripts/polls-ui.mjs` (Playwright a 320 CSS pixel).
- **Nessuna** dipendenza o variabile d'ambiente nuova.

### Ipotesi da confermare

Richiesta e codice non fissano questi punti; il piano assume quanto segue e va corretto prima dell'implementazione se una scelta è diversa.

1. **Risultati sempre visibili**: barre, conteggi e dettaglio dei votanti sono mostrati anche prima che il visitatore voti e anche sui sondaggi aperti. L'alternativa (nascondere i risultati finché l'utente non vota o il sondaggio non si chiude) richiede solo di cambiare il requisito "Risultati e votanti nella scheda".
2. **Base della percentuale**: la percentuale di ogni opzione è calcolata sul totale dei voti espressi, così le barre sommano a 100% anche nella scelta multipla; accanto compare comunque il totale dei votanti unici.
3. **Pagina profilo**: `/u/[username]` continua a elencare soltanto i post e il conteggio dell'intestazione conta solo i post.
4. **Chi può votare**: ogni membro autenticato, autore del sondaggio compreso.
5. **Trigger un po' più ampio**: il trigger di `polls` è `BEFORE INSERT OR UPDATE`, sul modello di `posts_protect_fields`. Oltre a quanto richiesto rende immutabili `id` e `created_at` e fissa `created_at` all'orologio del server all'inserimento, così un sondaggio non si può retrodatare nel feed tramite API diretta.
6. **Opzioni senza privilegi di scrittura**: su `poll_options` il ruolo `authenticated` riceve solo `SELECT` e `INSERT`; l'eliminazione resta possibile solo in cascata dall'eliminazione del sondaggio.
7. **Controlli aggiuntivi nelle funzioni database**: `create_poll_with_options` rifiuta anche le opzioni duplicate dopo trim e `set_poll_votes` serializza le chiamate concorrenti sullo stesso sondaggio. Sono rinforzi coerenti con la validazione server, non nuove funzionalità.
8. **Elenco admin senza paginazione**: `/admin/polls` mostra tutti i sondaggi; adeguato a una community chiusa, da rivalutare se i sondaggi crescono molto.
