# Design

## Context

L'applicazione **SdC Tessera** (Next.js 16 App Router, React 19, Tailwind CSS v4, Supabase + Web Push) dispone già delle basi implementate nella precedente fase `ui-visual-overhaul`:
- `app/page.tsx` carica `getFeedPage(undefined, { filter })` e renderizza `FeedList` con `ComposerTabs` (che tiene montati `PostComposer` e `PollComposer` con uno switch duale) e `FeedFilterBar` (`Tutti / Post / Sondaggi`).
- `PostComposer` (`app/components/post-composer.tsx`) e la modifica inline in `PostCard` (`app/components/post-card.tsx`) espongono un campo `<input type="url">` separato per il link; lato server, `app/actions/posts.ts` chiama `fetchOpenGraph` (`lib/opengraph.ts`, marcato `import "server-only"`) al salvataggio per popolare `posts.link_title`, `posts.link_description` e `posts.link_image_url`.
- `SiteHeader` (`app/components/site-header.tsx`) mostra su desktop (`md+`) il link `Feed`, un menu `Admin` separato a sinistra, il `ThemeToggle` compatto con etichetta testuale, il link separato `Impostazioni profilo`, il chip avatar+nome verso `/u/[username]` e il pulsante `LogoutButton` isolato.
- `app/layout.tsx` applica già prima del primo paint uno script sincrono anti-FOUC (`THEME_INIT_SCRIPT`) che imposta la classe `.dark` su `<html>` leggendo `localStorage["sdc:theme"]` (default `"system"`) e `prefers-color-scheme`, mentre `app/settings/profile/page.tsx` espone una card `"Aspetto dell'app"` con `<ThemeToggle variant="segmented" />`.

Vedere `proposal.md` per le motivazioni del cambio e `specs/*/spec.md` per i requisiti osservabili. Questo change si basa direttamente sullo stato corrente introdotto da `ui-visual-overhaul` (completato ma non ancora archiviato) e ne aggiorna navigazione, composizione dei post e controllo del tema.

## Goals / Non-Goals

**Goals:**
- Separare nettamente i flussi **Post** (`/`) e **Sondaggi** (`/polls`) mantenendo paginazione stabile, reindirizzamento retrocompatibile dagli URL legacy (`/?filter=poll`, `/?compose=poll`) e coerente destinazione delle notifiche push.
- Rendere fluida la pubblicazione dei post eliminando il campo URL manuale e riconoscendo automaticamente i link dal testo, mostrando in tempo reale l'anteprima OpenGraph in modo sicuro (SSRF-safe lato server) e gestendo risposte fuori ordine o rimozione volontaria.
- Consolidare la barra superiore desktop (`md+`) trasformando il box avatar + nome utente in un unico menu a discesa accessibile con profilo, impostazioni, funzioni admin condizionali ed uscita.
- Semplificare la gestione del tema affidandosi al sistema di default e offrendo in alto a destra un piccolo pulsante icon-only Sole/Luna privo di flash e con simbolo sempre coerente con la modalità verso cui si commuta.

**Non-Goals:**
- Nessuna modifica allo schema PostgreSQL, nessuna migration SQL, nessuna alterazione a RLS o Storage.
- Nessuna modifica alle funzioni backend dei sondaggi (voto, chiusura, modifica) né alla logica di upload/compressione immagini dei post.
- Nessuna introduzione di nuove dipendenze npm.

## Decisions

### 1. Due schede dedicate: `/` (Post) e `/polls` (Sondaggi)
- **Scelta**:
  - `app/page.tsx`: carica `getFeedPage(undefined, { filter: "post" })`. Se `searchParams.filter === "poll"` oppure `searchParams.compose === "poll"`, esegue `redirect("/polls")` (o `redirect("/polls?compose=poll")` se `compose === "poll"`). Mostra il titolo `"Post"` e `FeedList` configurato in modalità `"post"` senza `FeedFilterBar`.
  - Nuovo `app/polls/page.tsx`: replica la guardia sessione/profilo di `app/page.tsx`, carica `getFeedPage(undefined, { filter: "poll" })`, legge `searchParams.compose === "poll"`, mostra il titolo `"Sondaggi"` e `FeedList` configurato in modalità `"poll"` senza `FeedFilterBar`.
  - `app/components/feed-list.tsx` e `app/components/composer-tabs.tsx`: sostituire lo switch duale con un pannello composer singolo guidato dalla modalità della scheda (`"post"` renderizza il solo trigger `"Nuovo post"` + `PostComposer`; `"poll"` renderizza il solo trigger `"Nuovo sondaggio"` + `PollComposer`). Il componente `FeedFilterBar` non viene più mostrato nelle pagine principali (`showFilters` omesso), mentre `lib/feed/types.ts` e `lib/feed/queries.ts` mantengono il supporto al parametro `filter` per compatibilità delle query e dei test unitari.
  - `app/actions/polls.ts`: aggiungere `revalidatePath("/polls")` accanto a `revalidatePath("/")` in `createPoll`, `votePoll`, `updatePoll`, `togglePollClosed` e `deletePoll`.
  - `lib/push/send-notifications.ts`: aggiornare `url` in `notifyGroupOfNewPoll` da `"/"` a `"/polls"` (e aggiornare `lib/push/send-notifications.test.ts`).
  - `app/components/mobile-bottom-nav.tsx`: sostituire i tasti `Feed` e `Crea` con due voci dirette `Post` (`/`) e `Sondaggi` (`/polls`), mantenendo `Profilo` (`/u/${profile.username}`), `Impostazioni` (`/settings/profile`) e `Admin` condizionale (`4` voci per `user`, `5` voci per `admin`), preservando i target ≥ 44×44px a 320px di larghezza.
- **Alternative considerate**: mantenere un'unica rotta `/` cambiando tab client-side tramite query string `?filter=poll`. Scartata perché mantiene l'ambiguità di un feed unico, complica i titoli pagina e non rispecchia la richiesta di due schede nettamente distinte in navigazione.

### 2. Rilevamento automatico dei link e anteprima OpenGraph nei post
- **Scelta**:
  - Creare il modulo puro client-safe `lib/feed/link-detection.ts` con `extractFirstHttpUrl(text: string): string | null`: individua il primo candidato `https?://[^\s<>()]+`, rimuove eventuale punteggiatura finale estranea (`.`, `,`, `;`, `!`, `?`, `:`, `)`, `]`, `"`, `'`) mantenendo parentesi bilanciate quando significative, e valida l'URL con la stessa logica di `parseHttpUrl` (protocollo `http:`/`https:`, hostname presente, assenza di credenziali userinfo e lunghezza ≤ 2048). **Vincolo tecnico importante**: `lib/opengraph.ts` importa `"server-only"`, quindi `lib/feed/link-detection.ts` NON deve importare `lib/opengraph.ts` per poter girare nei Client Component e nei test client.
  - Aggiungere la Server Action autenticata `previewPostLink(url: unknown)` in `app/actions/posts.ts`: verifica `getCurrentProfile()`, valida `url` con `parseHttpUrl`, invoca `fetchOpenGraph(url)` (riutilizzando protezione SSRF, DNS pinning, timeout 4s e limite 512KB già esistenti) e restituisce `{ ok: true, url, title, description, imageUrl, metadataAvailable }` oppure `{ ok: false, code, message }`. Se `fetchOpenGraph` fallisce su un URL comunque sintatticamente valido, l'azione può comunque restituire successo con `metadataAvailable: false` (oppure il client mostra la card di fallback con dominio e URL cliccabile), così il post non viene bloccato da siti che bloccano lo scraping.
  - Aggiornare `app/components/post-composer.tsx` e la modalità modifica di `app/components/post-card.tsx`: rimuovere l'input `#post-link` / `#edit-link-*`; eseguire l'estrazione immediata su `onPaste` (leggendo il testo risultante) e con debounce di ~400ms su `onChange`; proteggere le chiamate asincrone a `previewPostLink` con un contatore di sequenza (`requestIdRef`) per scartare risposte arrivate fuori ordine; mostrare sotto la textarea la card anteprima (stato caricamento, immagine/titolo/descrizione OpenGraph o fallback dominio + URL) con pulsante `"Rimuovi anteprima"` che imposta `dismissedUrl = detectedUrl` finché l'URL estratto non cambia; inviare a `createPost`/`updatePost` `{ content, linkUrl: dismissedUrl === detectedUrl ? null : detectedUrl, ... }`.
  - Aggiornare `app/components/post-card.tsx`: quando `post.content` coincide esattamente con `link` (`post.content.trim() === link`), evitare la duplicazione visiva del testo grezzo mostrando direttamente la card anteprima cliccabile; all'apertura di `Modifica`, inizializzare la textarea con `post.content ?? post.link_url ?? ""` così anche i post legacy creati con solo `link_url` restano modificabili senza perdere il link.
- **Alternative considerate**: delegare il fetch OpenGraph a un Route Handler `GET /api/link-preview` o fare fetch lato client. Il fetch lato client è impossibile per CORS e rischi SSRF; una Server Action in `app/actions/posts.ts` riusa direttamente `getCurrentProfile()` e `fetchOpenGraph` senza esporre nuovi endpoint pubblici.

### 3. Menu a discesa utente nella versione web desktop (`SiteHeader`)
- **Scelta**:
  - In `app/components/site-header.tsx`:
    - Navigazione sinistra (`md+`): brand `SdC Tessera` verso `/` + link `Post` (`/`) + link `Sondaggi` (`/polls`). Rimosso il menu `Admin` separato.
    - Area destra:
      - Su mobile (`< md`): `<div className="md:hidden"><LogoutButton compact /></div>` prima del `ThemeToggle`, così l'uscita rimane accessibile da smartphone anche senza menu utente desktop.
      - Su desktop (`md+`): il box con `Avatar`, `display_name` (e badge ruolo) diventa un `<button type="button" aria-haspopup="menu" aria-expanded={userMenuOpen}>` con icona `ChevronDown`. Il pannello menu (`role="menu"`, `hidden={!userMenuOpen}`) si chiude su clic esterno, su `Escape` (riportando il focus sul trigger) e al cambio di `pathname`, e contiene:
        1. `"Il mio profilo"` (`/u/${profile.username}`)
        2. `"Impostazioni profilo"` (`/settings/profile`)
        3. Sezione `"Amministrazione"` visibile solo se `profile.role === "admin"`, con `"Gestione utenti"` (`/admin/users`), `"Gestione sondaggi"` (`/admin/polls`) e `"Pulizia post"` (`/admin/cleanup`)
        4. Separatore e `"Esci"` (tramite `LogoutButton` adattato con variante `"menuitem"` per mantenere la stessa `<form action={submitSignOut}>` e stato pending).
      - Estrema destra (ultimo figlio del container flex, visibile su mobile e desktop): `<ThemeToggle />`.
- **Alternative considerate**: aprire il menu anche su mobile cliccando un trigger in header. Scartata perché su mobile `< md` la bottom navigation bar espone già `Profilo`, `Impostazioni` e `Admin`, evitando sovrapposizioni tra dropdown superiore e drawer inferiore a 320px.

### 4. Tema di sistema predefinito e pulsante icon-only Sole/Luna in alto a destra
- **Scelta**:
  - `lib/theme/client.ts`: mantenere il supporto a `"system" | "light" | "dark"` con default `"system"` in assenza di scelta salvata e ascolto live di `matchMedia("(prefers-color-scheme: dark)")` finché la preferenza è `"system"`. Aggiungere l'helper puro `getNextToggledTheme(preference: AppThemePreference, systemPrefersDark: boolean): "light" | "dark"` (e `toggleAppTheme()`) che calcola il tema effettivo corrente tramite `resolveEffectiveTheme` e commuta esattamente all'opposto (`"dark"` → `"light"`, `"light"` → `"dark"`).
  - `app/components/theme-toggle.tsx`: rimuovere `variant="segmented"`, l'icona `Monitor` e qualsiasi testo visibile (`<span>` etichette). Renderizzare un piccolo pulsante quadrato compatto (`min-h-10 min-w-10` / `h-10 w-10`, icon-only) posizionato all'estrema destra di `SiteHeader` e nell'angolo in alto a destra di `LoginPage`. Per garantire zero flash e icona corretta già dal primo paint (quando `THEME_INIT_SCRIPT` in `app/layout.tsx` ha già applicato o rimosso `.dark` su `<html>`), renderizzare entrambe le icone con visibilità CSS pura:
    - `<Sun className="hidden h-4 w-4 dark:block" aria-hidden="true" />` (visibile solo quando il tema attivo è scuro, per passare a chiaro)
    - `<Moon className="block h-4 w-4 dark:hidden" aria-hidden="true" />` (visibile solo quando il tema attivo è chiaro, per passare a scuro)
    - `aria-label` e `title` dinamici lato client dopo il mount (con fallback accessibile neutro pre-mount o sincronizzato via `effectiveTheme`), oltre al listener `change` su `prefers-color-scheme` e agli eventi `THEME_CHANGE_EVENT` / `storage`.
  - `app/settings/profile/page.tsx`: rimuovere l'import di `ThemeToggle` e l'intera `<section aria-labelledby="app-appearance-heading">` ("Aspetto dell'app"), aggiornando il sottotitolo della pagina.
  - `app/login/page.tsx`: usare `<ThemeToggle />` nel contenitore `absolute right-4 top-[max(1rem,env(safe-area-inset-top))]`.
- **Alternative considerate**: decidere l'icona solo in JavaScript dopo `useEffect` (`mounted`). Scartata perché durante l'idratazione iniziale mostrerebbe brevemente l'icona sbagliata su sistemi scuri; la doppia icona controllata dalle classi `dark:block` / `dark:hidden` sfrutta direttamente la classe `.dark` impostata prima del paint da `THEME_INIT_SCRIPT`.

## Risks / Trade-offs

- **[Rottura di selettori nei test Playwright esistenti e in `app/pages.test.ts`]** → Mitigation: aggiornare sistematicamente `app/pages.test.ts` e tutti gli script `scripts/*-ui.mjs` in base ai nuovi testi e percorsi:
  - In `app/pages.test.ts`: rimuovere le asserzioni su `FeedFilterBar` in `/` e `Aspetto dell'app` in `/settings/profile`, aggiungere test per `/polls`, verificare la presenza delle voci nel menu a discesa utente desktop per `admin` vs `user` e il redirect da `/?filter=poll`.
  - In `scripts/auth-ui.mjs`, `scripts/polls-ui.mjs`, `scripts/cleanup-ui.mjs`: su desktop aprire il menu a discesa dell'utente prima di cliccare `"Gestione utenti"`, `"Gestione sondaggi"` o `"Pulizia post"` (e per uscire), e navigare i sondaggi su `/polls`.
  - In `scripts/feed-ui.mjs`: rimuovere l'interazione con `#post-link` e testare l'incolla/digitazione di un URL nella textarea verificando la comparsa e l'eventuale rimozione dell'anteprima dinamica.
  - In `scripts/profile-ui.mjs`: rimuovere la verifica della sezione `Aspetto dell'app` su `/settings/profile` e verificare il toggle icon-only Sole/Luna in alto a destra (inclusa l'inversione dell'icona in base al `colorScheme` emulato di sistema).
- **[Import accidentale di `server-only` dal client nella link detection]** → Mitigation: isolare `extractFirstHttpUrl` e `parseHttpUrl` client-safe in `lib/feed/link-detection.ts` senza importare `lib/opengraph.ts`; opzionalmente far riusare o mantenere allineate le regole di validazione URL tra client e server.
- **[Siti esterni lenti o che bloccano i bot OpenGraph]** → Mitigation: `fetchOpenGraph` applica già un timeout rigoroso di 4 secondi; se i metadati non arrivano, il composer mostra una card fallback pulita con il dominio e l'URL cliccabile invece di fallire o bloccare l'invio del post.
- **[Sovrapposizione con `ui-visual-overhaul` non archiviato]** → Mitigation: applicare questo change dopo `ui-visual-overhaul` (già implementato al 100%) e archiviare entrambi in sequenza quando il codice sarà completato e verificato.

## Migration Plan

1. Implementazione esclusivamente applicativa (nessuna migration DB o variabile d'ambiente nuova).
2. I link salvati nei bookmark o nelle notifiche precedenti verso `/?filter=poll` e `/?compose=poll` vengono reindirizzati automaticamente lato server verso `/polls` / `/polls?compose=poll`.
3. Eventuale preferenza `"system"` già presente in `localStorage["sdc:theme"]` resta compatibile senza richiedere pulizia lato client.
