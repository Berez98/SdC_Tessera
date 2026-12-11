# Design

## Context

Per le motivazioni vedere `proposal.md`; per i requisiti osservabili vedere `specs/*/spec.md`. Qui solo lo stato attuale e i vincoli che determinano l'approccio.

**Rotte e shell.** Le nove pagine autenticate (`/`, `/polls`, `/calendar`, `/u/[username]`, `/settings/profile`, `/admin/users`, `/admin/users/[id]/edit`, `/admin/polls`, `/admin/cleanup`) sono Server Components asincroni con `export const dynamic = "force-dynamic"`. Ognuna chiama `getCurrentProfile()` (o `requireAdmin()`), gestisce il fallimento con una card nuda (`<main>` + `LogoutButton`, senza shell), firma l'avatar del visitatore con `signAvatar()` e rende `<AppShell profile avatarUrl maxWidth?>` attorno al proprio contenuto. Non esiste alcun `loading.tsx` sotto `app/`. `app/layout.tsx` è il root layout (`html`/`body`, font, script del tema) e `/login` non ha shell. `proxy.ts` verifica la sessione con `getUser()` a ogni richiesta e, per `/admin/*`, anche il ruolo.

**Percorso dati per navigazione**, ricavato dal codice per un membro (da confermare con la misura prevista in `tasks.md`):

| Scheda | Passi sequenziali verso Supabase |
| --- | --- |
| `/` | `getUser` (proxy) → `getUser` → profilo → `getUser` → profilo (dentro `getFeedPage`) → `feed_items` → `posts` → URL firmati → firma avatar = 9 |
| `/polls` | come sopra più `finalizeDueEventPolls` prima di `feed_items`, dettagli sondaggi (`poll_options` + `poll_votes` + `calendar_events` in parallelo) e firma avatar = 11 |
| `/calendar` | come `/polls` con `calendar_events`, votanti + sondaggi, firma avatar; per l'admin anche pareggi e relative opzioni/voti = 10–12 |

L'intervallo effettivo dipende dalla deduplicazione automatica che Next.js applica alle `fetch` GET identiche nello stesso render, non garantita per le chiamate di supabase-js: per questo il conteggio va confermato e non va dato per scontato.

**Vincoli di Next.js 16.4.6** (documentazione inclusa in `node_modules/next/dist/docs` e sorgente `server/app-render/walk-tree-with-flight-router-state.js` e `create-component-tree.js`):
- Una rotta dinamica senza `loading.tsx` non viene precaricata e la navigazione attende l'intera risposta del server. Con `loading.tsx` la rotta viene precaricata fino al primo limite di caricamento, lo scheletro è immediato e la shell condivisa resta interattiva.
- Nella navigazione tra pagine sorelle il layout condiviso non viene ri-renderizzato: il server salta il segmento già presente sul client e riusa i suoi dati.
- Un layout che attende dati runtime (`cookies()`, letture) blocca il rendering dei figli: `loading.tsx`, che sta sotto il layout, non copre il layout stesso.
- I controlli di autenticazione non vanno affidati ai layout (sezione "Layouts and auth checks"): il layout può leggere i dati dell'utente per mostrarli, il controllo resta vicino ai dati.
- `React.cache` deduplica le chiamate nello stesso render; nelle Server Actions e nei Route Handlers non ha effetto e la funzione viene eseguita a ogni chiamata.

**Vincoli di progetto** (`openspec/project.md`, `README.md`): budget 0€ (Vercel Hobby, Supabase free tier); pagine e Actions verificano identità e ruolo sul server indipendentemente dal middleware; Service Worker senza caching di pagine o API autenticate; token semantici Light/Dark e 320 CSS pixel senza overflow; test eseguiti con il runner Node, mock di modulo e import con estensione esplicita.

## Goals / Non-Goals

**Goals:**
- Al clic su Post, Sondaggi o Calendario la shell resta al suo posto e l'area contenuti mostra subito uno scheletro, senza attendere il server.
- Ridurre le richieste sequenziali per navigazione: `/polls` da 9–11 a 7, `/calendar` da 10–12 a 6–8, `/` da 7–9 a 6 (stesse ipotesi della tabella sopra).
- Lasciare invariati URL, controlli di identità e ruolo, aggiornatezza dei dati a ogni navigazione e aspetto delle pagine, comprese le larghezze `2xl` di impostazioni profilo e modifica utente.

**Non-Goals:**
- Qualunque cache lato client del contenuto delle pagine o nel Service Worker.
- Modifiche al modello di verifica dell'identità (`getClaims()`, riuso nella pagina della verifica fatta dal proxy).
- Streaming della shell nei caricamenti hard (header visibile prima della risoluzione dell'identità).
- Percorso dati delle pagine admin (`getAdminPolls`), peso delle immagini, indici database, regioni di deploy, modalità sviluppo.

## Decisions

### 1. Route group `app/(app)` con un layout che rende la shell
- **Scelta**: tutte le pagine autenticate vengono spostate con `git mv` sotto `app/(app)/`, senza cambiare URL. `app/(app)/layout.tsx` è asincrono e fa una sola cosa:
  ```tsx
  export default async function AppLayout({ children }: { children: ReactNode }) {
    const viewer = await getCurrentProfile();
    if (!viewer.ok) return <div className="min-h-dvh bg-app">{children}</div>;
    return <AppShell profile={viewer.profile}>{children}</AppShell>;
  }
  ```
  Con un profilo valido la pagina viene renderizzata dentro la shell; senza, la card di errore della pagina resta nuda come oggi.
- **Il layout non è una barriera di autenticazione**: non reindirizza, non nasconde i figli e non sostituisce i controlli. Le pagine continuano a chiamare `getCurrentProfile()`/`requireAdmin()`, a fare `redirect("/login")`/`notFound()` e a mostrare la propria card di errore; le funzioni dati e le Actions restano invariate. È quanto consigliato da Next.js, e coerente con la regola di progetto per cui il middleware e la UI non sono una barriera sufficiente.
- **Perché aspettare nel layout**: l'identità serve alla shell (nome, ruolo, avatar, link al profilo) ed è richiesta comunque da ogni pagina prima dei propri dati, quindi il suo costo non si somma. I figli iniziano a renderizzarsi quando il layout ha risolto.
- **Alternativa A — `loading.tsx` per rotta senza layout condiviso**: respinta perché la shell, essendo dentro ogni pagina, sparirebbe durante il caricamento (header e barra inferiore che lampeggiano a ogni cambio scheda) e andrebbe duplicata in ogni scheletro.
- **Alternativa B — layout sincrono con header e barra inferiore in `<Suspense>`**: mostrerebbe subito la shell anche nei caricamenti hard, ma obbliga a spostare `<main>` nel layout, a trasformare le card di errore delle nove pagine e a gestire una shell-prova che diventa reale. Differita: nei caricamenti hard il layout blocca comunque solo per il tempo della verifica dell'identità, che la pagina attenderebbe in ogni caso.
- **Alternativa C — schede lato client in un'unica rotta**: respinta perché cambierebbe gli indirizzi e le specifiche di `mixed-feed` e `calendar-events`.

### 2. Limiti di caricamento e scheletri
- **Scelta**: tre file `loading.tsx` che usano un nuovo Server Component `PageSkeleton`:
  - `app/(app)/loading.tsx` — variante `feed`: copre `/` e, come ripiego, `/u/[username]`, `/settings/profile` e `/admin/*`;
  - `app/(app)/polls/loading.tsx` — variante `feed`;
  - `app/(app)/calendar/loading.tsx` — variante `calendar` (griglia mensile).
- `PageSkeleton` è un Server Component (nessun JavaScript client), con `data-skeleton="feed|calendar"`, `role="status"`, testo visivamente nascosto "Caricamento…", blocchi `motion-safe:animate-pulse` sui token `bg-surface`/`bg-surface-muted`, nessuna larghezza fissa (nessun overflow a 320 CSS pixel) e un'altezza vicina a quella del contenuto per limitare lo spostamento quando arriva la pagina.
- **Prefetch predefinito**: i `<Link>` di `SiteHeader` e `MobileBottomNav` non cambiano. Con un limite di caricamento Next.js precarica la rotta dinamica fino a quel limite: nel prefetch il server non renderizza la pagina ("Don't render this child") né il layout condiviso già sul client, quindi il precaricamento non aggiunge richieste a Supabase.
- **Nessuna cache client**: si evitano `prefetch={true}` (il contenuto prefetchato resta riusato per 5 minuti) e `staleTimes.dynamic` (dopo una mutazione `router.refresh()` aggiorna solo la rotta corrente: tornando a `/polls` si potrebbe rivedere un sondaggio ancora `tie_pending` appena risolto dal calendario). Ogni navigazione chiede dati freschi al server, come oggi.

### 3. Identità risolta una sola volta per richiesta con `React.cache`
- **Scelta**: in `lib/auth/session.ts` `getCurrentProfile` diventa `cache(async () => { ... })` con lo stesso corpo e lo stesso tipo di ritorno. Nessuna firma cambia: layout, pagine, `getFeedPage`, `getCalendarMonthData`, `getProfileByUsername` e le Actions continuano a chiamarla. Nel caricamento hard (layout + pagina + funzione dati nello stesso render) la sessione è verificata e il profilo letto una volta; nelle navigazioni soft il layout è saltato dal server e resta la sola verifica della pagina.
- **Sicurezza invariata**: il controllo resta dentro la funzione dati e a ogni nuova richiesta si ripete. `getUser()` resta la fonte dell'identità; nelle Actions `cache` non ha effetto, quindi il comportamento è identico a oggi.
- **Alternativa A — passare il viewer come argomento a `getFeedPage`/`getCalendarMonthData`**: respinta perché le funzioni dati smetterebbero di verificare da sole il chiamante.
- **Alternativa B — `auth.getClaims()` al posto di `getUser()`**: evita una richiesta di rete solo con chiavi di firma asimmetriche e a istanza calda, e richiede di cambiare `ProfileResult.user` (usato come `authorization.user.id` in tutte le Actions e nei relativi test). Fuori perimetro.
- **Alternativa C — riusare nella pagina la verifica già fatta dal proxy** (header di richiesta): rimuoverebbe una richiesta per navigazione ma cambia un controllo di sicurezza e contrasta con la regola di progetto. Fuori perimetro, da decidere separatamente.

### 4. Avatar del visitatore in streaming
- **Scelta**: il layout attende solo l'identità. L'URL firmato dell'avatar arriva da un piccolo componente asincrono `ViewerAvatar` avvolto in `<Suspense>` con le iniziali come ripiego, passato a `SiteHeader` come slot `avatar: ReactNode` al posto della prop `avatarUrl`. La firma passa da `getViewerAvatarUrl()` (anch'essa `cache`-ata, con `createClient()` + `signAvatar()` interni) così una pagina che ne ha bisogno, come `/settings/profile`, la condivide.
- **Effetto**: la firma (una richiesta) procede in parallelo ai dati della pagina invece di stare prima o dopo di essi. L'unica differenza visiva è nei caricamenti hard: per un istante l'header mostra le iniziali al posto della foto, che comunque oggi appare solo dopo il download dell'immagine.
- **Alternativa — attendere la firma nel layout**: respinta perché aggiungerebbe una richiesta al cammino critico di ogni pagina.

### 5. Larghezza delle pagine che usavano `maxWidth="2xl"`
- **Scelta**: `AppShell` non ha più la prop `maxWidth` (il layout non conosce la pagina) e `<main>` è sempre `max-w-3xl`. `/settings/profile` e `/admin/users/[id]/edit` avvolgono il proprio contenuto in `<div className="mx-auto w-full max-w-[40rem] space-y-6">`: 42rem meno i 2×1rem di padding di `<main>`, cioè la stessa larghezza e la stessa spaziatura tra i blocchi di oggi.

### 6. Finalizzazione in parallelo alle letture indipendenti
- **`getFeedPage`** — la finalizzazione aggiorna solo `polls.resolution_status`, gli eventi del calendario e i pareggi; non crea né sposta elementi del feed:
  ```ts
  const authorization = await getCurrentProfile();     // già risolta dal layout nello stesso render
  if (!authorization.ok) return failureFromProfile(authorization);
  const client = await createClient();
  const finalization = needsFinalize
    ? finalizeDueEventPolls().catch(() => EMPTY_SUMMARY)
    : null;
  const pageRows = await loadFeedIds(client, ...);     // in parallelo alla finalizzazione
  if (!pageRows.ok) return pageRows;
  const postsPromise = loadPosts(client, postIds);     // indipendente dalla finalizzazione
  if (finalization) await finalization;                // prima dei dettagli dei sondaggi
  const pollsPromise = loadPolls(client, pollIds);
  // a seguire: loadPollDetails, firma degli URL e composizione, come oggi
  ```
- **`getCalendarMonthData`** — gli eventi e i pareggi nascono dalla finalizzazione, quindi si usa una lettura ottimistica:
  ```ts
  const finalization = finalizeDueEventPolls().catch(() => EMPTY_SUMMARY);
  const [loaded, summary] = await Promise.all([loadMonth(client, month, role), finalization]);
  if (!loaded.ok) return loaded;
  const data = summary.processed > 0 ? await loadMonth(client, month, role) : loaded;
  if (!data.ok) return data;
  ```
  `loadMonth` è la attuale sequenza eventi → idratazione → pareggi admin, estratta in una funzione. Il caso comune legge una volta; se la finalizzazione ha prodotto qualcosa, si rilegge e lo stato mostrato è comunque quello successivo. `summary.errors > 0` si comporta come oggi: l'errore è registrato e la pagina risponde con i dati correnti.
- **Perché no alternative**: limitare la finalizzazione a una volta ogni N secondi per istanza cambierebbe la semantica "lazy" documentata nel README (uno stato stantio fino a N secondi); eseguirla con `after()` mostrerebbe lo stato vecchio al primo caricamento dopo una scadenza, in contrasto con `group-polls`.
- `getAdminPolls`, `getFeedPoll` e le Actions non cambiano.

### 7. Come si verifica
- **Rendering** (`app/pages.test.ts`): import delle pagine da `./(app)/…`, un helper che compone `await AppLayout({ children: await Page(props) })` e un mock di `ViewerAvatar`; le asserzioni sulla shell passano dal singolo page alla composizione, quelle su guard/redirect/404 restano a livello di pagina.
- **Ordine delle letture** (`lib/feed/queries.test.ts`, `lib/calendar/queries.test.ts`): `finalizeDueEventPolls` mockata con una promise controllata; si verifica che le letture di `feed_items` e `posts` partano prima che la finalizzazione risolva, che la lettura di `polls` parta solo dopo, e che con `processed > 0` il calendario venga letto due volte e una sola volta altrimenti.
- **Navigazione reale** (`scripts/navigation-ui.mjs`, `npm run test:navigation-ui`, build di produzione locale come le altre suite UI): `page.route` ritarda le risposte RSC di navigazione verso `/polls` e `/calendar`; si controlla che subito dopo il clic l'URL sia cambiato, che `[data-skeleton]` sia visibile, che l'elemento `<header>` sia lo stesso nodo di prima del clic (`ElementHandle`), che poi arrivi il contenuto, il tutto a 320 e a 1280 CSS pixel senza overflow. Gli istanti "clic → scheletro" e "clic → contenuto" vengono stampati come misura, non asseriti.
- **Conteggio richieste**: prima e dopo il cambiamento, sul build di produzione locale, si contano le richieste a Supabase per navigazione per confermare la tabella del Context. Le richieste partono dal server e non compaiono nel pannello di rete del browser: si contano con un tracciamento temporaneo dei processi Node (canale `undici:request:create` e richieste HTTP in ingresso) e i valori vengono riportati in `measurements.md` del change.

## Risks / Trade-offs

- [Dati della shell non aggiornati finché non c'è un caricamento hard o un `router.refresh()`] → Il profilo si modifica solo da `/settings/profile`, che già chiama `router.refresh()` dopo il salvataggio e riceve così anche il layout; i cambi di ruolo sono admin e producono il loro effetto al primo accesso successivo; nessuna pagina o azione si fida della shell.
- [`router.refresh()` dopo una mutazione potrebbe mostrare lo scheletro] → `refresh` riusa la rotta corrente senza rimontare i segmenti, ma va confermato: i flussi con `router.refresh()` sono coperti da `test:polls-ui`, `test:calendar-ui`, `test:profile-ui` e `test:cleanup-ui`; se comparisse un lampeggio lo scheletro va limitato alle navigazioni.
- [Spostamento di nove pagine: import relativi e percorsi dei test] → `git mv`, poi `npm run typecheck`, `npm run build` (controllo dell'elenco rotte) e `npm run test:pages`; `proxy.ts`, il matcher e gli URL non toccati.
- [Script UI che asseriscono subito dopo `waitForURL`] → con lo scheletro la pagina reale arriva dopo: ogni asserzione immediata va preceduta dall'attesa di un elemento della pagina (per esempio `polls-ui.mjs` alla riga 94 controlla l'assenza di una card e passerebbe anche sullo scheletro).
- [Conteggi delle richieste stimati sul codice, non misurati] → la misura in Decisions 7 viene fatta prima dei cambiamenti e confrontata dopo; se la deduplicazione automatica riduce già il numero di partenza, il guadagno atteso è minore ma la direzione non cambia.
- [Il layout attende l'identità anche nei caricamenti hard] → nessun regresso rispetto a oggi (la pagina attendeva le stesse richieste); lo streaming della shell resta un miglioramento successivo possibile.
- [Avatar: iniziali per un istante nei caricamenti hard] → accettato; `Avatar` già rende le iniziali e la foto non era visibile prima del download.
- [Verifica doppia proxy + pagina resta] → è una scelta di sicurezza del progetto; il risparmio ulteriore (1–2 richieste per navigazione) richiede una decisione separata.
- [Status HTTP `200` in streaming quando `notFound()` viene chiamato sotto `app/(app)/`] → con `app/(app)/loading.tsx` e `<Suspense>` attorno a `ViewerAvatar`, Next.js avvia lo streaming con status `200` prima che `/u/[username]` o `/admin/users/[id]/edit` invochino `notFound()`, rendendo la pagina 404 con `<meta name="robots" content="noindex">`; accettato perché queste rotte richiedono autenticazione e `proxy.ts` reindirizza già gli anonimi a `/login`.

## Migration Plan

1. Misurare la baseline su build di produzione locale (richieste a Supabase per navigazione e tempi clic → contenuto).
2. Applicare in un unico commit, nell'ordine: route group e spostamenti con il layout, scheletri, `React.cache`, avatar in streaming, parallelizzazione della finalizzazione, test, README.
3. Verificare con `npm run typecheck`, `npm run build`, `npm run test:pages`, `npm run test:feed`, `npm run test:calendar`, `npm run test:polls`, `npm run test:actions`, `npm run test:profile`, `npm run test:proxy`, poi sul server locale di produzione le suite UI esistenti e la nuova `npm run test:navigation-ui`.
4. Nessuna migration, variabile d'ambiente o modifica a `proxy.ts`/Service Worker: il deploy su Vercel è un rilascio ordinario da verificare in anteprima. Il rollback è il revert del commit; non esiste stato persistente da migrare.
