# Design

## Context

Vedere [proposal.md](./proposal.md) per motivazione, perimetro e ipotesi da confermare, e [specs/](specs/) per i contratti osservabili.

Fatti rilevanti, verificati nel codice:

- Le migration in `supabase/migrations/` sono una transazione unica (`BEGIN`/`COMMIT`), abilitano la RLS esplicitamente, usano `REVOKE ALL ... FROM PUBLIC, anon, authenticated` seguito da `GRANT` mirati e scrivono le policy con `(SELECT auth.uid())` e `(SELECT public.is_admin())`. I trigger di protezione (`protect_post_fields` in [feed_and_media](../../../supabase/migrations/20261129223000_feed_and_media.sql), `protect_profile_fields` in [user_profiles](../../../supabase/migrations/20261205174500_user_profiles.sql)) sono `SECURITY INVOKER` con `search_path`, alzano `42501` e hanno `REVOKE`/`GRANT EXECUTE` espliciti.
- [scripts/supabase-db.mjs](../../../scripts/supabase-db.mjs): `npm run db:migrate` applica solo la migration auth iniziale, le successive si applicano una volta dal SQL Editor; `npm run db:types` riscrive `lib/supabase/database.types.ts`, dove oggi `Views` è vuoto e `Functions` contiene solo `is_admin`.
- I test SQL in `supabase/tests/*.sql` girano in `BEGIN`/`ROLLBACK` con fixture in tabelle temporanee, `pg_temp.assert_true`, `pg_temp.expect_error(statement, sqlstate)` e `pg_temp.set_identity(uuid, ruolo)` più `SET LOCAL ROLE authenticated` per simulare il JWT. I test REST in `scripts/supabase-*-rls.mjs` usano [scripts/supabase-test-helpers.mjs](../../../scripts/supabase-test-helpers.mjs) (utenti temporanei, `signIn`, `request` con `Prefer: return=representation`, `cleanupTestUsers` che elimina l'utente Auth e verifica la cascata su `profiles`).
- [lib/feed/queries.ts](../../../lib/feed/queries.ts): `getFeedPage(cursor, { authorId })` pagina 20+1 su `posts` con cursore `(created_at, id)` (i microsecondi sono conservati), incorpora `author:profiles!posts_author_id_fkey(username, display_name, avatar_path, theme_color)`, firma in batch foto e avatar con `signPaths` ([lib/supabase/signed-urls.ts](../../../lib/supabase/signed-urls.ts)) e calcola `nextCursor` dall'ultimo post caricato. `FeedPost = Tables<"posts"> & { author, imageUrl, imageError }` e `FeedPage = { posts, nextCursor }`.
- [app/actions/feed.ts](../../../app/actions/feed.ts) espone `loadFeedPage(cursor, authorId)` e `getFeedPost(postId)`. [app/components/feed-list.tsx](../../../app/components/feed-list.tsx) è un client component che incorpora `PostComposer`, gestisce paginazione, merge e aggiornamento per id, e accetta `authorId`, `showComposer`, `emptyMessage`: [app/u/[username]/page.tsx](../../../app/u/[username]/page.tsx) lo riusa così com'è per elencare i soli post dell'utente e [lib/profile/queries.ts](../../../lib/profile/queries.ts) chiama `getFeedPage(undefined, { authorId })`.
- [app/page.tsx](../../../app/page.tsx) (`force-dynamic`) non legge `searchParams`; [app/components/site-header.tsx](../../../app/components/site-header.tsx) mostra ai soli admin "Gestione utenti" e "Pulizia post". [proxy.ts](../../../proxy.ts) richiede `role = 'admin'` per `/admin/*`.
- Le Actions ([app/actions/posts.ts](../../../app/actions/posts.ts), [app/actions/profile.ts](../../../app/actions/profile.ts), [app/actions/admin.ts](../../../app/actions/admin.ts)) rileggono l'identità con `getCurrentProfile()` o `requireAdmin()` ([lib/auth/session.ts](../../../lib/auth/session.ts)), usano il client cookie `createClient("read-write")` e mai `service_role`, restituiscono esiti discriminati (`ok: false` con `code`), condizionano le scritture su `updated_at` letto in precedenza (`conflict` a zero righe) e chiamano `revalidatePath`.
- La validazione ([lib/feed/validation.ts](../../../lib/feed/validation.ts), [lib/profile/validation.ts](../../../lib/profile/validation.ts)) accetta `unknown`, conta i caratteri con `Array.from(value).length` (code point, come `char_length` in PostgreSQL) e restituisce `fieldErrors` per campo; i tipi di esito stanno in `lib/*/action-types.ts`.
- UI: le classi `field`, `button` e `link` in [app/globals.css](../../../app/globals.css) hanno target minimo `min-h-11`; `PostCard` usa `<details>` per il menu "Azioni", un form inline per la modifica, `window.confirm` per l'eliminazione e `role="alert"`/`role="status"` con `aria-live`; `Avatar` mostra immagine o iniziali; `ThemeSelector` usa `radiogroup` con `aria-checked`.
- PostgREST: un `RAISE EXCEPTION ... USING ERRCODE = 'P0001'` diventa HTTP 400 con corpo `{ code, message }`; gli errori della classe `23` (vincoli) diventano HTTP 409; `42501` diventa 403 per `authenticated`. Le viste con `security_invoker = true` richiedono PostgreSQL 15, disponibile nei progetti Supabase correnti.
- Inventario OpenSpec: `openspec/specs/` contiene solo `admin-profile-editing`, `profile-avatars` e `user-profiles`; `shared-feed` esiste soltanto come delta archiviata.

## Goals / Non-Goals

**Goals:**

- Il database è l'arbitro finale: vincoli, trigger e RLS valgono anche con chiamate REST dirette, mentre le Actions aggiungono messaggi leggibili e autorizzazioni esplicite.
- Le scritture composte (creazione con opzioni, sostituzione della scheda di voto) avvengono in un'unica transazione con i privilegi di chi chiama.
- Una sola implementazione del caricamento dei dettagli di un sondaggio e della firma in batch degli avatar, riusata da feed, scheda singola ed elenco admin.
- Restare nei pattern esistenti: esiti discriminati, validazione su `unknown`, log senza segreti, client cookie per le mutazioni, UI utilizzabile a 320 CSS pixel e con la tastiera.
- Non regredire feed dei post, pagina profilo, navigazione e test Playwright esistenti.

**Non-Goals:**

- Sondaggi nella pagina profilo, commenti, notifiche, opzioni aggiunte dopo la creazione, voto anonimo.
- Paginazione o ricerca dell'elenco admin.
- Ricostituire l'inventario OpenSpec mancante (`shared-feed`): segnalato nel proposal, fuori dal perimetro.
- Modifiche a `proxy.ts`, alla configurazione Auth, ai bucket Storage; nuove dipendenze o variabili d'ambiente.

## Decisions

### 1. Schema, chiave esterna composita e privilegi

Nuovo file `supabase/migrations/<timestamp>_polls_and_voting.sql`, successivo a `20261205174500_user_profiles.sql` e in un'unica transazione:

- `public.polls`: `id`, `author_id` (FK `profiles`, `ON DELETE CASCADE`), `question`, `description`, `allow_multiple` (`NOT NULL DEFAULT false`), `closes_at`, `closed_at`, `created_at`, `updated_at`, con i vincoli nominati `polls_question_length` (`char_length(trim(question)) BETWEEN 3 AND 300`) e `polls_description_length`, e l'indice `polls_created_at_idx (created_at DESC, id DESC)`.
- `public.poll_options`: `UNIQUE (poll_id, position)` e `UNIQUE (id, poll_id)`, con `position` limitato a 0-9 dal vincolo `poll_options_position_range`. La seconda unicità esiste solo come target della chiave esterna composita.
- `public.poll_votes`: `PRIMARY KEY (poll_id, option_id, user_id)`, `FOREIGN KEY (option_id, poll_id) REFERENCES public.poll_options (id, poll_id) ON DELETE CASCADE` e `user_id` verso `profiles` con `ON DELETE CASCADE`. In più l'indice `poll_votes_user_id_idx (user_id)`: ogni foreign key beneficia di un indice sulla colonna riferente, altrimenti l'eliminazione di un profilo scansionerebbe i voti.
- Privilegi: `polls` ottiene `SELECT, INSERT, UPDATE, DELETE` per `authenticated`; `poll_options` soltanto `SELECT, INSERT`; `poll_votes` `SELECT, INSERT, DELETE`. `service_role` mantiene `ALL`, come nelle altre tabelle.

Le opzioni sono immutabili a due livelli: nessuna policy `UPDATE`/`DELETE` e nessun privilegio di scrittura oltre a `INSERT`. Questo non impedisce l'eliminazione in cascata, perché le azioni referenziali di PostgreSQL aggirano la RLS e sono eseguite con i privilegi del proprietario della tabella: eliminando il proprio sondaggio, l'autore rimuove opzioni e voti anche senza `DELETE` su `poll_options`. Il test REST lo verifica esplicitamente.

Alternativa scartata: concedere `DELETE` su `poll_options` con una policy soltanto per admin. Aprendo una scrittura diretta sulle opzioni dopo che sono arrivati voti, renderebbe possibile alterare un sondaggio in corso.

### 2. Trigger: campi protetti e scelta singola

`public.protect_poll_fields()` con il trigger `polls_protect_fields BEFORE INSERT OR UPDATE`, stessa convenzione di `protect_post_fields`: in inserimento fissa `created_at` e `updated_at` a `clock_timestamp()`; in aggiornamento alza `42501` se cambiano `id`, `created_at`, `author_id` o `allow_multiple`, poi imposta `updated_at` a `clock_timestamp()`. È il trigger `BEFORE UPDATE` richiesto, esteso a `INSERT` per non lasciare retrodatazioni (ipotesi 5 del proposal).

`public.enforce_poll_single_choice()` con il trigger `poll_votes_single_choice BEFORE INSERT` su `public.poll_votes`:

1. acquisisce un advisory lock di transazione per sondaggio, `pg_advisory_xact_lock(hashtext('poll:' || NEW.poll_id::text))`;
2. legge `allow_multiple` del sondaggio;
3. se la scelta è singola e esiste già un voto dello stesso utente su un'opzione diversa dello stesso sondaggio, alza `23514`.

Il lock serve a rendere valido il controllo sotto concorrenza: senza, due richieste simultanee dello stesso utente potrebbero entrambe non vedere il voto dell'altra. Non è un `SELECT ... FOR UPDATE` sulla riga di `polls` perché la funzione è `SECURITY INVOKER` e la lettura passa dalla RLS di `polls`: per un membro che non è l'autore la riga potrebbe non essere visibile secondo la policy `UPDATE`, rendendo il lock silenziosamente inefficace. L'advisory lock non dipende da privilegi né da policy.

Alternativa scartata: un indice univoco parziale. Non esprime "un voto per utente soltanto nella scelta singola" senza duplicare `allow_multiple` nei voti.

### 3. Funzioni database: esecuzione invoker, errori e serializzazione

`create_poll_with_options` e `set_poll_votes` sono `LANGUAGE plpgsql`, `SECURITY INVOKER`, `SET search_path = public`, con `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon` e `GRANT EXECUTE ... TO authenticated, service_role`. Con `SECURITY INVOKER` ogni istruzione interna passa da RLS e policy come una chiamata diretta, e l'intero corpo è una sola transazione: un errore in un punto annulla anche le righe già inserite.

`create_poll_with_options(p_question, p_description, p_allow_multiple, p_closes_at, p_options) RETURNS uuid`:

1. `auth.uid()` nullo: errore `42501`.
2. `p_options` nullo o con cardinalità fuori da 2-10: errore.
3. Etichette ripulite con `btrim`; un'etichetta vuota o due identiche: errore.
4. `p_closes_at` già trascorso: errore.
5. `INSERT` del sondaggio con l'identità corrente come autore, `RETURNING id INTO`.
6. `INSERT` delle opzioni con `unnest(...) WITH ORDINALITY`, posizione pari all'ordinalità meno uno: la policy `INSERT` di `poll_options` passa perché il sondaggio appena inserito è visibile nella stessa transazione.
7. `RETURN` dell'id.

`set_poll_votes(p_poll_id, p_option_ids) RETURNS integer`:

1. `auth.uid()` nullo: `42501`; `p_option_ids` nullo: errore.
2. Stesso advisory lock del trigger, così due chiamate sullo stesso sondaggio sono serializzate e la seconda vede gli effetti della prima.
3. Legge il sondaggio con `closed_at IS NULL AND (closes_at IS NULL OR closes_at > now())`; se non esiste, errore `poll_closed`.
4. Rimuove duplicati e `NULL` dall'elenco; con scelta singola e più di un'opzione, errore.
5. Verifica che ogni opzione appartenga al sondaggio; altrimenti errore, prima di toccare i voti.
6. `DELETE` dei voti dell'utente corrente sul sondaggio, poi `INSERT` dei nuovi.
7. `RETURN` del numero di voti registrati, zero per un ritiro.

Il `DELETE` e l'INSERT passano dalle policy di `poll_votes`, che richiedono entrambi un sondaggio aperto.

**Contratto d'errore.** Ogni errore applicativo è un `RAISE EXCEPTION ... USING ERRCODE = 'P0001'` il cui messaggio è un token costante e non un testo per l'utente: `poll_invalid_options`, `poll_invalid_closes_at`, `poll_closed`, `poll_ballot_invalid`, `poll_option_invalid`. PostgREST li restituisce come `{ code: "P0001", message: "<token>" }` con HTTP 400 e `supabase-js` li espone come `error.code` ed `error.message`; l'azione server traduce il token in un messaggio italiano. Così il riconoscimento non dipende dalla formulazione di un testo localizzato e i test REST possono confrontare il token. Si scartano gli SQLSTATE della classe `55`, che PostgREST riporterebbe come HTTP 500.

La migration termina con `NOTIFY pgrst, 'reload schema';` perché la vista e le funzioni compaiano nella cache dello schema di PostgREST.

### 4. Vista `feed_items` e paginazione in due fasi

```sql
CREATE VIEW public.feed_items WITH (security_invoker = true) AS
SELECT 'post'::text AS item_type, id AS item_id, author_id, created_at FROM public.posts
UNION ALL
SELECT 'poll'::text, id, author_id, created_at FROM public.polls;
```

`security_invoker = true` fa valere la RLS di `posts` e `polls` per chi interroga: un anonimo non ottiene righe anche se la vista appartiene a `postgres`. La vista concede `SELECT` ai soli `authenticated` e tutto a `service_role`.

`getFeedPage(cursor, { filter, authorId })` legge in due fasi:

- **Fase 1**, sulla vista: `select("item_type, item_id, created_at")`, ordinamento `created_at DESC, item_id DESC`, `limit(21)`, filtro `item_type` quando `filter` è `post` o `poll` e il predicato `.or(...)` del cursore identico a quello attuale. `nextCursor` è calcolato dall'ultima riga di questo elenco, anche se il dettaglio corrispondente non viene più trovato: così un elemento eliminato nel frattempo non sposta la pagina successiva.
- **Fase 2**, in parallelo: post per id con la `FEED_POST_SELECT` esistente; sondaggi per id con l'autore incorporato (`author:profiles!polls_author_id_fkey(...)`); opzioni con `poll_id in (...)`; voti con `poll_id in (...)` e `user:profiles!poll_votes_user_id_fkey(username, display_name, avatar_path, theme_color)`. Le righe sono riordinate in memoria secondo la fase 1; un dettaglio mancante viene omesso.

Due fasi invece di una incorporazione diretta perché la vista, essendo una `UNION`, non ha chiavi esterne verso `posts` o `polls`: PostgREST non può navigare da `feed_items` ai dettagli. Caricare per id usa soltanto relazioni a colonna singola già adoperate dal codice e non dipende dall'incorporazione attraverso la chiave esterna composita.

`authorId` forza il filtro a `post`: `getProfileByUsername` e la pagina profilo mantengono il comportamento attuale senza modifiche.

Prestazioni: ogni ramo della `UNION ALL` è indicizzato su `(created_at DESC, id DESC)`, quindi ordinamento, limite e predicati del cursore possono scendere in entrambi i rami, e il filtro `item_type` rende falso il ramo escluso. Il piano va confermato con `EXPLAIN` sul progetto di sviluppo.

### 5. Tipi condivisi e caricamento dei dettagli del sondaggio

- `lib/feed/types.ts`, senza `server-only`: `FeedCursor`, `parseFeedCursor`, `isUuid`, `FeedAuthor` spostati da `lib/feed/queries.ts`, che li riesporta per non toccare gli import esistenti, più `FeedFilter` (`all | post | poll`) e `parseFeedFilter`. La separazione evita un import circolare tra `lib/feed/queries.ts` e `lib/polls/queries.ts`.
- `lib/polls/queries.ts`, server-only. `loadPollDetails(client, polls, viewerId)` riceve righe di `polls` con l'autore già incorporato, carica opzioni e voti con due query e restituisce i `FeedPoll` completi; `withSignedAvatars(polls, signed)` applica gli URL firmati a autore e votanti. Tre consumatori: `getFeedPage` per il feed, `getFeedPoll(pollId)` per una scheda singola e le Actions che restituiscono lo stato aggiornato, `getAdminPolls(status)` per l'elenco admin.
- `FeedPoll` espone `itemType: "poll"`, le colonne di `polls`, `author`, `options` (in posizione, ciascuna con `voteCount` e `voters`), `voterCount` (utenti distinti), `totalVotes`, `myVotes` (opzioni votate dal visitatore) e `isOpen`. `FeedPost` acquista soltanto `itemType: "post"`; `FeedPage` diventa `{ items: FeedItem[], nextCursor }` con `FeedItem = FeedPost | FeedPoll`.
- Conteggi calcolati in memoria dai voti già caricati: nessuna query aggiuntiva e nessuna vista di aggregazione.

Firma degli avatar: in `getFeedPage` i percorsi di autori dei post, autori dei sondaggi e votanti sono uniti e deduplicati in una sola chiamata `signPaths(client, "avatars", ...)`; le foto dei post restano nell'unica chiamata su `post-images`. `getFeedPoll` firma allo stesso modo gli avatar della scheda.

### 6. Tipi di esito e validazione

`lib/polls/action-types.ts`: `PollField = "question" | "description" | "options" | "closesAt"`; `PollActionFailure` con i codici `validation`, `unauthenticated`, `profile_missing`, `forbidden`, `auth`, `database`, `not_found`, `conflict` e il nuovo `poll_closed`. Esiti: `createPoll` restituisce `{ ok: true, pollId }`, `votePoll`, `updatePoll` e `togglePollClosed` restituiscono `{ ok: true, poll: FeedPoll }`, `deletePoll` restituisce `{ ok: true, pollId }`.

`lib/polls/validation.ts`, sul modello di `lib/profile/validation.ts`:

| Campo | Regola |
| --- | --- |
| `question` | stringa, trim, 3-300 code point |
| `description` | assente o `null` diventa `null`; al massimo 1000 code point prima del trim; vuota dopo trim diventa `null` |
| `options` | array di 2-10 stringhe, trim, 1-120 code point, distinte dopo trim |
| `allowMultiple` | booleano; assente vale `false` |
| `closesAt` in creazione | assente o `null` diventa `null`; altrimenti data valida strettamente futura rispetto all'orologio del server, salvata in ISO UTC |
| `closesAt` in modifica | assente lascia invariato; `null` rimuove la scadenza; uguale al valore corrente è accettato anche se trascorso; qualsiasi altro valore deve essere futuro |
| voto | `pollId` UUID; `optionIds` array di al massimo 10 UUID, deduplicati |

La regola "scadenza invariata accettata" permette di correggere la domanda di un sondaggio scaduto senza riaprirlo per sbaglio, sul modello dello username invariato della modifica admin dei profili.

### 7. Server Actions

Tutte in `app/actions/polls.ts`, con `getCurrentProfile()` prima di qualsiasi lettura o scrittura e il client cookie `read-write`. Un helper interno carica il sondaggio (`id, author_id, closes_at, closed_at, updated_at`) e restituisce `not_found` se assente oppure `forbidden` se il chiamante non è l'autore né un admin: la stessa regola è poi applicata dalla RLS sull'UPDATE o sul DELETE effettivo.

- **`createPoll(input)`**: validazione, poi `client.rpc("create_poll_with_options", { p_question, p_description, p_allow_multiple, p_closes_at, p_options })`. I token `P0001` diventano errori di validazione con messaggio italiano, `42501` diventa `forbidden`, il resto `database`. `revalidatePath("/")` e restituisce `pollId`.
- **`votePoll(pollId, optionIds)`**: validazione degli id e `client.rpc("set_poll_votes", { p_poll_id, p_option_ids })`. `poll_closed` diventa `{ ok: false, code: "poll_closed", message: "Il sondaggio è chiuso o scaduto." }`. Nessuna lettura preventiva dello stato: la funzione database è l'arbitro, così non esiste una finestra tra controllo e scrittura. A successo restituisce il `FeedPoll` ricaricato con `getFeedPoll`. Senza `revalidatePath`: la pagina è `force-dynamic` e la scheda si aggiorna con lo stato restituito.
- **`updatePoll(pollId, input)`**: helper di autorizzazione, validazione con la `closes_at` corrente, poi `UPDATE` di `question`, `description` e `closes_at` condizionato su `id` e su `updated_at` letto in precedenza; zero righe dà `conflict`. `23514` e `42501` diventano `validation`. `revalidatePath("/")` e `/admin/polls`; restituisce il sondaggio aggiornato.
- **`togglePollClosed(pollId, shouldClose)`**: helper di autorizzazione. In chiusura imposta `closed_at` all'istante del server. In riapertura imposta `closed_at = null` e, se `closes_at` è già trascorsa, anche `closes_at = null`. Se lo stato è già quello richiesto non scrive affatto, così l'istante di chiusura originale non si sposta; altrimenti UPDATE con la stessa condizione su `updated_at`. Revalidate e stato aggiornato come sopra.
- **`deletePoll(pollId)`**: helper di autorizzazione, `DELETE` condizionato su `id` e `updated_at` con `select("id")`; errore `database`, zero righe `conflict`. Opzioni e voti spariscono per cascata nel database. Nessun file Storage è coinvolto: niente manifest, compensazioni o esito parziale come per i post.
- **`getFeedPoll(pollId)`**: azione di sola lettura che espone `getFeedPoll` alla scheda, come `getFeedPost` per i post.

### 8. Filtro del feed nell'indirizzo

Il filtro vive in `/?filter=all|post|poll`. `app/page.tsx` legge `searchParams` (una `Promise` in Next.js 16, come già `params`), lo normalizza con `parseFeedFilter` e renderizza lato server la prima pagina già filtrata. La barra è un Server Component con tre `Link` e `aria-current="page"` sull'attivo; `FeedList` riceve `filter` e viene montato con `key={filter}`, così cambiare filtro azzera elenco e cursore senza logica client aggiuntiva. "Carica altri" e gli aggiornamenti passano il filtro a `loadFeedPage(cursor, authorId, filter)`.

Alternativa scartata: stato client con ricaricamento manuale. Perderebbe il filtro al refresh, non sarebbe collegabile e duplicherebbe il caricamento della prima pagina già fatto dal server.

Dopo una pubblicazione, `FeedList` rinfresca la prima pagina con il filtro attivo; se il tipo pubblicato è escluso dal filtro, il messaggio di conferma lo indica ("Sondaggio pubblicato. Seleziona \"Tutti\" o \"Sondaggi\" per vederlo.").

### 9. Composer unico

`ComposerTabs` (client) possiede lo stato `post | sondaggio` e rende lo switch con `role="radiogroup"` e `aria-checked`, sul pattern di `ThemeSelector`. Entrambi i composer restano montati e quello inattivo riceve l'attributo `hidden`: la bozza resta in memoria e il contenuto nascosto è fuori dall'albero di accessibilità. L'intestazione "Condividi con il gruppo" passa al contenitore.

Le etichette di `PollComposer` sono volutamente distinte da quelle di `PostComposer`: "Domanda" contro "Testo", "Pubblica sondaggio" contro "Pubblica". I selettori di [scripts/feed-ui.mjs](../../../scripts/feed-ui.mjs) (`getByLabel("Testo", { exact: true })`, `getByRole("button", { name: "Pubblica", exact: true })`) continuano così a risolvere un solo elemento.

Scadenza: `<input type="datetime-local">` con `min` pari all'istante corrente nel fuso del browser. `new Date(value)` interpreta il valore come ora locale e `.toISOString()` produce l'istante in ISO UTC inviato all'azione. Per precompilare il campo si formattano a mano i campi locali di `Date`, mai `toISOString()` sul valore locale, che sposterebbe l'ora del fuso.

### 10. `PollCard` e `PollEditForm`

- **Intestazione**: `Avatar` e nome dell'autore verso `/u/[username]`, data relativa, badge di stato e badge "Scelta multipla". Il badge "Aperto" riporta la scadenza relativa ("scade tra 3 giorni"); "Chiuso" copre chiusura manuale e scadenza.
- **Stato sul client**: aperto solo se `poll.isOpen` e, quando `closes_at` esiste, non è ancora trascorsa secondo l'orologio del browser. Un sondaggio che scade con la pagina aperta passa da solo a chiuso al successivo rendering, senza timer; il server resta comunque l'arbitro del voto.
- **Opzioni**: ciascuna è un pulsante con `aria-pressed`. A scelta singola la pressione invia subito il voto; premere l'opzione già votata invia un elenco vuoto e ritira. A scelta multipla la selezione è locale finché non si preme "Salva voto", abilitato solo se la selezione differisce dai voti salvati. Durante una richiesta tutte le opzioni sono disabilitate e `aria-busy` è esposto. A `poll_closed` la scheda si ricarica e diventa non interattiva.
- **Risultati**: sempre visibili. Barra, numero di voti e percentuale arrotondata di ogni opzione, calcolata su `totalVotes`; totale dei votanti unici sotto l'elenco. Sotto ogni opzione un `<details>` con "Vedi votanti (N)" e l'elenco di `Avatar` e nome verso il profilo; con zero voti compare "Nessun votante" senza dettaglio.
- **Menu azioni**: `<details>` "Azioni" come in `PostCard`, visibile solo ad autore e admin. Modifica sostituisce il corpo della scheda con `PollEditForm`; "Chiudi sondaggio" o "Riapri sondaggio" secondo lo stato; Elimina con `window.confirm`.
- **`PollEditForm`** (client) è condiviso con l'elenco admin: domanda con contatore su 300, descrizione con contatore su 1000, scadenza con "Rimuovi scadenza", "Salva modifiche" e "Annulla". Il form invia la `closes_at` memorizzata finché il campo non viene toccato, così il confronto con il valore corrente non dipende dalla precisione al minuto del controllo.

`formatRelativeDate` viene estratto da `post-card.tsx` in `lib/relative-date.ts`, senza `server-only`, e riusato da entrambe le card: il comportamento di `PostCard` non cambia.

### 11. Pagina `/admin/polls`

- `app/admin/polls/page.tsx` (`force-dynamic`): `requireAdmin()` prima di ogni query, con redirect al login o alla home come le altre pagine admin; legge `searchParams.stato` (`all | open | closed`), chiama `getAdminPolls(status)` e renderizza filtri e `AdminPollsPanel`. Anche i filtri sono `Link` verso `?stato=`, con lo stesso approccio del feed.
- `getAdminPolls(status)` in `lib/polls/queries.ts`: chiama `requireAdmin()` al proprio interno, quindi è sicura anche se riusata altrove. Legge i sondaggi con l'autore incorporato dal più recente, applica il filtro di stato con `closed_at.is.null` e `closes_at.gt.<now>` per gli aperti e il complemento per i chiusi, carica in una seconda query i `poll_id, user_id` dei voti e conta in memoria i votanti distinti per sondaggio, firma in batch gli avatar degli autori. Nessuna paginazione (ipotesi 8 del proposal).
- `AdminPollsPanel` (client): una riga per sondaggio con domanda, badge, autore, data di creazione, scadenza o chiusura, numero di votanti e le azioni "Modifica", "Chiudi sondaggio"/"Riapri sondaggio" ed "Elimina". Dopo un'azione riuscita chiama `router.refresh()`, come già `FeedList` nella pagina profilo: il server rilegge l'elenco con il filtro corrente e una riga riaperta o eliminata cambia sezione da sola. Modifica usa `PollEditForm` in linea.

Conteggio in memoria invece di una vista di aggregazione: PostgREST non esprime `count(distinct user_id)` e una vista aggiuntiva sarebbe un oggetto in più da mantenere e tipizzare; in una community chiusa il volume è limitato.

### 12. Navigazione

`SiteHeader` aggiunge per i soli admin "Gestione sondaggi" verso `/admin/polls`, tra "Gestione utenti" e "Pulizia post". `proxy.ts` non cambia.

## Risks / Trade-offs

- [`shared-feed` assente dall'inventario principale] -> I requisiti del feed nascono in `mixed-feed`; la delta archiviata di `shared-feed` va letta come superata per "Feed cronologico con cursore stabile" e "Feed mobile-first e gestione accessibile". Se più avanti si ricostituisce `shared-feed`, i due requisiti vanno riconciliati con `mixed-feed`.
- [Due voti su scelta singola in un unico statement] -> Il trigger `BEFORE INSERT` non vede le righe inserite dallo stesso statement: una chiamata REST artigianale con due righe su un sondaggio a scelta singola non viene intercettata. L'app passa sempre da `set_poll_votes`, che controlla la cardinalità; i conteggi usano i votanti distinti, quindi il totale votanti resta corretto. Possibile seguito: un trigger `AFTER INSERT` con tabella di transizione.
- [Sondaggi senza opzioni via REST diretto] -> La policy `INSERT` di `polls` consente a un membro di creare un sondaggio senza opzioni fuori dall'app. La scheda lo mostra con "Nessuna opzione disponibile", senza controlli di voto, e l'admin può eliminarlo dall'elenco.
- [Voto e chiusura concorrenti] -> Un voto processato un istante prima della chiusura può riuscire: il sondaggio era aperto quando è stato valutato. Accettabile, e comunque bloccato dalle policy di `poll_votes` appena la chiusura è commitata.
- [Orologio del server e del client] -> La validazione della scadenza usa l'orologio del server nell'azione e `now()` nel database; il client serve solo a non offrire il voto su un sondaggio scaduto. Un errore del client produce al più il messaggio "chiuso o scaduto".
- [Payload dei votanti] -> Ogni scheda porta tutti i votanti con profilo. Con 20 elementi per pagina e una community chiusa il volume è basso; da rivalutare con gruppi grandi.
- [Vista `UNION ALL` e piano di esecuzione] -> Ordinamento e cursore dovrebbero scendere nei rami indicizzati; se `EXPLAIN` mostrasse un ordinamento completo, si valuterebbe una funzione SQL dedicata alla pagina.
- [Elenco admin senza paginazione] -> Legge tutti i sondaggi e i relativi voti; adeguato ora, da paginare se crescono.
- [Transizione tra gruppi di task] -> Dal gruppo 2 al gruppo 4 `npm run typecheck` è atteso che segnali `app/components/feed-list.tsx` e le fixture di `app/pages.test.ts`, non ancora allineati a `FeedPage.items`. Gli errori si chiudono nel gruppo 4; i test Node dei gruppi 2 e 3 non dipendono dal typecheck.
- [Regressione di feed, profilo e test Playwright] -> La modalità autore di `FeedList` resta a soli post; `test:feed`, `test:profile`, `test:pages`, `test:feed-ui` e `test:profile-ui` fungono da regressione. `PollCard` è un `<article>`: i test che selezionano `article` per `@username` vanno mantenuti mirati.
- [Tipi rigenerati] -> `npm run db:types` riscrive l'intero file: le fixture tipizzate vanno allineate e `npm run typecheck` deve tornare a exit code 0 prima di procedere.

## Migration Plan

1. Sul progetto Supabase di sviluppo dedicato, applicare una sola volta la nuova migration dal SQL Editor come `postgres`. Non usare `npm run db:migrate`.
2. Eseguire il nuovo test SQL e rieseguire `auth_and_roles.sql`, `feed_and_media.sql` e `user_profiles.sql` per confermare che nulla sia regredito.
3. Rigenerare i tipi con `npm run db:types` e verificare che `polls`, `poll_options`, `poll_votes`, `feed_items` e le due funzioni siano presenti.
4. Implementare nell'ordine di [tasks.md](tasks.md), eseguendo i test di ciascun gruppo; chiudere con `npm run typecheck` e `npm run build`.
5. Rollback applicativo: ridistribuire la versione precedente, che legge ancora `posts` e ignora le nuove tabelle. Non eliminare tabelle, vista o funzioni automaticamente: contengono i voti e la loro rimozione richiede backup ed esplicita autorizzazione.
