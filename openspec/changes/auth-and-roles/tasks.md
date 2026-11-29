# Tasks

Questo checklist include lo scaffold minimo concordato e mantiene le sei fasi richieste. Eseguire le verifiche Supabase su un progetto di test dedicato; non modificare un ambiente condiviso senza autorizzazione. Riferimenti: [design](./design.md), [auth](./specs/user-auth/spec.md), [ruoli](./specs/user-roles/spec.md), [gestione utenti](./specs/admin-user-management/spec.md).

## 1. Migration SQL + RLS + tipi TypeScript del database

- [x] 1.1 Predisporre lo scaffold minimo Next.js 16 nell'ultima patch mantenuta, App Router/TypeScript strict/Tailwind, alias `@/*`, layout, `.gitignore`, lockfile e script `typecheck`/`build`, senza sovrascrivere OpenSpec o skill; verificare installazione delle dipendenze dichiarate e presenza della struttura prevista.
- [x] 1.2 Creare migration timestampata in `supabase/migrations/` con `profiles`, PK/FK cascade, username unique/not null/regex lowercase, display name not null, ruolo default/check e timestamp default; applicarla al DB di test e verificare vincoli invalidi, default e cancellazione Auth con cascade.
- [x] 1.3 Definire `public.is_admin()` SECURITY DEFINER con `SET search_path = public`, owner fidato e grant EXECUTE limitati; abilitare RLS nella stessa migration, SELECT autenticati, UPDATE proprio/admin con USING e WITH CHECK, nessuna policy INSERT/DELETE client e grant tabella coerenti; verificare helper per admin/user/profilo assente e policy senza ricorsione.
- [x] 1.4 Aggiungere trigger BEFORE UPDATE contro cambiamenti del ruolo da non-admin, senza bloccare ruolo invariato o operazioni fidate; predisporre ed eseguire prove RLS riproducibili per anonimo, lettura autenticata, UPDATE proprio/altrui, spostamento id, escalation REST, UPDATE admin e INSERT/DELETE client negati anche per admin, controllando i dati persistiti oltre agli errori.
- [x] 1.5 Generare `lib/supabase/database.types.ts` dal DB migrato e introdurre il tipo/guardia `Role`; verificare corrispondenza di Row/Insert/Update e firma helper con schema e vincoli effettivi, senza cast non sicuri.
- [x] 1.6 Documentare in README migration, rigenerazione tipi, creazione Auth da Dashboard e snippet INSERT del profilo assente/UPDATE di promozione presenti nella spec; verificare bootstrap del primo admin sul DB di test e promozione SQL di un profilo esistente, senza dati reali versionati.

## 2. Configurazione client Supabase (`client`, `server`, `admin`) e aggiornamento `.env.example`

- [x] 2.1 Dichiarare/installare `@supabase/ssr`, `@supabase/supabase-js` e `server-only`; creare `lib/supabase/client.ts` e `lib/supabase/server.ts` tipizzati, con adapter cookie per richiesta e distinzione lettura Server Components/scrittura Actions; verificare creazione dei client nei contesti previsti e assenza di errori cookie occultati.
- [x] 2.2 Creare `lib/supabase/admin.ts` con `import 'server-only'`, service role e gestione sessione disabilitata; verificare che usi credenziali separate e che un'importazione client non sia consentita, senza lasciare fixture invalide nel progetto.
- [x] 2.3 Aggiornare `.env.example` con i tre segnaposto, controlli configurazione espliciti e README per configurazione locale/Vercel; verificare che mancanza delle variabili produca errore comprensibile e nessuna chiave privilegiata abbia prefisso pubblico.
- [x] 2.4 Documentare e disabilitare nel progetto Supabase di test la registrazione pubblica, mantenendo il provisioning admin disponibile; verificare che un signup diretto con chiave publishable sia rifiutato e non crei account, senza affidarsi alla sola UI.

## 3. Middleware di protezione rotte

- [x] 3.1 Implementare `proxy.ts` (middleware Next.js 16) con session refresh e identita verificata tramite `auth.getUser()`, trasferendo cookie alla request e a ogni response inclusi redirect; verificare con test mirati sessione valida, invalida e rinnovabile, inclusa conservazione di cookie/options nel redirect.
- [x] 3.2 Applicare redirect anonimo verso `/login`, autenticato da `/login` verso `/` e controllo profilo admin per `/admin` e `/admin/*`; verificare matrice anon/user/admin, profilo assente ed errore lookup, e assenza di match admin spurio su `/administrator`.
- [x] 3.3 Configurare matcher per tutte le rotte applicative con sole esclusioni degli asset/framework effettivi; verificare richieste a statici e login senza redirect loop e che una rotta applicativa con punto nel percorso resti protetta.
- [x] 3.4 Documentare nel README confini middleware/controlli server, esclusioni e gestione profilo mancante/errori; verificare che errori operativi siano registrati senza segreti e non concedano privilegi.

## 4. Server Actions di login, logout e creazione utenti admin

- [x] 4.1 Implementare helper server di autorizzazione condiviso da pagina admin e azione, rileggendo identita e ruolo dal profilo per ogni richiesta; verificare con test mirati rifiuto anonimo/user/profilo assente/errore DB/ruolo revocato prima di qualsiasi provisioning.
- [x] 4.2 Implementare validazione server tipizzata di email, password, username, displayName e role con risultati discriminati e limiti del design; verificare campi mancanti, enum invalido, username uppercase/non ammesso, email invalida e limiti esatti password 7/8/128/129, username 0/1/32/33 e display name vuoto/100/101, preservando la password senza trim.
- [x] 4.3 Implementare `signIn(email, password)` e `signOut()` con client cookie-based, redirect solo al successo e scope locale di logout; verificare login riuscito/errato, cookie e logout riuscito/fallito, senza catturare i redirect del framework come errori applicativi.
- [x] 4.4 Implementare `createUserAsAdmin({ email, password, username, displayName, role })` con `auth.admin.createUser({ email, password, email_confirm: true })`, INSERT profilo service_role e aggiornamento elenco solo al successo; verificare account confermato, dati profilo e sessione admin invariata, oltre a email/username duplicati.
- [x] 4.5 Implementare compensazione con `auth.admin.deleteUser(newUser.id)` quando fallisce INSERT; aggiungere test mirati per insert fallito/rollback riuscito, rollback fallito e errore Auth iniziale, verificando nessuna cancellazione di account preesistenti, nessun falso successo e log id orfano senza password/token/chiavi.
- [x] 4.6 Documentare nel README limiti input, password policy compatibile, provisioning senza SMTP ed errori/riconciliazione orfani; verificare che istruzioni e risultati delle Actions coincidano e che nessuno stato restituito contenga password.

## 5. Pagine UI (`/login`, `/`, `/admin/users`)

- [x] 5.1 Realizzare `/login` mobile-first con email/password, label/autocomplete, pending e messaggi accessibili, senza signup; verificare login reale riuscito/errato, navigazione tastiera e assenza di overflow a 320 CSS pixel.
- [x] 5.2 Realizzare `/` con verifica sessione server, display name/username, badge ruolo, logout e link admin condizionale; verificare admin/user, logout reale e stati distinti di profilo mancante/errore DB senza default silenzioso o loop.
- [x] 5.3 Realizzare `/admin/users` con verifica server prima della query, elenco username/display name/ruolo/data, ordinamento del design e stati vuoto/errore distinti; verificare campi e ordine, accesso user negato e layout mobile senza overflow.
- [x] 5.4 Integrare form creazione con tutti i campi e ruolo predefinito `user`, pending, errori campo/operativi e conferma; verificare creazione reale con elenco aggiornato e password svuotata, errore senza falso successo e navigazione tastiera con feedback accessibile.
- [x] 5.5 Documentare nel README i percorsi e il flusso admin/login senza introdurre funzionalita fuori scope; verificare corrispondenza delle istruzioni con le tre pagine e assenza di link a funzionalita non implementate.

## 6. Verifica finale con `npm run typecheck` e `npm run build`

- [x] 6.1 Eseguire la verifica integrata con anonimo/admin/user sul progetto di test: signup pubblico negato, bootstrap, login/logout, cookie rinnovati nei redirect, protezione di tutte le rotte, invocazione diretta Actions non autorizzata e creazione account login-ready; verificare inoltre collisione username e compensazione, dati RLS persistiti e assenza della service role in bundle/payload client, senza riportare il valore del segreto.
- [x] 6.2 Eseguire `npm run typecheck` e correggere solo problemi introdotti dal change; completare quando il comando termina con exit code 0 e tipi database/ruoli/client/Actions risultano coerenti.
- [x] 6.3 Eseguire `npm run build` con configurazione valida e pagine session-dependent dinamiche; completare quando il comando termina con exit code 0 e il build non richiede query Auth/DB in prerender statico. Riportare separatamente eventuali verifiche Supabase non eseguibili per mancanza di accesso, senza dichiararle superate.
