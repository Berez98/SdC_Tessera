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

`npm run test:proxy` controlla autorizzazione, errori e cookie del middleware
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

Se INSERT profilo fallisce, l'azione elimina solo l'utente Auth appena creato.
Se anche il rollback fallisce, l'interfaccia segnala creazione incompleta e
il log server contiene l'id da riconciliare. Verificare quel solo id in
Dashboard: eliminare l'orfano o completarne il profilo dopo aver risolto la
causa. Non riprovare alla cieca e non includere password/token nei log.
Gli stati restituiti ai form contengono solo esito, messaggi ed errori di campo.

## Pagine e flusso

- `/login`: email/password, errori accessibili e pulsante disabilitato durante
  l'accesso. Non esistono registrazione pubblica o link di signup.
- `/`: nome visualizzato, username, badge ruolo e logout. Solo l'admin vede
  **Gestione utenti**; un profilo non configurato o un errore database produce
  un messaggio distinto con possibilita di uscire.
- `/admin/users`: elenco con username, nome, ruolo e data, dal piu recente
  (timestamp assenti in fondo, username come spareggio). Errori di caricamento
  e lista vuota sono distinti. Il form crea un utente `user` di default oppure
  un altro `admin`, mostra conferma/errori e svuota la password al successo.

Dopo il bootstrap, accedere con il primo admin e aprire **Gestione utenti**.
Creare gli altri membri qui: gli account sono subito pronti al login e la
sessione dell'admin non cambia. Trasmettere le credenziali al membro con un
canale sicuro esterno; non incollarle in chat o nel repository.
Feed, post, foto, profili avanzati, sondaggi e push non sono implementati.

### Test riproducibili

I test mirati senza accesso al progetto Supabase sono:

```powershell
npm run test:db-tools
npm run test:config
npm run test:proxy
npm run test:actions
npm run test:pages
```

`test:pages` verifica rendering della shell, guard admin prima della query
e distinzione lista vuota/errore con dati fittizi, senza modificare il DB.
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
npm run test:ui
Remove-Item Env:LOCAL_TEST_URL
```

`test:ui` verifica a 320 CSS pixel login/logout, ruoli, elenco e ordinamento,
pending, creazione pronta al login, collisioni/rollback, password non restituita
e invocazioni dirette della Action con sessione user o senza sessione.
Gli account temporanei vengono eliminati; un cleanup fallito e un test fallito
e richiede riconciliazione degli id segnalati prima di riprovare.
Questi test non creano il primo amministratore permanente.
