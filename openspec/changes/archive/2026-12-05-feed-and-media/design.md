# Design

## Context

Vedere [proposal.md](proposal.md) per la motivazione e [specs](specs/) per i contratti osservabili.

Il progetto usa Next.js 16 App Router, React 19, TypeScript strict e Tailwind 4. La home e una shell autenticata; `getCurrentProfile` distingue sessione, profilo mancante ed errore DB, `requireAdmin` rilegge il ruolo dal profilo e `proxy.ts` protegge gia tutti i discendenti di `/admin`. Le Actions seguono risultati discriminati, errori di campo e logging non sensibile.

La migration auth definisce `profiles`, RLS e `public.is_admin()`. I client Supabase sono gia separati fra browser, server cookie-based e admin server-only. I tipi generati non contengono `posts`. I test esistenti usano Node con mock di modulo, Playwright per pagine/UI e SQL/API per autorizzazione.

`scripts/supabase-db.mjs` applica soltanto la migration iniziale: non e un migration runner incrementale. Il nuovo SQL sara applicato una volta tramite SQL Editor sul progetto di sviluppo, senza rieseguire `db:migrate`; `db:types` e invece riutilizzabile. L'inventario principale OpenSpec e vuoto; le specifiche di `auth-and-roles` non ancora archiviate non vengono modificate.

## Goals / Non-Goals

**Goals:**
- Mantenere RLS come barriera autonoma oltre alle verifiche delle Actions.
- Non trasferire gli originali fotografici al server e non usare proxy immagini generici per gli URL OpenGraph.
- Condividere query, validazione e rimozione batch tra flussi singoli e cleanup, con risultati tipizzati.
- Garantire che l'esecuzione amministrativa non allarghi l'insieme confermato e che i risultati riflettano le operazioni effettive.

**Non-Goals:**
- Transazione distribuita atomica tra Database e API Storage, servizio di crawling, cache globale OpenGraph o ottimizzazione server di immagini arbitrarie.
- Pulizia automatica, raccolta indiscriminata di file orfani o funzionalita ulteriori rispetto al [proposal.md](proposal.md).

## Decisions

### 1. Schema e difesa Database/Storage

Una nuova migration timestamped successiva a quella auth definisce:

| Campo `public.posts` | Definizione |
| --- | --- |
| `id` | uuid PK, default `gen_random_uuid()` |
| `author_id` | uuid NOT NULL, FK `public.profiles(id)` ON DELETE CASCADE |
| `content` | text nullable, CHECK `char_length(content) <= 2000` |
| `link_url` | text nullable, CHECK prefisso `http://` o `https://` |
| `link_title`, `link_description`, `link_image_url` | text nullable |
| `image_path` | text nullable, percorso relativo al bucket |
| `created_at`, `updated_at` | timestamptz NOT NULL, default `now()` |

Il CHECK di presenza usa `NULLIF(trim(content), '') IS NOT NULL OR link_url IS NOT NULL OR image_path IS NOT NULL`. Link e percorsi vuoti non sono accettati come contenuto valido; la validazione URL completa resta anche nelle Actions. Timestamp NOT NULL e percorsi non vuoti sono precisazioni necessarie per cursori e presenza affidabili.

Indice `posts_created_at_idx (created_at DESC, id DESC)`. Un trigger BEFORE UPDATE rifiuta sempre variazioni di `author_id` e aggiorna `updated_at`; gli input pubblici non permettono di modificare `created_at` o `image_path`. Per evitare che la cancellazione di una foto rompa un altro post, aggiungere un indice unico parziale su `image_path` non nullo e impedirne variazioni dopo l'inserimento. Gli upload usano percorsi nuovi e `upsert: false`.

Abilitare RLS e concedere agli autenticati solo SELECT/INSERT/UPDATE/DELETE necessari, revocando accesso a PUBLIC/anon. Policy:
- SELECT `TO authenticated USING (true)`.
- INSERT `WITH CHECK (author_id = (SELECT auth.uid()))`.
- UPDATE `USING` e `WITH CHECK` sull'autore corrente; nessuna eccezione admin.
- DELETE autore corrente oppure `(SELECT public.is_admin())`.

Il bucket `post-images` ha `public = false`, `file_size_limit = 1048576` e `allowed_mime_types = ['image/webp', 'image/jpeg', 'image/png']`. Le policy `storage.objects` includono sempre `bucket_id = 'post-images'`:
- SELECT a tutti gli autenticati.
- INSERT solo se `(storage.foldername(name))[1] = auth.uid()::text`.
- DELETE solo nella propria cartella oppure con `public.is_admin()`.
- Nessuna policy UPDATE: non introdurre sovrascrittura o permessi sugli altri bucket.

Rigenerare `database.types.ts` dal DB, inclusa la relazione verso profiles; niente tipi simulati o cast per aggirare errori del join. Aggiungere test SQL per vincoli, trigger, grant e matrice RLS; le verifiche dei limiti del bucket richiedono anche API Storage reali sul progetto test.

Alternativa scartata: autorizzazione soltanto nelle Actions o bucket pubblico, che lascerebbero accessi diretti non protetti.

### 2. Compressione e upload nel browser

`lib/media/compress-image.ts` opera esclusivamente nel browser. MB significa MiB: originale consentito fino a `10 * 1024 * 1024` byte, blob accettato solo se `< 1024 * 1024` byte, mentre Storage ammette fino al suo limite configurato.

Decodificare la foto, rispettarne l'orientamento visivo e disegnare su un canvas con scala `min(1, 1600 / max(width, height))`. Esportare con `toBlob('image/webp', 0.8)` e verificare MIME reale, dimensioni e peso; un encoder che restituisce PNG non e un fallback ammesso. Il canvas ricostruisce i pixel senza copiare EXIF/GPS. Originali non decodificabili, limiti superati o blob nulli producono errori tipizzati espliciti.

`PostComposer` gestisce una sola selezione, anteprima locale, compressione, upload e invio come stati distinti; revoca object URL e rilascia bitmap/canvas dopo uso, sostituzione o unmount. Percorso `<auth.uid()>/<uuid>.webp`, mai nome originale o percorso fornito liberamente. L'Action controlla segmenti, cartella e presenza dell'oggetto; la cartella propria da sola non prova che l'upload esista.

Upload riuscito e INSERT fallito: rimuovere il solo nuovo oggetto e segnalare anche eventuale fallimento della compensazione. Non eliminare file altrui o oggetti gia associati ad altri post. Il composer conserva testo/link se fallisce e consente retry esplicito.

Alternativa scartata: upload originale o libreria di compressione generica, non necessari con Canvas e incompatibili con il vincolo privacy/peso.

### 3. OpenGraph con trasporto verificato

`lib/opengraph.ts` e server-only e gira nel runtime Node, non Edge. Usare un parser HTML reale minimo, ad esempio `parse5`, per attributi in ordine variabile, entita, titolo e meta senza eseguire script. Aggiungere una dipendenza diretta solo nell'implementazione, dopo la scelta, con manifest/lockfile coerenti. Niente regex come parser HTML.

Per il trasporto usare `node:http`/`node:https` con lookup vincolato agli indirizzi verificati, invece del `fetch` globale con doppia risoluzione DNS. Usare un parser IP affidabile minimo, ad esempio `ipaddr.js`, per classificare IPv4/IPv6 e indirizzi mappati, invece di blacklist regex incomplete.

Procedura:
1. Parsing URL, solo HTTP/HTTPS, hostname valido e niente credenziali incorporate. La validazione degli input distingue URL invalido (post rifiutato) da destinazione HTTP/HTTPS non recuperabile in sicurezza (post accettato senza anteprima).
2. Deadline unica di 4000 ms dall'inizio: copre DNS, connessione, redirect, corpo e parsing; alla scadenza distruggere richiesta/stream e non iniziare nuove connessioni. Una risoluzione DNS tardiva non deve attivare una richiesta.
3. Risolvere tutti gli indirizzi A/AAAA e rifiutare se anche uno non e unicast pubblico: localhost e sottodomini, loopback, privati, link-local, unspecified, multicast, riservati e IPv4 mapped IPv6. Il parser URL normalizza anche rappresentazioni numeriche alternative.
4. Connettere solo a un indirizzo pubblico verificato mantenendo Host e TLS SNI originali e verifica certificato. Nessun secondo lookup incontrollato, proxy implicito, cookie o header di autenticazione dell'app.
5. Redirect manuali, massimo 3, stessi controlli per ogni Location, senza resettare deadline. Niente redirect automatici.
6. Accettare solo risposte HTTP riuscite e `text/html`/`application/xhtml+xml`. Leggere a stream con limite `512 * 1024` byte sul corpo decodificato, senza fidarsi di Content-Length. Richiedere encoding identity; se il server invia comunque compressione, applicare decompressione a stream limitata o rifiutare esplicitamente encoding non supportati.
7. Estrarre `og:title`, `og:description`, `og:image`, fallback `<title>`. Risolvere immagini relative rispetto all'URL finale verificato; accettare solo URL immagine HTTP/HTTPS, scartando riferimenti chiaramente interni. Limiti ragionevoli per i campi estratti impediscono metadati sproporzionati.

Restituire un risultato discriminato con metadati o motivazione di mancata anteprima. Timeout, HTTP bloccato, limiti, contenuto non HTML e destinazione non sicura sono fallback attesi registrati con codice, senza URL completi con query potenzialmente sensibili. Errori DB/Auth/Storage non vengono trasformati in fallback OpenGraph.

Renderizzare metadati come testo. Per `og:image` usare un'immagine browser con referrer policy restrittiva, non `next/image` con remotePatterns indiscriminati: evita un secondo fetch server che aggirerebbe le protezioni. Immagini remote restano risorse di terzi e possono essere bloccate dal browser; il link rimane utilizzabile.

Alternativa scartata: controllo hostname seguito da fetch standard; redirect e DNS rebinding potrebbero comunque raggiungere la rete interna.

### 4. Query, tipi e Server Actions

Query server-only, ad esempio `lib/feed/queries.ts`, e Actions in `app/actions/posts.ts`, riusando `getCurrentProfile` e `createClient('read-write')` per le mutazioni. Risultati discriminati specifici del feed invece di estendere impropriamente gli errori di campo email/password di auth.

Forma feed: `{ posts, nextCursor }`, con campi post tipizzati, autore `{ username, display_name }` e foto con URL firmato o errore esplicito. Cursore validato `{ createdAt, id }`, senza perdere la precisione timestamp Postgres tramite conversione a millisecondi. Query ordinata `(created_at DESC, id DESC)` e condizione `created_at < t OR (created_at = t AND id < idCursor)`. Leggere 21 record come lookahead, restituirne 20 e generare il cursore dall'ultimo restituito solo se c'e un seguito. Validare prima di interpolare filtri PostgREST.

Join FK verso `profiles(username, display_name)`. Per i percorsi delle 20 card, deduplicare e chiamare una volta `createSignedUrls(paths, 3600)`; nessuna chiamata con lista vuota. Mappare per percorso, non assumere ordine o successo di ogni risultato. URL mai salvati nel DB, rinnovati tramite nuova lettura autenticata quando scadono; feed non condiviso in cache tra sessioni.

Contratti:
- `createPost({ content, linkUrl, imagePath })`: identita/profilo, validazione, cartella e oggetto Storage, risoluzione OpenGraph, INSERT con `author_id` derivato dal server. Spazi soli diventano null; i limiti testo vengono verificati prima di trim per non accettare input oltre 2000 caratteri.
- `updatePost(postId, { content, linkUrl })`: UUID e input validati, caricare il post e verificare autore anche per admin, aggiornamento condizionato ad autore/versione corrente. Foto invariata. Link nuovo: nuovi metadati o null; link rimosso: tutti null; link uguale: nessun fetch. Rifiutare post risultante vuoto.
- `deletePost(postId)`: caricare post, verificare autore/admin, eliminare la riga autorizzata restituendo il suo percorso reale, poi rimuovere il file. Non fidarsi di imagePath dal client per una cancellazione.
- `getOldPostsCleanupPreview(olderThanDays)` e `cleanupOldPosts(olderThanDays, confirmation)`: `requireAdmin` prima di ogni query/cancellazione. Il secondo argomento e un'estensione necessaria del contratto a un solo argomento richiesto inizialmente: contiene il token dell'anteprima confermata, non una lista di percorsi arbitrari. Senza conferma valida non si esegue nulla.

Revalidare `/` e `/admin/cleanup` quando pertinente. La UI integra il post nuovo/aggiornato senza duplicare le pagine gia caricate. Errori di permessi, post scomparso, conflitti concorrenti, DB e Storage sono distinti; nessun successo per zero righe cancellate inattese.

Alternativa scartata: offset, firme N+1 e client admin per tutte le operazioni, che indebolirebbero stabilita, efficienza e difesa RLS.

### 5. Eliminazione coordinata e recuperabilita

Database e Storage non condividono una transazione. Scegliere DB prima del file, come nel flusso richiesto: la DELETE condizionale restituisce le righe effettivamente eliminate e solo quei percorsi possono andare a Storage. Questo evita che una modifica concorrente lasci un post vivo con foto eliminata.

Prima della DELETE registrare un manifest operativo con operation ID, post ID, versione e percorso, senza contenuto dei post, segreti o URL firmati. Dopo la DELETE registrare gli ID realmente rimossi. Se Storage fallisce, il risultato e esplicitamente parziale e include i percorsi pendenti, mentre il manifest nei log operativi consente riconciliazione. La documentazione prescrive conservazione dei log di cancellazione e rimozione manuale dei soli percorsi verificati dal bucket privato; non si promette retry atomico o raccolta orfani automatica.

Per cleanup, controllare prima l'intero snapshot, poi cancellare in batch limitati a 100 con filtro su ID e versione prevista. Se un batch non elimina tutte le righe attese, fermarsi e riportare conflitto/esito parziale; non eliminare i file delle righe rimaste. Storage `remove` usa i percorsi delle righe restituite, deduplicati, in batch da 100. Verificare gli esiti effettivi, non incrementare contatori sulla dimensione della richiesta; controllare assenza quando una risposta Storage non distingue oggetti gia mancanti.

Un file gia assente verificato non impedisce eliminazione del record; un errore di lookup non equivale ad assenza. Le cancellazioni ripetute non devono cancellare oggetti nuovi allo stesso nome: upload senza riuso dei percorsi e foto immutabili sono precondizioni del modello.

La cascata da `profiles` rimuove i post ma non puo chiamare l'API Storage. La cancellazione profili non e esposta dall'app e resta fuori scope: un'eventuale operazione manuale futura deve prima salvare i percorsi e riconciliare i media. Non introdurre cron o outbox generica soltanto per questo caso.

Alternativa scartata: Storage prima del DB, che puo rompere foto di post ancora presenti; successo incondizionato dopo DELETE, che nasconderebbe consumo residuo di spazio.

### 6. Anteprima esatta, token e concorrenza cleanup

La decisione dell'utente e snapshot, non ricalcolo silenzioso alla conferma.

Validare giorni come intero positivo sicuro e verificare che il cutoff UTC sia rappresentabile. Calcolare `cutoff = nowUTC - days * 86400000`; usare `created_at < cutoff`, non `updated_at`. Enumerare tutti i candidati con cursori fino alla fine, senza default di 1000 righe. Per i percorsi distinti verificare presenza e identita/versione degli oggetti tramite API Storage in richieste limitate; contare file presenti, non semplicemente post con `image_path`.

L'anteprima restituisce `{ olderThanDays, cutoff, postCount, imageCount, confirmationToken, expiresAt }`. Il token firmato, valido 10 minuti, contiene versione del formato, admin ID, soglia, cutoff, conteggi e fingerprint canonico dei post `(id, author_id, created_at, updated_at, image_path)` e dello stato degli oggetti `(path, objectId, updatedAt, present)`. Firmare con HMAC e chiave server dedicata `CLEANUP_CONFIRMATION_SECRET`, mai inviata al client o sostituita da default. Documentarla in `.env.example` e README, fallendo esplicitamente se manca. Il token contiene hash e conteggi, non l'intero elenco: dimensione costante anche per migliaia di post.

Alla conferma: verificare di nuovo admin, firma, scadenza, soglia/cutoff e conteggi; rieseguire l'enumerazione con lo stesso cutoff e confrontare il fingerprint. Qualunque differenza prima della prima DELETE richiede nuova anteprima, senza mutazioni. Candidati entrati solo per il passare del tempo non entrano perche il cutoff e fisso.

Mantenere l'insieme validato per l'esecuzione; non rieseguire una DELETE generale `created_at < nuovoCutoff`. Le DELETE condizionali e i percorsi derivati dai record rimossi proteggono dai cambiamenti successivi alla verifica. Concorrenza durante batch: fermare l'elaborazione non sicura e restituire parziale, non promettere rollback di batch gia completati. Due admin possono confermare contemporaneamente: solo le righe realmente eliminate alimentano la rimozione file, l'altra richiesta segnala conflitto.

Alternativa scartata: sola soglia passata a cleanup o stato in memoria del processo Next.js, che non lega l'esecuzione all'anteprima e non e affidabile su Vercel.

### 7. UI e verifica

`PostComposer`, `PostCard` e `FeedList` in `app/components/` seguono i pattern Tailwind/form esistenti. La home continua a gestire profilo mancante ed errore DB prima di caricare il feed. `FeedList` mostra stato vuoto, errori e retry distinti; "Carica altri" mantiene le card gia caricate, deduplica per ID e non consente richieste concorrenti.

Card con data relativa italiana e data assoluta accessibile, testo `whitespace-pre-wrap`, anteprima link con attributi richiesti e foto firmata. Dialoghi di modifica/eliminazione e lightbox con etichette, focus, Escape e ritorno del focus; niente HTML non fidato, overflow o nuove rotte profilo.

`/admin/cleanup` usa guard server e mostra soglia, cutoff, conteggi, scadenza e dialogo distruttivo. Cambio soglia invalida il token; stato pending impedisce duplicati; risultato parziale non sparisce dietro una schermata di successo. Aggiungere "Pulizia post" alla navigazione admin senza rimuovere "Gestione utenti".

Test associati ai rispettivi task: limiti e metadati immagini con browser reale, OpenGraph con trasporto/DNS controllati senza accesso a rete interna, query e Actions con mock Node, permessi SQL/API su progetto test e UI Playwright a 320px. Verificare casi ai limiti esatti, pagine con timestamp uguali, firme batch, snapshot oltre 1000 righe e risultati parziali; concludere con `npm run typecheck` e `npm run build`.

## Risks / Trade-offs

- [File rimasto dopo DELETE DB o processo interrotto] -> Manifest prima delle mutazioni, risultato parziale con percorsi e riconciliazione manuale documentata; conservare i log operativi.
- [Concorrenza tra snapshot e batch] -> Cutoff fisso, fingerprint iniziale, DELETE per ID/versione e rimozione soltanto dei percorsi restituiti; non promettere atomicita distribuita.
- [Accesso Storage diretto del proprietario] -> Le policy richieste permettono al proprietario di cancellare il proprio oggetto; foto mancanti sono errori visibili, non una garanzia di integrita transazionale del bucket.
- [Timeout Vercel con molti candidati] -> Batch limitati e nessun caricamento di blob sul server; se l'esecuzione si interrompe, riportare/rilevare il parziale e fare nuova anteprima dei residui, senza ampliare automaticamente il piano.
- [Signed URL condiviso fuori gruppo] -> Bucket privato e durata di un'ora; il link e comunque una capability bearer fino alla scadenza, non revocata immediatamente dal logout.
- [Tracking tramite `og:image`] -> Caricamento browser senza referrer, nessun proxy server di destinazioni arbitrarie; il sito terzo puo comunque vedere l'IP del browser.
- [Decoder/encoder browser variabili] -> Controllo MIME/peso/dimensioni e test reali, nessun upload originale di ripiego.

## Migration Plan

1. Sul progetto Supabase di sviluppo dedicato, applicare soltanto il nuovo file SQL dal SQL Editor. Non usare il vecchio `db:migrate` e non ripetere migration dall'esito incerto.
2. Eseguire i nuovi test SQL con rollback fixture e verifiche Storage API con account/oggetti temporanei; controllare che le policy non alterino altri bucket.
3. Rigenerare i tipi con `npm run db:types`; aggiungere le eventuali dipendenze motivate e configurare la chiave di conferma server anche su Preview/Production.
4. Implementare utility, query/Actions, feed e cleanup nell'ordine di [tasks.md](tasks.md), aggiornando README e fixture dei test direttamente coinvolti.
5. Completare test mirati, typecheck e build prima del deploy. La migration additiva precede il codice che usa i post.
6. Rollback applicativo: distribuire la versione precedente disabilita UI/Actions mantenendo dati e bucket. Non eliminare automaticamente tabella o bucket pieni; eventuale rollback SQL richiede backup ed esplicita autorizzazione. Non toccare schema auth/ruoli.
