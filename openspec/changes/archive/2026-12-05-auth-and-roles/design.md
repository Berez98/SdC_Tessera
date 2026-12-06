# Design

## Context

Vedere [proposal.md](./proposal.md) per motivazione e perimetro. L'ispezione della root ha trovato solo OpenSpec e skill locali: nessun `package.json`, sorgente, migration, test o specifica principale. Il documento di progetto prescrive Next.js App Router/TypeScript/Tailwind, Supabase gratuito, RLS esplicita e chiavi privilegiate solo lato server.

L'utente ha confermato l'inclusione dello scaffold minimo, mantenendo esattamente le sei fasi richieste. Questo documento e le delta spec sono pianificazione: nessuna inizializzazione applicativa viene eseguita ora.

## Goals / Non-Goals

**Goals:**
- Separare autorizzazione applicativa, verifica dell'identita e privilegi database; la navigazione non sostituisce i controlli nelle Server Actions.
- Rendere errori, profili mancanti e provisioning parziale osservabili senza esporre segreti.
- Consentire bootstrap manuale e verifiche riproducibili su un progetto Supabase di test dedicato.

**Non-Goals:**
- Nessuna gestione password/reset/inviti, modifica ruoli via UI, cancellazione utenti via UI o provisioning automatico tramite trigger Auth.
- Nessuna PWA completa, caching offline, integrazione media o push. Nessuna transazione distribuita tra Auth e database.

## Decisions

### 1. Scaffold minimo e compatibilita del middleware

Usare Next.js 16 nell'ultima patch mantenuta disponibile al momento dell'implementazione, React compatibile e TypeScript strict; configurare Tailwind con lo scaffold ufficiale. Usare `app/` e `lib/` nella root, alias `@/*`, layout/globals minimi, `typecheck` come `tsc --noEmit` e `build` come `next build`. Creare lo scaffold senza sovrascrivere OpenSpec o skill presenti; lockfile versionato e `.gitignore` per segreti/build.

Durante apply l'utente ha approvato Next.js 16 e `proxy.ts` dopo che npm audit ha segnalato PostCSS vulnerabile nell'ultima patch Next.js 15. Preferire il fix ufficiale a override delle dipendenze. La protezione delle rotte resta il middleware richiesto, implementato con la nuova convenzione `proxy`. Lo scaffold viene predisposto nella fase 1 prima dei tipi TypeScript, non in una settima fase.

### 2. Profili, RLS e trigger

Migration nuova e timestampata in `supabase/migrations/` con i campi contrattuali di [user-roles](./specs/user-roles/spec.md). `username` usa un vincolo `CHECK (username ~ '^[a-z0-9_]+$')` e UNIQUE. Nessun campo email/password viene duplicato nei profili. Generare `lib/supabase/database.types.ts` dal database migrato; derivare il tipo applicativo `Role = 'admin' | 'user'` e validare i valori letti quando il generatore rappresenta il CHECK come semplice stringa.

`public.is_admin()` restituisce `EXISTS` sul profilo con `id = auth.uid()` e `role = 'admin'`. Usare `SECURITY DEFINER`, `SET search_path = public`, riferimenti qualificati e owner fidato capace di bypassare RLS; non abilitare FORCE RLS su questa tabella. Revocare EXECUTE da PUBLIC/anon, concederlo ad authenticated e service_role. Non scegliere un helper SECURITY INVOKER perche ricorsivo quando richiamato dalla policy della stessa tabella.

Definire policy `TO authenticated`:
- SELECT `USING (true)`;
- UPDATE `USING (id = auth.uid() OR public.is_admin())` e identico `WITH CHECK`;
- nessuna policy INSERT o DELETE.

Revocare privilegi tabella ai client anonimi; per authenticated concedere solo SELECT e UPDATE, e concedere le operazioni necessarie a service_role. Anche con grant futuri, l'assenza di policy INSERT/DELETE deve restare efficace.

Il trigger `BEFORE UPDATE` usa confronto `NEW.role IS DISTINCT FROM OLD.role`. Per richieste client `authenticated`, una variazione richiede `public.is_admin()`; le richieste anonime non hanno comunque privilegi ne policy. Le operazioni fidate service_role e SQL Editor devono poter eseguire provisioning/manutenzione, senza un bypass controllato dai dati del profilo o da metadata utente. Usare contesto JWT attendibile (`auth.role()`), non il `current_user` di una funzione SECURITY DEFINER, per riconoscere il chiamante. Un cambiamento proibito solleva errore SQL e annulla l'UPDATE. Testare concretamente la promozione sia da admin autenticato sia da SQL Editor.

Non introdurre un trigger su `auth.users`: competerebbe con l'inserimento esplicito richiesto dall'azione admin. Il primo account creato in Dashboard richiede INSERT manuale del profilo; lo snippet UPDATE da solo non basta. Entrambi sono in [user-roles](./specs/user-roles/spec.md).

### 3. Tre client e configurazione

- `lib/supabase/client.ts`: browser client `@supabase/ssr`, tipizzato con Database, URL e publishable key pubblici.
- `lib/supabase/server.ts`: client per richiesta con `await cookies()` e adapter `getAll`/`setAll`; le Actions possono scrivere cookie, i Server Components leggono la sessione gia aggiornata dal middleware. Distinguere esplicitamente il contesto di sola lettura: non tentare scritture vietate e non mascherare errori inattesi con catch generici.
- `lib/supabase/admin.ts`: `import 'server-only'`, client `@supabase/supabase-js` con `SUPABASE_SECRET_KEY`, `persistSession: false`, `autoRefreshToken: false`, `detectSessionInUrl: false`. Nessuna condivisione dello stato sessione con il client cookie-based.

`.env.example` contiene esclusivamente segnaposto per `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`. L'utente ha approvato le chiavi moderne `sb_publishable_`/`sb_secret_`; il ruolo database privilegiato resta `service_role`. Verificare configurazione all'uso dei client con errori server espliciti; mai aggiungere prefisso NEXT_PUBLIC alla chiave privilegiata. Il middleware non importa il client admin.

Alternativa rifiutata: un singolo client service_role per tutte le query, che annullerebbe RLS e aumenterebbe il rischio di esposizione. L'elenco usa il client server autenticato, perche SELECT e gia consentita dalla RLS; il client admin serve solo al provisioning autorizzato.

### 4. Session refresh e autorizzazione delle rotte

`proxy.ts` usa un client SSR legato a `NextRequest`/`NextResponse` e verifica l'identita con `auth.getUser()`, non con la sola lettura non verificata di `getSession()`. Propaga i cookie rinnovati alla request per i Server Components e alla response, copiandoli anche quando costruisce una risposta redirect.

Il matcher intercetta tutte le rotte applicative, incluse richieste alle Server Actions, ma esclude `_next/static`, `_next/image`, favicon e asset pubblici effettivi dello scaffold. Non escludere indiscriminatamente tutte le URL contenenti un punto. `/login` e l'unica pagina pubblica.

Ordine: verificare/rinnovare sessione; anonimo fuori login -> `/login`; autenticato su login -> `/`; autenticato su `/admin` o prefisso `/admin/` -> leggere il proprio profilo con client autenticato, ammettere solo admin, altrimenti `/`. Non considerare `/administrator` parte del prefisso admin.

Sessioni invalide sono gestite come non autenticate; errori operativi Auth/DB vengono registrati e non concedono accesso. Profilo mancante o lookup ruolo fallito nega admin. La shell distingue profilo mancante da errore DB e mostra errore non sensibile con logout, senza assegnare implicitamente `user` o creare un redirect loop. Le pagine server verificano comunque utente/profilo; helper server condiviso per verifica admin usato da pagina e azione.

Alternativa rifiutata: affidare tutto al middleware o a badge/link client, perche un'azione puo essere invocata direttamente e il ruolo puo essere revocato dopo il rendering.

### 5. Server Actions e input

`app/actions/auth.ts` espone `signIn(email, password)` e `signOut()`, mentre `app/actions/admin.ts` espone `createUserAsAdmin({ email, password, username, displayName, role })`. Adapter di form stretti possono tradurre FormData senza alterare il contratto. Usare risultati discriminati per successo/errori di campo/errori operativi; eseguire redirect fuori dai blocchi di gestione errori, poiche Next.js implementa redirect tramite eccezione.

Assunzioni applicative minori: trim di email e display name, username gia canonico senza conversione automatica in lowercase; email sintatticamente valida entro 254 caratteri, username 1-32 caratteri con regex del DB, display name non vuoto entro 100 caratteri, password 8-128 caratteri invariata, ruolo obbligatorio in enum. Documentare i limiti; la policy password del progetto Supabase deve essere compatibile e puo imporre ulteriori vincoli, segnalati senza successo fittizio. La UI propone `user` come default, ma il server valida sempre. Evitare una nuova libreria di validazione se guardie tipizzate condivise bastano.

Login usa `signInWithPassword` sul client cookie-based, errori credenziali generici e redirect a `/` solo dopo successo. Logout usa `auth.signOut({ scope: 'local' })`, poi redirect a `/login`; un errore resta visibile e non dichiara successo.

Creazione:
1. Verificare utente Auth e ruolo corrente sul server; errore o assenza nega l'operazione prima di usare privilegi.
2. Validare campi e, opzionalmente, controllare username per feedback anticipato; UNIQUE rimane arbitro delle collisioni concorrenti.
3. Usare `auth.admin.createUser({ email, password, email_confirm: true })` senza passare il ruolo ai metadata come fonte autorizzativa.
4. Inserire con service_role `profiles` con il nuovo id e i dati validati.
5. Su errore insert chiamare `auth.admin.deleteUser(newUser.id)` solo per l'id appena creato. Se il rollback fallisce, registrare id, codice errore primario/compensativo e segnalare intervento necessario; non registrare form, password, token o chiavi.
6. Solo dopo entrambi i successi invalidare `/admin/users` e restituire conferma senza password.

Alternativa rifiutata: registrazione pubblica con trigger profilo o inviti email, incompatibili rispettivamente con accesso chiuso e vincolo SMTP. La compensazione e preferita a una falsa transazione SQL che non include il servizio Auth.

### 6. Pagine e interazione

`app/login/page.tsx`, `app/page.tsx` e `app/admin/users/page.tsx` sono entry server; isolare i form interattivi in componenti client minimi. Login email/password senza signup. La shell legge il profilo, presenta display name e username, badge, logout e link admin condizionale.

La pagina admin verifica autorizzazione prima della query, seleziona `username, display_name, role, created_at` e ordina per data creazione decrescente e username come tie-break. Visualizzare date in formato italiano coerente. Gestire esplicitamente errore query e lista vuota; elenco a card su mobile o tabella adattiva senza overflow. Campi con label/autocomplete appropriati, password di creazione `new-password`, pending e feedback `aria-live`; non serializzare password negli action state restituiti. Al successo aggiornare elenco e svuotare password.

Non introdurre una pagina profilo modificabile o gestione ruoli UI; i controlli database sugli UPDATE si verificano direttamente nelle prove RLS.

## Risks / Trade-offs

- [Signup nascosto ma ancora attivo nel provider] -> Disabilitare "Allow new users to sign up" in Dashboard e verificare signup diretto con chiave publishable; la migration non configura Auth.
- [Owner helper o trigger errato] -> Testare RLS reale e promozione SQL; controllare SECURITY DEFINER, search_path, grant e assenza di ricorsione.
- [Rollback Auth fallito lascia orfano] -> Errore esplicito, log server con id e riconciliazione manuale mirata; nessun retry indiscriminato che crei altri utenti.
- [Cookie rinnovati persi nei redirect] -> Verifiche su sessione rinnovabile e risposte redirect, non solo happy path login.
- [Ruolo revocato tra controllo e creazione] -> Rilettura per ogni Action; resta una finestra non atomica tra controllo e API Auth. Revoche concorrenti con operazioni in corso non sono una garanzia transazionale di questo change.
- [SELECT profili aperta a tutti gli autenticati] -> Scelta richiesta, limitata ai dati profilo senza email/password; nessuna promessa di riservatezza tra membri.
- [Versione middleware e dipendenze] -> Patch mantenuta Next.js 16 e lockfile; verificare compatibilita e npm audit durante scaffold, non usare versione obsoleta per aggirare errori.
- [Build non prova i controlli database] -> Eseguire scenari RLS e Auth oltre a typecheck/build.

## Migration Plan

1. Predisporre scaffold, migration e tipi; usare un progetto Supabase di test dedicato, non modificare ambienti condivisi senza autorizzazione.
2. Applicare migration, verificare grant/RLS/helper/trigger, disabilitare signup pubblico e creare/promuovere il primo admin con gli snippet della spec.
3. Configurare variabili locali e Vercel senza versionare segreti; mantenere le pagine dipendenti dalla sessione dinamiche, senza query Auth/DB durante prerender statico.
4. Verificare due identita (admin/user), anonimo, signup diretto, rinnovo cookie, invocazioni dirette delle Actions, vincoli SQL, rollback e UX a 320 CSS pixel.
5. Eseguire `npm run typecheck` e `npm run build` con configurazione di test valida e riportare eventuali limiti di accesso all'ambiente, senza sostituire prove reali con i soli mock.

Rollback del rilascio: disabilitare accesso all'app o ripristinare il precedente deployment mantenendo signup pubblico disabilitato. Essendo il primo schema, non eliminare automaticamente tabella/utenti: salvare i dati e applicare eventuale migration inversa solo con autorizzazione esplicita, per non perdere profili. La compensazione durante provisioning elimina esclusivamente l'account appena creato dalla singola operazione fallita.
