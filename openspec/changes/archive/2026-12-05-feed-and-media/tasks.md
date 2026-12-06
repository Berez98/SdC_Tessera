# Tasks

I gruppi seguono esattamente l'ordine richiesto. I test e la documentazione direttamente pertinenti sono inclusi nel gruppo che introduce il comportamento; il gruppo 6 contiene soltanto le verifiche finali.

## 1. Migration SQL e aggiornamento tipi TypeScript

- [x] 1.1 Creare una migration timestamped successiva ad auth-and-roles con `public.posts`, tutti i campi/default/FK/CHECK richiesti, timestamp non nulli e `posts_created_at_idx (created_at DESC, id DESC)`; verificare con nuovi test SQL inserimenti validi, contenuto vuoto, 2000/2001 caratteri, schemi link e cascata autore.
- [x] 1.2 Aggiungere trigger BEFORE UPDATE per `updated_at` e autore immutabile, unicita dei percorsi foto non nulli e protezione della foto dopo l'inserimento; abilitare RLS, grant e policy SELECT/INSERT/UPDATE/DELETE secondo autore/admin; verificare in SQL la matrice anonimo/autore/altro membro/admin, inclusa modifica admin negata e autore falsificato.
- [x] 1.3 Configurare bucket privato `post-images` con limite 1048576 byte, MIME WebP/JPEG/PNG e policy Storage SELECT autenticati, INSERT cartella propria e DELETE proprietario/admin, senza UPDATE; verificare SQL e API Storage sul progetto test con fixture temporanee, limiti, bucket non pubblico e assenza di effetti su altri bucket.
- [x] 1.4 Applicare soltanto la nuova migration una volta sul progetto di sviluppo dedicato e rigenerare `lib/supabase/database.types.ts` con `npm run db:types`; verificare che Row/Insert/Update dei post e relazione verso profiles siano presenti e che i nuovi test SQL passino con rollback fixture.
- [x] 1.5 Aggiornare README con applicazione incrementale via SQL Editor, comandi/verifiche del nuovo SQL, limiti e policy Storage; verificare che non inviti a rieseguire `db:migrate`, che applica soltanto la migration auth iniziale.

## 2. Compressione client-side e parser OpenGraph anti-SSRF

- [x] 2.1 Implementare `lib/media/compress-image.ts` con Canvas, orientamento corretto, lato lungo massimo 1600 senza ingrandimento, WebP qualita circa 0.8 e rimozione EXIF/GPS; verificare con test browser reali formato, dimensioni, proporzioni e assenza dei metadati su fixture con orientamento/EXIF.
- [x] 2.2 Gestire originale oltre 10 MiB, blob compresso maggiore o uguale a 1 MiB, file non decodificabile, blob nullo/encoder non WebP e rilascio risorse locali; verificare i confini esatti e che nessun originale venga caricato come fallback, documentando i limiti in README.
- [x] 2.3 Implementare `lib/opengraph.ts` server-only Node con parser HTML reale, metadati e fallback title, parsing URL e trasporto HTTP/HTTPS con IP pubblico verificato e DNS vincolato; aggiungere soltanto dipendenze motivate nel manifest/lockfile e verificare con test Node HTML variabile, entita, immagini relative, IPv4/IPv6 privati/link-local, IP codificati, redirect e DNS rebinding senza connessioni reali a reti interne.
- [x] 2.4 Applicare deadline totale 4 secondi, massimo 3 redirect, limite streaming 512 KiB sul corpo decodificato e controllo risposta HTML; verificare timeout inclusi DNS/redirect, risposte chunked/compressione, HTTP bloccato, contenuto non HTML e fallback discriminato senza metadati, documentando comportamento e diagnostica non sensibile in README.

## 3. Query feed paginata e Server Actions

- [x] 3.1 Implementare tipi/validazione e query server-only del feed con join `profiles(username, display_name)`, cursore `(created_at, id)` validato, 20 risultati piu lookahead e `createSignedUrls` batch sui percorsi distinti; verificare con test mirati timestamp uguali e precisione originale, cursore invalido, nuovi inserimenti, fine feed, assenza foto, singola richiesta di firma e fallimenti parziali senza lista vuota fittizia.
- [x] 3.2 Implementare `createPost({ content, linkUrl, imagePath })` con sessione/profilo, input validati, autore server, percorso relativo nella propria cartella, presenza oggetto e OpenGraph; verificare testo/link/foto e combinazioni, autore non falsificabile, percorso altrui/traversal/inesistente, sito bloccato e compensazione del solo nuovo upload quando INSERT fallisce.
- [x] 3.3 Implementare `updatePost(postId, { content, linkUrl })` solo per autore, aggiornamento condizionale e metadati ricalcolati/azzerati solo quando cambia/rimuove il link, foto invariata; verificare admin non autore negato, link uguale senza fetch, nuovo link con fetch fallito senza vecchia anteprima, post risultante vuoto e conflitto concorrente.
- [x] 3.4 Implementare `deletePost(postId)` con verifica autore/admin, manifest operativo non sensibile, DELETE autorizzata che restituisce i percorsi effettivi e rimozione Storage; verificare eliminazione completa, post senza foto, file gia assente verificato, autorizzazione negata, zero righe inattese ed errori DB/Storage con esito parziale e riferimenti da riconciliare.
- [x] 3.5 Implementare `getOldPostsCleanupPreview(olderThanDays)` con `requireAdmin`, giorni interi positivi/cutoff rappresentabile, enumerazione completa e conteggi esatti di post e file distinti presenti; introdurre token HMAC legato ad admin/soglia/cutoff/fingerprint con scadenza di 10 minuti e configurazione `CLEANUP_CONFIRMATION_SECRET`; verificare zero candidati, confine cutoff, file mancanti, oltre 1000 post, errori dipendenze e anteprima priva di mutazioni.
- [x] 3.6 Implementare `cleanupOldPosts(olderThanDays, confirmation)` come estensione necessaria per lo snapshot confermato, con nuovo controllo admin, token verificato, confronto fingerprint, cutoff fisso e batch DB/Storage da massimo 100; verificare ruolo revocato, token manomesso/scaduto/altro admin, giorni cambiati, candidati/file modificati prima della conferma senza mutazioni, concorrenza durante batch e conteggi effettivi completi/parziali senza ampliare l'insieme.
- [x] 3.7 Revalidare le rotte coinvolte, adottare risultati discriminati specifici del feed e aggiornare README e `.env.example` con contratti, chiave server di conferma, conservazione dei manifest e riconciliazione manuale dei percorsi pendenti; verificare i test delle nuove Actions e le regressioni delle Actions auth con i runner Node esistenti, senza esporre segreti/URL firmati nei log.

## 4. Componenti UI feed integrati su `/`

- [x] 4.1 Creare `PostComposer` compatto con testo, link opzionale, selezione singola foto, anteprima locale e stati compressione/upload/invio, disabilitazione duplicati e conservazione input agli errori; verificare con Playwright pubblicazione delle combinazioni, limiti, sostituzione/annullamento foto, cleanup degli object URL e fallimento upload/INSERT.
- [x] 4.2 Creare `PostCard` con nome autore, username, data relativa/data assoluta accessibile, a capo preservati e anteprima link sicura con `target="_blank"` e `rel="noopener noreferrer"`; verificare rendering di testo/metadati ostili, link senza anteprima e immagine OpenGraph non caricabile senza proxy server generico.
- [x] 4.3 Aggiungere lightbox leggero per foto firmate e menu "Modifica"/"Elimina" secondo autore/admin, dialoghi con conferma e stati pending/errori; verificare tastiera, Escape, ritorno focus, URL scaduto con rinnovo autorizzato, annullamento senza mutazioni e UI dell'esito parziale.
- [x] 4.4 Creare `FeedList` con pagina iniziale, "Carica altri", append/deduplicazione per ID, fine feed, errori e retry; integrare composer/card/lista in `app/page.tsx` preservando identita, badge, logout, navigazione e gestione profilo mancante/errore DB; verificare pagine consecutive senza duplicati e mantenimento dei dati gia caricati.
- [x] 4.5 Aggiornare test pagine/UI e README del feed, usando fixture e mock coerenti con la nuova lettura; verificare a 320 CSS pixel assenza overflow, accessibilita dei controlli e regressioni login/logout, shell user/admin e gestione utenti con i runner Playwright esistenti.

## 5. Pagina admin `/admin/cleanup` e navigazione

- [x] 5.1 Creare `app/admin/cleanup/page.tsx` con guard server `requireAdmin`, soglie 30/90/180/custom, anteprima con cutoff/conteggi/scadenza e invalidazione al cambio soglia; verificare accesso diretto user/anonimo negato prima di query e rendering distinto fra zero candidati ed errore.
- [x] 5.2 Aggiungere conferma distruttiva esplicita, invio del token confermato, pending e feedback completo/parziale, richiedendo nuova anteprima se lo snapshot cambia; verificare con Playwright annullamento, doppio invio, soglia cambiata, conferma scaduta e risultato dopo rimozione di post/file.
- [x] 5.3 Collegare "Pulizia post" nell'header/navigazione solo admin preservando "Gestione utenti" e aggiornare README con il flusso manuale e i suoi limiti; verificare visibilita per ruolo, percorso completo anteprima/conferma, tastiera e viewport 320 CSS pixel.

## 6. Verifica finale

- [x] 6.1 Eseguire `npm run typecheck` e risolvere gli errori introdotti o direttamente dipendenti dal change; completamento verificato da exit code 0.
- [x] 6.2 Eseguire `npm run build` e risolvere gli errori introdotti o direttamente dipendenti dal change; completamento verificato da exit code 0, senza import client di moduli server-only o segreti.
