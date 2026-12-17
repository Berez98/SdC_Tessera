# SdC Tessera

Community ad accesso chiuso. Stack: Next.js 16 (App Router), React,
TypeScript strict, Tailwind CSS 4 e Supabase.

## Sviluppo locale

Prerequisito: Node.js 24 LTS e npm.
Compilare `.env.local` da [.env.example](.env.example) e completare la
configurazione Supabase e del primo amministratore descritta sotto.

```powershell
npm ci
npm run dev
```

Aprire http://localhost:3000. Per verificare il progetto:

```powershell
npm run typecheck
npm run build
```

Il piano di autenticazione e ruoli e in
[auth-and-roles](openspec/changes/auth-and-roles/proposal.md).
Il change implementa login, autorizzazione server e creazione utenti admin.

## Database Supabase: prima configurazione

Usare esclusivamente un progetto di sviluppo/test dedicato.
Per questo flusso Dashboard non sono necessari Docker o PostgreSQL locale.

### Automazione via Management API (scelta per questo ambiente)

1. Aprire [Account > Access Tokens](https://supabase.com/dashboard/account/tokens).
   Creare un token con scadenza breve, limitato al solo progetto di sviluppo e
   permesso **Database: Read-write**. Non scegliere un token Legacy con accesso
   all'intero account. Non serve creare un utente Supabase Auth dedicato.
2. Compilare il file locale `.env.local` seguendo [.env.example](.env.example):
   URL, chiavi publishable/secret, project ref e `SUPABASE_ACCESS_TOKEN`.
   Il ref e la parte prima di `.supabase.co` nell'URL canonico del progetto.
   Il token Management API e distinto dalle due chiavi dell'app.
3. Comunicare soltanto che il file e pronto, senza copiare i valori in chat.
   Il file e escluso da Git; non inviare il token a Vercel o ai client.

Quando configurato, i comandi sono:

```powershell
npm run db:migrate
npm run db:verify
npm run db:types
npm run typecheck
```

`db:migrate` esegue solo la migration iniziale, una volta; non e un gestore
generale di migrazioni e non va rieseguito se lo schema e gia stato creato.
`db:verify` applica i test SQL con rollback delle fixture. `db:types` scarica
i tipi effettivi dal database e aggiorna `lib/supabase/database.types.ts`.
I comandi rifiutano un project ref diverso dall'URL e non stampano i segreti.
L'endpoint SQL della Management API e beta: in caso di errore ci si ferma,
senza tentare retry di una migration dal risultato incerto.

Con la chiave secret configurata, `npm run test:rls` verifica anche le API REST
e il rifiuto del signup pubblico, con account temporanei confermati,
password generate solo in memoria e cleanup
degli id creati dal test. Non eseguirlo sulla produzione. Eventuali errori di
cleanup riportano gli id da riconciliare, mai le credenziali.

### Alternativa manuale: SQL Editor

1. Aprire SQL Editor come `postgres` ed eseguire una volta
   [la migration](supabase/migrations/20261129180654_auth_and_roles.sql).
   Il file crea schema, helper, grant, RLS e trigger in una transazione.
   Non creare `profiles` manualmente e non rieseguire la migration gia applicata.
2. Eseguire integralmente [i test SQL](supabase/tests/auth_and_roles.sql).
   I test creano utenti Auth fittizi senza credenziali, simulano ruoli/JWT e
   controllano schema, RLS e trigger. Tutte le modifiche sono annullate con
   `ROLLBACK`; un errore indica una verifica fallita, non va ignorato.
   I test SQL non sostituiscono i successivi test delle API REST e delle Actions.
3. In Authentication > Sign In / Providers, attivare Email, disattivare
   **Allow new users to sign up** e gli accessi anonimi. La migration non
   modifica la configurazione Auth.
4. Generare/scaricare i tipi TypeScript dalla Dashboard (Data API/API Docs >
   TypeScript types) dopo la migration e salvarli in
   `lib/supabase/database.types.ts`. Non includere chiavi o credenziali.
   Rigenerarli dopo ogni modifica allo schema.

### Feed, foto e anteprime

Applicare la nuova migration soltanto a un progetto Supabase di sviluppo/test
dedicato, dal SQL Editor come `postgres`:

1. Eseguire una volta
   [la migration del feed](supabase/migrations/20261129223000_feed_and_media.sql).
   Eseguire la migration auth soltanto se il progetto non e stato gia
   inizializzato; `npm run db:migrate` applica solo quella migration iniziale
   e non e un migration runner incrementale.
2. Eseguire integralmente
   [i test SQL del feed e Storage](supabase/tests/feed_and_media.sql).
   I test usano utenti e oggetti fixture e terminano con `ROLLBACK`.
3. Rigenerare i tipi con `npm run db:types` e verificare con
   `npm run typecheck`. Non costruire manualmente tipi non confermati dallo
   schema remoto.
4. Con il progetto di sviluppo ancora selezionato, eseguire
   `npm run test:feed-rls`. Il test crea account temporanei e carica oggetti di
   prova per verificare RLS, MIME, limite dimensione e accesso privato alle
   immagini; tenta il cleanup di tutti gli account e file temporanei.

Non eseguire migration o test REST sul progetto Production. Se la risposta
della Management API e incerta, verificare lo schema nel Dashboard prima di
ritentare: non usare il comando `db:migrate` per riapplicare la migration del
feed.

Le foto selezionate nel browser vengono ricodificate in WebP, senza EXIF/GPS,
ridimensionate a 1600 pixel sul lato lungo e compresse a circa qualita 0.8.
L'originale puo essere al massimo 10 MiB e il WebP deve essere inferiore a
1 MiB prima dell'upload; il bucket privato accetta WebP, JPEG e PNG fino a
1 MiB. Verificare la compressione nel browser con `npm run test:media`.

Le anteprime OpenGraph vengono recuperate solo dal server Node: ogni redirect
viene ricontrollato, le connessioni sono vincolate a indirizzi pubblici e non
sono consentiti localhost o IP privati/link-local. Il recupero termina entro
4 secondi, legge al massimo 512 KiB di HTML non compresso e non blocca un post
se il sito non risponde o non puo essere raggiunto in sicurezza. I metadati
sono testo; le immagini remote non vengono scaricate dal server. Verificare
parser, limiti e destinazioni con `npm run test:opengraph`.

I collegamenti all'app stessa (stessa origine della pagina) sono trattati come
link interni: se puntano a un appunto (`/notes/<id>`) o a un evento
(`/calendar/<id>`) esistente e leggibile, il composer e la card del post
mostrano il titolo e il contesto dell'oggetto collegato (autore, evento o data)
e il collegamento naviga dentro l'app, senza richieste OpenGraph verso il
server; gli altri percorsi della stessa origine e gli oggetti non piu
disponibili ricevono la card essenziale con l'indirizzo del link.

### Profili, avatar e temi

Applicare la migration dei profili soltanto a un progetto Supabase di
sviluppo/test dedicato, dal SQL Editor come `postgres`:

1. Eseguire una volta
   [la migration dei profili](supabase/migrations/20261205174500_user_profiles.sql),
   dopo quelle di auth-and-roles e del feed. Aggiunge a `profiles` le colonne
   `bio`, `avatar_path`, `theme_color` e `updated_at` con i relativi vincoli,
   sostituisce il trigger `profiles_protect_role` con `profiles_protect_fields`
   e crea il bucket privato `avatars`. `npm run db:migrate` esegue solo la
   migration auth iniziale e non va usato per questa.
2. Eseguire integralmente
   [i test SQL dei profili](supabase/tests/user_profiles.sql), poi rieseguire
   quelli di auth-and-roles e del feed per confermare che nulla sia regredito.
   Tutti terminano con `ROLLBACK`. Uno statement `DELETE` diretto su
   `storage.objects` e rifiutato da un trigger di Storage per i ruoli client:
   le policy di eliminazione si verificano con il test REST qui sotto.
3. Rigenerare i tipi con `npm run db:types` e verificare con
   `npm run typecheck`.
4. Eseguire `npm run test:profile-rls` sul progetto di sviluppo. Crea account
   temporanei e oggetti di prova per verificare tramite API REST trigger,
   policy RLS e bucket `avatars`, inclusi i confini esatti di 512 KB, e tenta
   il cleanup di tutti.

Il trigger `profiles_protect_fields` rende `id` e `created_at` immutabili per
ogni chiamante, compresi SQL Editor e `service_role`, imposta `updated_at` a
ogni UPDATE ignorando il valore inviato dal client e, per i client autenticati
non admin, blocca il cambio di `username` oltre a quello di `role`. Gli
username, e quindi gli indirizzi `/u/[username]`, cambiano soltanto
dall'amministratore.

Il bucket `avatars` e privato e accetta WebP, JPEG e PNG fino a 512 KB. La
lettura e aperta agli utenti autenticati; inserimento, aggiornamento ed
eliminazione sono consentiti nella propria cartella
(`(storage.foldername(name))[1] = auth.uid()::text`) oppure, su qualsiasi
percorso del bucket, agli admin: e cio che permette all'admin di cambiare
l'avatar di altri utenti. Ogni policy e vincolata a `bucket_id = 'avatars'`,
quindi `post-images` conserva limiti e policy e resta senza policy UPDATE.

Gli avatar vengono preparati nel browser da `compressAvatar`: ritaglio
quadrato centrato, nessun ingrandimento, lato massimo 400 pixel e conversione
in WebP a qualita circa 0.8, quindi senza EXIF/GPS. L'originale puo essere al
massimo 10 MiB e il WebP deve essere inferiore a 512 KB prima dell'upload. Le
foto dei post continuano a usare `compressImage` (1600 pixel, sotto 1 MiB).
Verificare entrambe con `npm run test:media` in Chromium reale.

Regole username da conoscere: `createUserAsAdmin` accetta 1-32 caratteri,
mentre la modifica amministrativa accetta 3-24 caratteri per gli username
nuovi. Uno username invariato resta accettato anche se fuori intervallo, cosi
i profili creati con la regola precedente restano modificabili.

### Sondaggi e votazione

Applicare la migration dei sondaggi soltanto a un progetto Supabase di
sviluppo/test dedicato, dal SQL Editor come `postgres`:

1. Eseguire una volta
   [la migration dei sondaggi](supabase/migrations/20261206120000_polls_and_voting.sql),
   dopo quelle di auth-and-roles, del feed e dei profili. Crea `polls`,
   `poll_options` e `poll_votes` con i trigger di protezione, la RLS, le
   funzioni `create_poll_with_options` e `set_poll_votes` e la vista
   `feed_items`, e chiude con `NOTIFY pgrst, 'reload schema'`.
   `npm run db:migrate` esegue solo la migration auth iniziale e non va usato
   per questa.
2. Eseguire integralmente
   [i test SQL dei sondaggi](supabase/tests/polls_and_voting.sql), poi
   rieseguire quelli di auth-and-roles, del feed e dei profili per confermare
   che nulla sia regredito. Tutti terminano con `ROLLBACK`.
3. Rigenerare i tipi con `npm run db:types` e verificare con
   `npm run typecheck`.
4. Eseguire `npm run test:polls-rls` sul progetto di sviluppo: crea account
   temporanei e verifica via API REST le funzioni, la matrice RLS e le cascate,
   e tenta il cleanup di tutti gli account.

Vincoli dati: domanda di 3-300 caratteri dopo trim, descrizione facoltativa
fino a 1000, da 2 a 10 opzioni di 1-120 caratteri con posizione univoca 0-9,
scadenza (`closes_at`) e chiusura manuale (`closed_at`) facoltative. Il trigger
`polls_protect_fields` fissa `created_at` all'inserimento, aggiorna
`updated_at` e rende immutabili `id`, `created_at`, `author_id` e
`allow_multiple`; le opzioni sono immutabili per i ruoli client (solo `SELECT`
e `INSERT`) e le scritture composte passano dalle due funzioni, eseguite con i
privilegi del chiamante. Un sondaggio e aperto finche non e chiuso manualmente
e la sua eventuale scadenza non e trascorsa; su un sondaggio aperto ogni membro
vota a scelta singola (un voto, modificabile o ritirabile) o multipla, e i voti
di un sondaggio chiuso restano congelati. La chiave esterna composita
`(option_id, poll_id)` garantisce che ogni voto punti a un'opzione del proprio
sondaggio; l'eliminazione del sondaggio o del profilo cascade su opzioni e voti.

Le funzioni segnalano gli errori applicativi con `ERRCODE = 'P0001'` e un
messaggio-tipo costante (`poll_invalid_options`, `poll_invalid_closes_at`,
`poll_closed`, `poll_ballot_invalid`, `poll_option_invalid`): le Actions li
traducono in messaggi italiani e i test REST confrontano il token.

Le Actions (`createPoll`, `votePoll`, `updatePoll`, `togglePollClosed`,
`deletePoll`, `getFeedPoll`) rileggono sessione e profilo e usano il client
cookie di chi richiede; la modifica, la chiusura/riapertura e l'eliminazione
sono per autore o admin, con scritture condizionate su `updated_at` letto in
precedenza. `updatePoll` cambia solo domanda, descrizione e scadenza (una
scadenza invariata e accettata anche se trascorsa; `null` la rimuove), le
opzioni non sono mai modificabili. `togglePollClosed` imposta lo stato
richiesto senza riscrivere un `closed_at` gia coerente; la riapertura rimuove
anche una scadenza gia trascorsa, cosi il sondaggio torna votabile. Verificare
con `npm run test:polls`.

Nel feed la lettura passa dalla vista `feed_items` (`security_invoker`), con
pagine da 20 elementi ordinate per `created_at DESC, item_id DESC` e cursore
che include entrambi i valori; il piano verifica pushdown e indici
`posts_created_at_idx`/`polls_created_at_idx`. Il filtro
`/?filter=all|post|poll` resta nell'indirizzo; il composer unico alterna post e
sondaggi conservando le bozze. La scheda sondaggio mostra stato, risultati e
votanti sempre; i risultati sono pubblici per natura del gruppo. La pagina
`/admin/polls` elenca tutti i sondaggi con filtri di stato, autore, votanti e
azioni rapide. Verificare l'interfaccia con `npm run test:polls-ui
npm run test:push-ui` a 320 CSS
pixel su server locale.

### PWA e notifiche push

Applicare la migration delle notifiche push soltanto a un progetto Supabase di
sviluppo/test dedicato, dal SQL Editor come `postgres`:

1. Eseguire una volta
   [la migration push](supabase/migrations/20261207120000_push_notifications.sql),
   dopo quelle di auth-and-roles, del feed, dei profili e dei sondaggi. Crea
   `public.push_subscriptions` (`id` uuid, `user_id` con `ON DELETE CASCADE`,
   `endpoint` univoco, `p256dh`, `auth`, `user_agent` nullable fino a 300
   caratteri, `created_at` e `updated_at`, indice `push_subscriptions_user_id_idx`),
   aggiunge a `public.profiles` le preferenze booleane `notify_new_posts` e
   `notify_new_polls` con default `true`, e chiude con `NOTIFY pgrst, 'reload schema'`.
   `npm run db:migrate` esegue solo la migration auth iniziale e non va usato
   per questa.
2. Eseguire integralmente
   [i test SQL delle notifiche push](supabase/tests/push_notifications.sql), poi
   rieseguire quelli di auth-and-roles, del feed, dei profili e dei sondaggi per
   confermare che nulla sia regredito. Tutti terminano con `ROLLBACK`.
3. Rigenerare i tipi con `npm run db:types` e verificare con
   `npm run typecheck`.
4. Eseguire `npm run test:push-rls` sul progetto di sviluppo: crea account
   temporanei e verifica via API REST la matrice RLS (proprietario, altro membro,
   anonimo), il trigger di immutabilita e la cascata alla cancellazione
   dell'utente Auth, tentando il cleanup di tutti gli account.

Il trigger `push_subscriptions_protect_fields` rende `id`, `created_at` e
`user_id` immutabili per ogni chiamante, compresi SQL Editor e `service_role`, e
aggiorna `updated_at` a `clock_timestamp()`. Le quattro policy RLS su
`push_subscriptions` consentono `SELECT`, `INSERT`, `UPDATE` e `DELETE`
esclusivamente al proprietario (`user_id = (SELECT auth.uid())`) per il ruolo
`authenticated`, senza policy per `anon`.

La configurazione PWA include:
- `app/manifest.ts` (`/manifest.webmanifest`, `display: "standalone"`,
  `orientation: "portrait"`, `start_url` e `scope` `/`, icone `192x192`, `512x512`
  e `512x512` `maskable`) e i metadati Apple (`appleWebApp`, `apple-touch-icon`
  180x180, `viewport.themeColor`) in `app/layout.tsx`.
- Icone in `public/icons/` e `public/apple-touch-icon.png`: per rigenerarle con
  soli moduli Node eseguire `node scripts/generate-pwa-icons.mjs`.
- Service Worker minimalista `public/sw.js` senza librerie di caching e senza
  handler `fetch`, così nessuna pagina o risposta autenticata viene salvata in
  cache; `next.config.ts` serve `/sw.js` con `Content-Type: application/javascript; charset=utf-8`,
  `Cache-Control: no-cache, no-store, must-revalidate` e `X-Content-Type-Options: nosniff`.
- `proxy.ts` esclude dal redirect al login `/sw.js`, `/manifest.webmanifest`,
  `/apple-touch-icon.png` e `/icons/` mantenendo protette tutte le rotte
  applicative.
- Verificare manifest, icone, Service Worker e intestazioni con
  `npm run test:pwa`.

Le notifiche Web Push usano `web-push` lato server con tre variabili
d'ambiente documentate in `.env.example`:
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`: chiave pubblica VAPID inclusa nel bundle
  client (su Vercel va impostata prima del build).
- `VAPID_PRIVATE_KEY`: chiave privata VAPID, solo server.
- `VAPID_SUBJECT`: contatto `mailto:` (o `https:`), solo server.

Generare una coppia di chiavi con:

```powershell
npx web-push generate-vapid-keys
```

Se una o piu variabili mancano o sono incomplete, build, test e pubblicazione
continuano a funzionare: il server registra un avviso una sola volta e non
invia notifiche. Verificare validazione e invio con `npm run test:push`.

### Primo amministratore

Creare il primo account in Authentication > Users, con email confermata.
Dal SQL Editor, sostituire `<UUID_AUTH_DASHBOARD>` con l'id dell'utente
appena creato e scegliere username lowercase univoco e nome:

```sql
INSERT INTO public.profiles (id, username, display_name, role)
VALUES (
  '<UUID_AUTH_DASHBOARD>'::uuid,
  'primo_admin',
  'Primo amministratore',
  'admin'
);
```

Se il profilo esiste gia, promuoverlo senza reinserirlo:

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE id = '<UUID_AUTH_DASHBOARD>'::uuid
RETURNING id, username, role;
```

Un UPDATE che non restituisce righe non crea il profilo. Verificare che
l'operazione interessi esattamente l'utente desiderato. Nessun trigger crea
automaticamente profili per gli account aggiunti dalla Dashboard.

### Chiavi

Il progetto usa le chiavi moderne Supabase:

- `NEXT_PUBLIC_SUPABASE_URL`: URL del progetto.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: chiave `sb_publishable_...` per client
  browser e server autenticato, soggetta a RLS.
- `SUPABASE_SECRET_KEY`: chiave `sb_secret_...` esclusivamente server, con
  privilegi database `service_role`.

Non incollare segreti in chat, SQL, README o file versionati. Su Vercel impostare
soltanto le tre variabili dell'applicazione, separando ambienti Preview e
Production. Non distribuire `SUPABASE_ACCESS_TOKEN`.

I client sono in `lib/supabase/client.ts` (browser),
`lib/supabase/server.ts` (cookie-based per richiesta) e
`lib/supabase/admin.ts` (server-only). Nei Server Components usare la modalita
predefinita `read-only`; nelle Actions/Route Handlers usare `read-write`.
Il middleware deve gestire il rinnovo della sessione prima del rendering.
Nessun catch nasconde scritture cookie vietate; un rinnovo inatteso in lettura
produce il warning della libreria. Il client admin non persiste sessioni.

## Protezione delle rotte

`proxy.ts` e il middleware Next.js 16. Verifica l'identita con `getUser`,
aggiorna la sessione e trasferisce cookie/cache headers anche nei redirect.
`/login` e l'unica pagina pubblica; gli autenticati vengono reindirizzati a `/`.
`/admin` e i discendenti richiedono un profilo `admin`; ruolo assente o lookup
fallito nega accesso. Le risorse riservate al framework sotto `/_next/` e
favicon sono escluse, non le rotte applicative che contengono un punto.
Le pagine e le Actions devono comunque verificare identita e ruolo server:
il middleware e i link UI non sono una barriera sufficiente per operazioni admin.
Errori operativi sono registrati senza token; la shell deve distinguere profilo
mancante da errore database e offrire logout senza assegnare ruoli impliciti.

La shell (header, barra inferiore mobile e area contenuti) e resa una sola volta
dal layout condiviso `app/(app)/layout.tsx`, sotto cui stanno tutte le pagine
autenticate (`app/(app)/`, stessi indirizzi di prima). Il layout legge il profilo
del visitatore solo per mostrarlo e non e una barriera di autenticazione: non
reindirizza e non nasconde il contenuto, mentre pagine, funzioni dati e Actions
continuano a verificare identita e ruolo sul server a ogni richiesta. Senza un
profilo valido la shell non viene mostrata e la pagina presenta la propria card
di errore con logout.

`npm run test:proxy
npm run test:pwa` controlla autorizzazione, errori e cookie del middleware
con mock di modulo del test runner Node. Per verificare sessioni reali su un
server locale gia avviato:

```powershell
$env:LOCAL_TEST_URL = "http://127.0.0.1:3000"
npm run test:rls
Remove-Item Env:LOCAL_TEST_URL
```

Il test aggiunge la matrice delle rotte, un refresh reale con token valido
ma sessione cookie scaduta e il rifiuto di una sessione non rinnovabile;
usa solo fixture temporanee, eliminate al termine.

## Server Actions

Login/logout usano il client cookie-based in scrittura; logout invalida solo
la sessione corrente. Ogni creazione admin rilegge sessione e ruolo dal
database, indipendentemente dalla UI e dal middleware. Il provisioning conferma
l'email (`email_confirm: true`) e non richiede SMTP.

Limiti di creazione: email valida fino a 254 caratteri, password 8-128 senza
trim, username 1-32 lowercase/numeri/underscore, display name 1-100 dopo trim
e ruolo `admin`/`user`. La password policy Supabase deve essere compatibile;
vincoli ulteriori del provider vengono segnalati come errori.

Cambio della password: `changeOwnPassword` (`app/actions/auth.ts`) cambia la
password di chi e autenticato solo dopo aver verificato quella attuale con un
nuovo accesso (l'email e quella dell'identita autenticata, mai dei dati
inviati dal client) e poi `auth.updateUser`; la nuova password segue i limiti
di creazione, deve differire da quella attuale e coincidere con la conferma, e
la sessione del dispositivo corrente resta valida.
`updateUserPasswordAsAdmin` (`app/actions/admin.ts`) imposta la password di
qualsiasi utente, compreso l'admin stesso, senza chiedere quella attuale:
richiede il ruolo admin riletto sul server, verifica che il profilo esista con
il client cookie e usa la chiave `service_role` solo per `updateUserById`,
senza toccare email, metadata o conferme. Un aggiornamento amministrativo
revoca le sessioni gia aperte dell'utente (comportamento del provider,
verificato sul progetto di sviluppo): chi era connesso rientra con la nuova
password. Nessuna email viene inviata: la
nuova password si comunica all'utente con un canale sicuro esterno, come per
le credenziali di creazione. Gli errori del provider (password non conforme,
account Auth inesistente, limiti di frequenza) diventano errori sul campo o
esiti espliciti, mai un successo fittizio; i log registrano soltanto codici,
stati HTTP e id, mai una password.

Se INSERT profilo fallisce, l'azione elimina solo l'utente Auth appena creato.
Se anche il rollback fallisce, l'interfaccia segnala creazione incompleta e
il log server contiene l'id da riconciliare. Verificare quel solo id in
Dashboard: eliminare l'orfano o completarne il profilo dopo aver risolto la
causa. Non riprovare alla cieca e non includere password/token nei log.
Gli stati restituiti ai form contengono solo esito, messaggi ed errori di campo.

### Post e pulizia amministrativa

Le Actions dei post rileggono sessione/profilo sul server. L'autore e derivato
dall'identita autenticata; la modifica e limitata all'autore, mentre autore e
admin possono eliminare. Le foto devono essere gia state caricate nella propria
cartella privata, con percorso UUID WebP verificato prima dell'associazione.
Un errore OpenGraph conserva il link e azzera i metadati non disponibili.
Eliminazioni Database/Storage non sono atomiche: gli esiti parziali espongono
solo conteggi, operation ID e percorsi relativi da riconciliare.

La pagina admin di pulizia richiede una nuova anteprima per ogni soglia o
insieme di candidati diverso. L'anteprima elenca tutti i post con `created_at`
precedente al cutoff UTC, conta i file distinti effettivamente presenti e non
modifica dati. Il token di conferma HMAC dura 10 minuti ed e vincolato ad admin,
soglia, cutoff e fingerprint dei record/oggetti. La chiave server
`CLEANUP_CONFIRMATION_SECRET` deve contenere almeno 32 byte casuali; impostarla
in `.env.local` e negli ambienti server senza committarla o renderla pubblica.
Generarne una localmente con:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Il log operativo della pulizia registra operation ID, ID dei post e percorsi
relativi a batch, mai contenuti, token o URL firmati. Conservare tali log secondo
la retention dell'ambiente finche ogni operazione non e riconciliata. In caso
di esito parziale, verificare prima lo stato del record e del file nel Dashboard;
rimuovere manualmente soltanto i percorsi verificati non referenziati. Non
ritentare alla cieca: ottenere una nuova anteprima per i residui. La pulizia non
ha retry automatici ne transazione distribuita e non cancella file orfani non
inclusi nell'anteprima.

### Profili: azioni e limiti

`updateOwnProfile` cambia soltanto il proprio `display_name`, `first_name`,
`last_name`, `bio`, `theme_color` e `avatar_path`: il contenuto QR della
tessera non e tra i campi che puo scrivere, anche se arriva nell'input.
`updateUserProfileAsAdmin` rilegge sessione e
ruolo a ogni chiamata e aggiunge `username`, `role` e `qr_content`: un
username nuovo usa
3-24 caratteri lowercase/numeri/underscore, un username invariato resta valido
anche se creato con la regola precedente, e un admin non puo togliersi il
ruolo quando e l'unico (`last_admin`). Entrambe usano il client cookie di chi
richiede, mai la chiave `service_role`: RLS e trigger restano l'ultima
barriera anche davanti a un bug dell'interfaccia.

Limiti: display name 1-100 dopo trim, nome e cognome fino a 60 caratteri dopo
trim (vuoti ammessi), contenuto QR fino a 200 caratteri su una sola riga senza
caratteri di controllo (vuoto ammesso), bio fino a 300 caratteri contati come
in PostgreSQL, uno dei sei temi. Sulla tessera Nome e Cognome compaiono solo
quando entrambi sono valorizzati, altrimenti si mostra il nome visualizzato.
L'avatar va caricato prima nel bucket
`avatars` come `<id proprietario>/<uuid>.webp` e passato all'azione, che
verifica prefisso e presenza dell'oggetto. Senza `avatarPath` e senza
`removeAvatar` l'avatar esistente resta invariato; inviarli insieme e un
errore. Il profilo si aggiorna prima del file. Se la rimozione del vecchio
file fallisce l'esito e `partial` con `pendingPaths` da riconciliare; se dopo
un UPDATE fallito non si riesce a rimuovere il nuovo upload l'esito e
`rollback`. I log registrano operation ID, ID del profilo e percorsi relativi,
mai bio o URL firmati. Verificare con `npm run test:profile`.

### Notifiche push: Actions e aggancio al feed

`app/actions/push.ts` espone quattro Server Actions che rileggono sessione e
profilo sul server:
- `savePushSubscription`: valida endpoint `https:`, chiavi Base64 URL-safe e
  `userAgent` (troncato a 300 code point), rimuove eventuali righe con lo stesso
  endpoint intestate a un altro utente tramite `createAdminClient()` e salva con
  il client cookie `read-write`.
- `removePushSubscription`: elimina la subscription del dispositivo corrente
  filtrando su `endpoint` e `user_id` del chiamante.
- `updateNotificationPreferences`: aggiorna soltanto `notify_new_posts` e
  `notify_new_polls` sul proprio profilo e rivalida `/settings/profile`.
- `sendTestPushNotification`: invia una notifica di prova ai soli dispositivi
  dell'utente corrente (o restituisce `not_configured` se mancano le chiavi
  VAPID).

`createPost` e `createPoll` pianificano l'avviso al gruppo con `after()` di
`next/server` sul ramo di successo, escludendo l'autore e i membri con la
relativa preferenza disattiva: eventuali errori di invio sono isolati nel
callback e non alterano l'esito della creazione. Gli endpoint che rispondono
`404` o `410` vengono eliminati in batch lato server.

## Pagine e flusso

- Shell condivisa: `/`, `/polls`, `/calendar`, `/u/[username]`,
  `/settings/profile` e `/admin/*` stanno sotto il layout
  `app/(app)/layout.tsx`, che rende header, barra inferiore e area contenuti una
  sola volta per visita. Durante la navigazione tra queste pagine la shell resta
  montata e utilizzabile e cambia solo l'area contenuti, che mostra subito uno
  scheletro di caricamento annunciato agli assistenti (`app/(app)/loading.tsx`,
  con varianti a card per `/polls` e a griglia per `/calendar`) finche il server
  non invia la pagina. L'aspetto segue il design system in `app/globals.css`
  (token semantici per Light e Dark mode, tipografia Red Hat Text / Instrument
  Sans / Red Hat Mono, classi condivise `button`, `card`, `badge`, `field`,
  `alert`): header sticky con riquadro del logo, navigazione con icone e stato
  attivo, chip utente con menu; su mobile barra inferiore a cinque voci e
  controlli di almeno 44x44 CSS pixel con safe area.
- `/login`: email/password, errori accessibili e pulsante disabilitato durante
  l'accesso. Non esistono registrazione pubblica o link di signup.
- `/`: nell'header l'avatar (o le iniziali) e il nome sono cliccabili verso il
  proprio `/u/<username>`, con collegamento rapido a **Impostazioni profilo**;
  badge ruolo, logout e i link admin **Gestione utenti**, **Gestione sondaggi**
  e **Pulizia post** restano invariati. La pagina mostra solo i post: composer
  nuovo post collassato dietro il pulsante `Nuovo post` nell'intestazione pagina
  e trigger compatto «Scrivi un aggiornamento o incolla un link...» (la bozza
  resta montata quando il pannello e collassato); card e azioni
  disponibili ai membri autenticati. Un profilo non configurato o un errore
  database produce un messaggio distinto con possibilita di uscire.
- `/polls`: solo sondaggi, con composer collassato dietro il pulsante `Nuovo
  sondaggio` nell'intestazione pagina e trigger compatto. Il composer si apre
  con lo switch segmentato **Sondaggio classico / Sondaggio evento** e pubblica
  con **Crea sondaggio**. Le card mostrano la riga di stato `Aperto · Scade …`
  o `Chiuso`, il badge `Classico` o `Evento` con il colore scelto, il numero di
  votanti in testata e, per la scelta multipla, i voti espressi con i pulsanti
  **Salva voto / Ritira voto**. Risultati, percentuali e dettaglio «Vedi
  votanti» restano sempre visibili.
- `/calendar`: griglia mensile con pallino nel colore dell'evento sotto il
  numero del giorno, oggi con contorno e giorno selezionato pieno, legenda e
  pulsante **Oggi** per tornare al mese corrente. L'elenco `Eventi del …`
  mostra il conteggio della giornata, orario, luogo, chip degli appunti e le
  azioni di modifica per autore e amministratori.
- `/u/[username]`: profilo pubblico presentato come tessera del gruppo:
  introduzione «Profilo socio» con l'azione contestuale fuori dalla tessera,
  intestazione con il logo usato in header e login, il nome "Riprendiamoci" e
  l'etichetta «Tessera Socio», striscia d'accento, bordo avatar e badge Admin
  nel colore del tema del socio, avatar (o iniziali), Nome e Cognome quando
  entrambi sono valorizzati (altrimenti il nome visualizzato), `@username`,
  bio, QR code se l'admin ne ha impostato il contenuto (con la didascalia
  «Scansiona per verificare»), data di iscrizione, numero di post e
  l'etichetta «Tessera valida · anno corrente». I post
  sono paginati come nel feed e senza composer. Il pulsante e contestuale:
  **Modifica profilo** per il proprietario, **Modifica utente** per un admin
  che guarda un profilo altrui, nessuno per gli altri. Username inesistente
  restituisce 404; errori di lettura sono distinti da zero post.
- `/settings/profile`: display name, Nome e Cognome facoltativi (con il
  suggerimento sulla tessera), bio con contatore su 300 caratteri,
  selettore del tema con sei swatch e anteprima immediata, avatar con
  anteprima circolare locale e rimozione. Username e ruolo sono in sola
  lettura e non esiste alcun campo per il contenuto QR della tessera.
  Salvataggio con conferma accessibile; in caso di errore i dati
  inseriti restano nel form. Tra il form del profilo e le notifiche compare
  la card **Password** con i campi **Password attuale**, **Nuova password** e
  **Conferma nuova password** e il pulsante **Aggiorna password**: richiede la
  password attuale e, a cambiamento riuscito, la sessione resta valida.
  Segue la sezione **Notifiche** con
  lo stato del dispositivo (valutato dopo il mount tra *Attive su questo
  dispositivo*, *Disattivate*, *Permesso bloccato nelle impostazioni del
  browser*, *Installa l'app su Home su iOS per attivarle*, *Browser non
  supportato* e *Notifiche non configurate*), il pulsante di attivazione o
  disattivazione, il conteggio dei dispositivi collegati (o *non disponibile*
  in caso di errore), i toggle **Avvisami per nuovi post** e **Avvisami per
  nuovi sondaggi** (salvati al cambio) e **Invia notifica di prova**.
- `/`: in cima alla home compare il banner di installazione PWA (nascosto in
  modalita autonoma o dopo la chiusura salvata in `localStorage`) con pulsante
  **Installa app** su Android/Chrome oppure istruzioni in due passi su iOS
  Safari.
- `/admin/users`: elenco con avatar o iniziali, username e nome cliccabili
  verso `/u/<username>`, link **Modifica** per ogni riga, ruolo e data di
  creazione, dal piu recente (timestamp assenti in fondo, username come
  spareggio). Errori di caricamento e lista vuota sono distinti. Il form crea
  un utente `user` di default oppure un altro `admin`, mostra conferma/errori
  e svuota la password al successo.
- `/admin/users/[id]/edit`: riservata agli admin, precompila display name,
  nome, cognome,
  username, bio, tema, ruolo, contenuto QR della tessera e avatar dell'utente
  selezionato. Cambiare lo
  username sposta l'indirizzo del profilo: il nuovo `/u/<username>` risponde
  subito e il vecchio restituisce 404. Sotto il form del profilo compare la
  card **Password** con **Nuova password**, **Conferma nuova password** e il
  pulsante **Aggiorna password**: ha un invio indipendente dal salvataggio del
  profilo e non invia alcuna email. Un id inesistente restituisce 404.
- `/admin/cleanup`: scelta della soglia, anteprima esatta e conferma esplicita;
  qualsiasi modifica allo snapshot invalida il token e richiede una nuova
  anteprima.
- `/admin/polls`: riservata agli admin, elenca tutti i sondaggi dal piu
  recente con filtri `Tutti | Aperti | Chiusi` nell'indirizzo (`?stato=`),
  badge, autore, data di creazione, scadenza o chiusura e numero di votanti.
  Azioni rapide Modifica, Chiudi/Riapri ed Elimina con conferma; elenco vuoto
  ed errore di lettura sono distinti.

Dopo il bootstrap, accedere con il primo admin e aprire **Gestione utenti**.
Creare gli altri membri qui: gli account sono subito pronti al login e la
sessione dell'admin non cambia. Trasmettere le credenziali al membro con un
canale sicuro esterno; non incollarle in chat o nel repository. Le notifiche
push e la configurazione PWA sono descritte nelle sezioni dedicate (verifica
manuale consigliata: su Android Chrome installazione dal banner e ricezione
notifica; su iOS Safari aggiunta a schermata Home, apertura dall'app
installata, attivazione dalla sezione Notifiche e ricezione notifica); i
sondaggi sono descritti nella sezione dedicata; il cambio della propria
password e l'impostazione della password di un membro sono descritti in
«Server Actions» e valgono anche per recuperare una password smarrita; cambio
email ed eliminazione dell'account restano fuori perimetro.

### Test riproducibili

I test mirati senza accesso al progetto Supabase sono:

```powershell
npm run test:db-tools
npm run test:config
npm run test:proxy
npm run test:pwa
npm run test:design-tokens
npm run test:actions
npm run test:feed
npm run test:profile
npm run test:polls
npm run test:push
npm run test:media
npm run test:opengraph
npm run test:pages
npm run test:feed-ui
npm run test:cleanup-ui
npm run test:profile-ui
npm run test:polls-ui
npm run test:navigation-ui
npm run test:push-ui
```

`test:pages` verifica rendering del layout condiviso composto con ogni pagina
(shell resa una volta e assente senza profilo valido), guard admin prima della
query e distinzione lista vuota/errore con dati fittizi, senza modificare il DB.
I test usano il supporto sperimentale ai mock di modulo di Node; il relativo
warning e previsto. Gli import server con estensione esplicita sono compatibili
sia con Next.js sia con il runner ESM.

Per i test reali usare solo il progetto di sviluppo configurato in `.env.local`.
Installare Chromium con `npx playwright install chromium` se mancante.
In un terminale avviare il server locale con `npm run build`, poi
`npm run start -- --hostname 127.0.0.1 --port 3000`. In un altro:

```powershell
$env:LOCAL_TEST_URL = "http://127.0.0.1:3000"
npm run test:rls
npm run test:push-rls
npm run test:ui
Remove-Item Env:LOCAL_TEST_URL
```

`test:ui` verifica a 320 CSS pixel login/logout, ruoli, elenco e ordinamento,
pending, creazione pronta al login, collisioni/rollback, password non restituita
e invocazioni dirette delle azioni con sessione user o senza sessione; copre
anche il cambio della propria password dalle impostazioni (card tra profilo e
notifiche, errori su conferma e password attuale, sessione conservata,
password precedente rifiutata e nuova accettata) e l'impostazione della
password di un utente e dell'admin stesso dalla pagina di modifica, senza
cambi dovuti a invocazioni dirette negate.
Gli account temporanei vengono eliminati; un cleanup fallito e un test fallito
e richiede riconciliazione degli id segnalati prima di riprovare.
Questi test non creano il primo amministratore permanente.

`test:feed-ui` usa un account temporaneo per verificare in Chromium composer,
upload WebP, errori/retry, modifica, eliminazione, lightbox e paginazione a
320 CSS pixel; i post e i file della fixture vengono rimossi. `test:cleanup-ui`
verifica anteprima, conteggi Database/Storage, invalidazione della soglia e
dialogo di conferma; annulla il dialogo e non elimina i post candidati
preesistenti. `test:profile-ui` usa due membri e un admin temporanei per
verificare in Chromium header e collegamenti al profilo, form impostazioni
(con nome, cognome, contatore bio, anteprima tema e avatar), azioni contestuali
su `/u/<username>`, la tessera con nome e cognome e il QR code decodificato
dello screenshot a 320 CSS pixel (deviceScaleFactor 3, Light e Dark) con
`jsqr` come dipendenza di sviluppo,
modifica amministrativa con cambio username (il vecchio indirizzo mostra la pagina 404 con noindex),
upload dell'avatar dell'admin per altri utenti, redirect anonimo e layout a
320 CSS pixel. `test:navigation-ui` usa un account temporaneo per verificare in
Chromium, a 1280 CSS pixel e a 320 CSS pixel in Dark mode, che il passaggio tra
Post, Sondaggi e Calendario mostri subito lo scheletro mantenendo lo stesso
header, che a ogni clic i dati vengano richiesti di nuovo al server, che la
navigazione resti utilizzabile durante il caricamento e che non compaia
overflow; rallenta appositamente le risposte del server e non crea contenuti.
Tutti richiedono il server locale e le credenziali Supabase
di sviluppo in `.env.local`; per la pagina cleanup il server deve inoltre
ricevere `CLEANUP_CONFIRMATION_SECRET`.

### Calendario e sondaggi evento (Riprendiamoci)

La scheda `/calendar` e i sondaggi di tipo evento sono gestiti dalla migration
[calendar_and_event_polls](supabase/migrations/20261208120000_calendar_and_event_polls.sql).
La finalizzazione dei sondaggi evento scaduti avviene:
- immediatamente alla chiusura manuale anticipata;
- in modo lazy idempotente al caricamento server di `/calendar`, `/polls` e `/admin/polls`;
- tramite l'endpoint protetto `GET /api/cron/finalize-event-polls` autenticabile
  con header `Authorization: Bearer <CRON_SECRET>` (ad es. da Vercel Cron o
  scheduler esterno / `pg_cron` + `pg_net` su Supabase).

Verifiche dedicate:

```powershell
npm run test:calendar
npm run test:calendar-rls
npm run test:calendar-ui
```

### Tessera del profilo: nome, cognome e QR code

Applicare la migration della tessera soltanto a un progetto Supabase di
sviluppo/test dedicato, dal SQL Editor come `postgres`:

1. Eseguire una volta
   [la migration della tessera](supabase/migrations/20261211120000_profile_membership_card.sql),
   dopo quelle di auth-and-roles, del feed, dei profili, dei sondaggi, delle
   notifiche push e del calendario. Aggiunge a `profiles` le colonne
   `first_name` e `last_name` (nullable, da 1 a 60 caratteri quando
   valorizzate) e `qr_content` (nullable, al massimo 200 caratteri, su una
   sola riga, senza caratteri di controllo), sostituisce il trigger
   `profiles_protect_fields` in modo che il contenuto QR sia modificabile
   solo dagli admin e chiude con `NOTIFY pgrst, 'reload schema'`.
   `npm run db:migrate` esegue solo la migration auth iniziale e non va usato
   per questa.
2. Eseguire integralmente
   [i test SQL della tessera](supabase/tests/profile_membership_card.sql), poi
   rieseguire quelli di user-profiles, auth-and-roles, feed, push e sondaggi
   per confermare che nulla sia regredito. Tutti terminano con `ROLLBACK`.
3. Rigenerare i tipi con `npm run db:types` e verificare con
   `npm run typecheck`.
4. Eseguire `npm run test:profile-rls` sul progetto di sviluppo: crea account
   temporanei e verifica via API REST le policy, il trigger e i vincoli dei
   nuovi campi, e tenta il cleanup di tutti gli account.

La pagina `/u/[username]` mostra la tessera del gruppo con il logo usato in
header e login (`/icons/logo.png`, nome "Riprendiamoci"), la fascia del tema
del profilo, avatar oppure iniziali, Nome e Cognome quando entrambi sono
valorizzati (altrimenti il nome visualizzato), `@username`, badge `Admin`,
bio, il QR code se l'admin ne ha impostato il contenuto, data di iscrizione e
numero di post. Il QR e generato sul server come SVG inline con
`qrcode-generator` (MIT, senza dipendenze): moduli scuri su fondo bianco con
zona di quiete, identico in Light e Dark mode. Il contenuto del QR non e
interpretato dall'app: e testo visibile a chi apre il profilo, non viene mai
reso come link e non finisce nei log. Il membro modifica Nome e Cognome da
`/settings/profile`; l'admin li cambia insieme al contenuto QR da
`/admin/users/[id]/edit`. Lasciando vuoto il contenuto QR la tessera non
mostra alcun codice.

