# Design

## Context

Vedere [proposal.md](./proposal.md) per motivazione, perimetro e ipotesi da confermare, e [specs/](specs/) per i contratti osservabili.

Fatti rilevanti, verificati nel codice:

- Le migration in `supabase/migrations/` sono una transazione unica (`BEGIN`/`COMMIT`), abilitano la RLS esplicitamente, usano `REVOKE ALL ... FROM PUBLIC, anon, authenticated` seguito da `GRANT` mirati e scrivono le policy con `(SELECT auth.uid())`. I trigger di protezione sono `SECURITY INVOKER` con `SET search_path = public`, alzano `42501` e hanno `REVOKE`/`GRANT EXECUTE` espliciti ([user_profiles](../../../supabase/migrations/20261205174500_user_profiles.sql), [polls_and_voting](../../../supabase/migrations/20261206120000_polls_and_voting.sql)). L'ultima migration è `20261206120000_polls_and_voting.sql`, che chiude con `NOTIFY pgrst, 'reload schema'`.
- [scripts/supabase-db.mjs](../../../scripts/supabase-db.mjs): `npm run db:migrate` applica solo la migration auth iniziale, le successive si applicano una volta dal SQL Editor; `npm run db:types` riscrive `lib/supabase/database.types.ts`. `Profile` in [lib/auth/session.ts](../../../lib/auth/session.ts) è `Omit<Tables<"profiles">, "role"> & { role: Role }`: ogni colonna aggiunta a `profiles` fa fallire il typecheck di tutte le fixture tipizzate dei test.
- I test SQL in `supabase/tests/*.sql` girano in `BEGIN`/`ROLLBACK` con fixture in tabelle temporanee, `pg_temp.assert_true`, `pg_temp.expect_error(statement, sqlstate)` e `set_identity` più `SET LOCAL ROLE` per simulare il JWT. I test REST in `scripts/supabase-*-rls.mjs` usano [scripts/supabase-test-helpers.mjs](../../../scripts/supabase-test-helpers.mjs) (`createTestUser`, `signIn`, `request`, `cleanupTestUsers`).
- [lib/supabase/admin.ts](../../../lib/supabase/admin.ts) espone `createAdminClient()`: è il client `service_role` del progetto (`import "server-only"`, richiede una chiave `sb_secret_`). La richiesta parla di `supabaseAdmin`: nel codice corrisponde a questo client.
- [app/actions/posts.ts](../../../app/actions/posts.ts) e [app/actions/polls.ts](../../../app/actions/polls.ts) leggono l'identità con `getCurrentProfile()`, usano il client cookie `read-write`, chiamano `revalidatePath("/")` e restituiscono `{ ok: true, postId }` e `{ ok: true, pollId }`. I loro test ([posts.test.ts](../../../app/actions/posts.test.ts), [polls.test.ts](../../../app/actions/polls.test.ts)) usano `mock.module` del test runner Node e già sostituiscono `next/cache.js`.
- `after` è esportato da `next/server` nella versione installata (Next.js 16.4.6, [node_modules/next/server.d.ts](../../../node_modules/next/server.d.ts) riga 21) ed è utilizzabile nelle Server Functions. Fuori da un ambito di richiesta lancia `` `after` was called outside a request scope ``: nei test Node delle Actions il modulo delle notifiche va sostituito con un mock, come già `revalidatePath`.
- Il middleware del progetto è [proxy.ts](../../../proxy.ts) (in Next.js 16 `middleware` è rinominato `proxy`), con matcher `"/((?!_next/|favicon\\.ico$).*)"`: oggi intercetta anche `/sw.js`, `/manifest.webmanifest`, `/icons/*` e `/apple-touch-icon.png`, perché le rotte con un punto non sono escluse. `app/manifest.ts` genera soltanto `/manifest.webmanifest` (nessun `/manifest.json`).
- [next.config.ts](../../../next.config.ts) è vuoto; la cartella `public/` non esiste; [app/layout.tsx](../../../app/layout.tsx) ha solo `title` e `description`. Nessuna icona applicativa è presente.
- `package.json` è `"type": "module"` con dipendenze fissate; i test Node girano con `node --conditions=react-server --experimental-test-module-mocks --test ...`, condizione in cui `server-only` si risolve in un modulo vuoto.
- `web-push@4.0.0` (ultima versione su npm) è ESM e senza tipi: esporta soltanto nomi (`sendNotification`, `setVapidDetails`, `generateVAPIDKeys`, `WebPushError`, ...), nessun export di default. `@types/web-push@3.6.4` dichiara gli stessi nomi e `RequestOptions` con `timeout`, `TTL`, `urgency` e `topic`. Il binomio `web-push generate-vapid-keys` è fornito dal pacchetto.
- UI: le classi `field`, `button` e `link` in [app/globals.css](../../../app/globals.css) hanno `min-h-11`; i form usano `useRef` come blocco del doppio invio, `role="alert"`/`role="status"` con `aria-live` e `router.refresh()` dopo un'azione riuscita ([profile-settings-form.tsx](../../../app/components/profile-settings-form.tsx)). La validazione accetta `unknown`, conta i caratteri con `Array.from(value).length` e restituisce `fieldErrors`; i tipi di esito stanno in `lib/*/action-types.ts`.
- Inventario OpenSpec: `admin-poll-management`, `admin-profile-editing`, `group-polls`, `mixed-feed`, `profile-avatars`, `user-profiles`.

## Goals / Non-Goals

**Goals:**

- Il database resta l'arbitro finale: vincoli, trigger e RLS valgono anche con chiamate REST dirette, mentre le Actions aggiungono messaggi leggibili e autorizzazioni esplicite.
- Un errore nell'invio delle notifiche non altera mai l'esito della creazione di post e sondaggi, né la latenza percepita.
- Degrado senza chiavi VAPID: build, test, pubblicazione di post e sondaggi funzionano anche in un ambiente locale non configurato.
- Service Worker minimo e senza `fetch` handler, così nessuna risposta autenticata o di API transita dalla cache del browser.
- Restare nei pattern esistenti: esiti discriminati, validazione su `unknown`, log senza segreti, UI utilizzabile a 320 CSS pixel e con la tastiera.

**Non-Goals:**

- Offline completo, coda di sincronizzazione, notifiche via email o Telegram, badge numerico, gestione dei singoli dispositivi remoti.
- Rinnovo automatico della subscription su `pushsubscriptionchange` e pulizia programmata degli endpoint inattivi.
- Rate limiting dell'invio, metriche di consegna, pagina `/settings/notifications` separata.
- Modifiche alla configurazione Auth, ai bucket Storage e allo schema di post, sondaggi, opzioni e voti.

## Decisions

### 1. Schema, trigger e RLS di `push_subscriptions`

Nuovo file `supabase/migrations/20261207120000_push_notifications.sql`, successivo a `20261206120000_polls_and_voting.sql` e in un'unica transazione:

- `public.push_subscriptions`: `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, `user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE`, `endpoint text NOT NULL UNIQUE`, `p256dh text NOT NULL`, `auth text NOT NULL`, `user_agent text` con `CHECK (user_agent IS NULL OR char_length(user_agent) <= 300)`, `created_at` e `updated_at` `timestamptz NOT NULL DEFAULT now()`; indice `push_subscriptions_user_id_idx` su `(user_id)`. L'indice serve sia alle letture per utente sia alla cascata alla cancellazione del profilo, come `poll_votes_user_id_idx`.
- Privilegi: `REVOKE ALL ... FROM PUBLIC, anon, authenticated`, quindi `GRANT SELECT, INSERT, UPDATE, DELETE` a `authenticated` e `ALL` a `service_role`. Quattro policy owner-only (`push_subscriptions_select_owner`, `..._insert_owner`, `..._update_owner`, `..._delete_owner`), tutte con `user_id = (SELECT auth.uid())` in `USING` e, per `INSERT` e `UPDATE`, anche in `WITH CHECK`.
- `public.protect_push_subscription_fields()`, `SECURITY INVOKER` con `search_path`, e trigger `push_subscriptions_protect_fields BEFORE UPDATE`: alza `42501` se cambiano `id`, `created_at` o `user_id`, per tutti i chiamanti compresi SQL Editor e `service_role`, poi imposta `updated_at` a `clock_timestamp()`. Si usa `clock_timestamp()` e non `now()` perché due aggiornamenti nella stessa transazione (come nel test SQL) devono avanzare.
- `ALTER TABLE public.profiles ADD COLUMN notify_new_posts boolean NOT NULL DEFAULT true, ADD COLUMN notify_new_polls boolean NOT NULL DEFAULT true`. Il default rende l'operazione istantanea sui profili esistenti.
- `NOTIFY pgrst, 'reload schema';` di chiusura.

L'immutabilità di `user_id` è il motivo per cui la riassegnazione di un endpoint (decisione 6) avviene come eliminazione e reinserimento, mai come aggiornamento.

Alternativa scartata: consentire a `service_role` di cambiare `user_id`. Aprirebbe un percorso di aggiornamento che il test SQL non potrebbe distinguere da un errore applicativo, senza alcun beneficio: la riassegnazione è un caso raro e la delete+insert è già atomica rispetto alla policy owner-only.

### 2. Configurazione VAPID e inizializzazione lazy

Tre variabili: `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (chiave pubblica, URL-safe Base64 di 65 byte, 87 caratteri), `VAPID_PRIVATE_KEY` (32 byte, 43 caratteri) e `VAPID_SUBJECT` (`mailto:` oppure `https:`). Solo la prima arriva al browser, inlined alla build: deve essere definita in Vercel prima del build.

In `lib/push/send-notifications.ts` una funzione `readVapidConfig()` restituisce la terna oppure `null` se manca o è malformata una sola voce. La configurazione di `web-push` (`setVapidDetails`) avviene una sola volta per processo, alla prima chiamata di invio; se la terna manca, un avviso viene loggato una sola volta (`console.warn`) e ogni funzione restituisce `{ configured: false, sent: 0, failed: 0, removed: 0 }` senza lanciare.

Sul client, `getPublicVapidKey()` in `lib/push/client.ts` legge `process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY` e restituisce `null` se assente: lo stato del dispositivo diventa "Notifiche non configurate" e l'attivazione è disabilitata.

Alternativa scartata: fallire subito all'import se le variabili mancano. Renderebbe `npm run build` e lo sviluppo locale dipendenti dalle chiavi, contro il requisito del progetto che ogni ambiente funzioni anche senza.

### 3. Invio: `sendPushToGroup` e `sendPushToUser`

Entrambe in `lib/push/send-notifications.ts`, protetto da `import "server-only"`, e non lanciano mai.

`sendPushToGroup({ excludeUserId, eventType, title, body, url, tag })`:

1. Configura VAPID (decisione 2); senza terna esce subito.
2. Con `createAdminClient()` legge gli `id` dei profili con la preferenza dell'evento attiva (`notify_new_posts` per `post`, `notify_new_polls` per `poll`) diversi da `excludeUserId`. Se l'elenco è vuoto termina senza invii.
3. Legge `endpoint, p256dh, auth` delle subscription di quegli utenti con `.in("user_id", ids)`.
4. Invia in parallelo con `Promise.allSettled` e opzioni `{ TTL: 43200, urgency: "normal", timeout: 10_000, topic: tag }`: TTL 12 ore, dieci secondi di timeout per endpoint, `topic` chiede al servizio push di accorpare i messaggi non consegnati dello stesso tipo.
5. Raccoglie gli endpoint il cui errore ha `statusCode` `404` o `410` e li elimina in un unico `DELETE ... WHERE endpoint IN (...)` con il client admin.
6. Restituisce `{ configured: true, sent, failed, removed }`. Gli errori sono loggati con codice di stato e conteggi, mai con endpoint, `p256dh`, `auth` o chiavi private.

Due letture invece di un'incorporazione `profiles!inner(...)`: la seconda query resta banale da simulare nei test con mock e non dipende dal nome della relazione verso `profiles`. Con una community chiusa il numero di id resta piccolo; se superasse le dimensioni utili per `IN (...)`, la lettura si farebbe a blocchi.

`sendPushToUser(userId, payload)` condivide lo stesso invio e la stessa pulizia, ma legge soltanto le subscription dell'utente indicato, sempre con il client admin: è raggiungibile solo dopo che l'azione ha verificato l'identità e l'id è derivato dal server. La lettura delle subscription altrui e la pulizia degli endpoint scaduti restano le uniche operazioni fuori dalla portata del client cookie, come richiesto dalla richiesta e dalla spec `push-notifications`.

### 4. Aggancio con `after()` e contenuto delle notifiche

`send-notifications.ts` espone due funzioni dedicate ai flussi esistenti, così `createPost` e `createPoll` non importano `next/server` e i loro test possono sostituire un solo modulo:

- `notifyGroupOfNewPost({ excludeUserId, authorName, content, hasImage, hasLink })`: titolo "`<Nome>` ha pubblicato un nuovo post", corpo con l'anteprima del testo compattato (spazi bianchi ridotti a uno spazio) e troncato a 100 code point più "…", altrimenti "Ha condiviso una foto.", "Ha condiviso un articolo." o "Ha condiviso una foto e un articolo."; `url: "/"`, `tag: "new-post"`, `eventType: "post"`.
- `notifyGroupOfNewPoll({ excludeUserId, authorName, question })`: titolo "Nuovo sondaggio da `<Nome>`", corpo con la domanda troncata a 100 code point più "…", `url: "/"`, `tag: "new-poll"`, `eventType: "poll"`.

Entrambe chiamano `after(async () => { try { await sendPushToGroup(...) } catch { console.error } })`. Vengono invocate in [app/actions/posts.ts](../../../app/actions/posts.ts) e [app/actions/polls.ts](../../../app/actions/polls.ts) subito dopo `revalidatePath("/")`, sul ramo di successo, con `excludeUserId = authorization.user.id` e `authorName = authorization.profile.display_name`. Il payload JSON inviato è `{ title, body, url, tag }`.

`after()` invece di `await` con `try/catch`: su Vercel Serverless l'invio completa dopo la risposta senza allungare la pubblicazione di N dispositivi moltiplicati per il timeout; il `try/catch` resta comunque dentro il callback. Un errore dell'aggancio non può raggiungere l'esito della creazione perché il callback è isolato.

Il `tag` fa sì che due notifiche consecutive dello stesso tipo si sostituiscano nel centro notifiche: per un feed di gruppo è preferibile a una pila di avvisi.

### 5. Tipi condivisi, tipi di esito e validazione

- `lib/push/types.ts`, senza `server-only`: `PushEventType`, `PushPayload`, `PushSendResult`, `DevicePushStatus` e l'etichetta associata a ogni stato. Client e server lo importano.
- `lib/push/action-types.ts`: `PushField = "endpoint" | "p256dh" | "auth" | "userAgent" | "notifyNewPosts" | "notifyNewPolls"`, `PushActionFailure` con i codici `validation`, `unauthenticated`, `profile_missing`, `auth`, `database`, `not_configured`, e i tipi di esito delle quattro Actions.
- `lib/push/validation.ts`, sul modello di `lib/profile/validation.ts`:

| Campo | Regola |
| --- | --- |
| `endpoint` | stringa, trim, URL valido con protocollo `https:`, al massimo 2048 caratteri |
| `p256dh` | stringa Base64 URL-safe (`[A-Za-z0-9_-]`), 1-255 caratteri |
| `auth` | stringa Base64 URL-safe, 1-64 caratteri |
| `userAgent` | assente o non stringa diventa `null`; altrimenti trim e troncamento a 300 code point |
| `notifyNewPosts`, `notifyNewPolls` | booleani obbligatori in `updateNotificationPreferences` |

Il troncamento dell'user agent, invece del rifiuto, evita che un browser con una stringa molto lunga impedisca l'attivazione.

### 6. Server Actions in `app/actions/push.ts`

Tutte iniziano con `getCurrentProfile()` e usano il client cookie `read-write`, tranne dove indicato.

- **`savePushSubscription(input)`**: validazione, poi due passaggi. Primo: con `createAdminClient()` elimina le righe con lo stesso `endpoint` e un `user_id` diverso dal chiamante (riassegnazione di un browser condiviso). Secondo: con il client cookie `upsert({ user_id, endpoint, p256dh, auth, user_agent }, { onConflict: "endpoint" })`, che inserisce il record nuovo o aggiorna le chiavi del proprio. L'ordine è deterministico e non dipende dalla mappatura degli errori di un upsert che incontra una riga non visibile per RLS.
- **`removePushSubscription(endpoint)`**: validazione dell'endpoint, poi `DELETE` con il client cookie condizionato su `endpoint` e `user_id`. L'endpoint di un altro utente non è visibile: zero righe eliminate, nessuna informazione rivelata.
- **`updateNotificationPreferences(input)`**: validazione dei due booleani, `UPDATE` del proprio profilo con `select("notify_new_posts, notify_new_polls")`, `revalidatePath("/settings/profile")`, restituisce i valori salvati. Il trigger `profiles_protect_fields` e la policy owner-or-admin restano l'ultima barriera.
- **`sendTestPushNotification()`**: dopo l'autorizzazione chiama `sendPushToUser(userId, payload di prova)` con `tag: "test-push"`; se `configured` è falso restituisce `{ ok: false, code: "not_configured" }` con messaggio "Notifiche non configurate su questo ambiente.", altrimenti `{ ok: true, sent, failed }`.

Una sola azione per dispositivo e una per le preferenze, senza azioni di lettura: il conteggio dei dispositivi arriva dalla pagina (decisione 9) e lo stato del dispositivo dal browser.

### 7. Helper client `lib/push/client.ts`

Modulo browser senza `server-only`, importato solo da componenti client:

- Rilevamento: supporto (`"serviceWorker" in navigator`, `"PushManager" in window`, `"Notification" in window`), iOS (user agent iPhone/iPad oppure `MacIntel` con touch point) e modalità autonoma (`display-mode: standalone` oppure `navigator.standalone`).
- `urlBase64ToUint8Array` per la chiave pubblica e `getPublicVapidKey`.
- `registerServiceWorker()`: `navigator.serviceWorker.register("/sw.js", { scope: "/" })` e attesa di `ready`.
- `getDevicePushState()`: risolve lo stato nell'ordine `unsupported` → `ios_needs_install` → `denied` → `unconfigured` → `active` (esiste una subscription) → `inactive`. L'ordine conta: su iOS non installato il permesso è sempre negato, quindi lo stato iOS va valutato prima di quello del permesso.
- `enableNotifications()`: registra il Service Worker se serve, chiede il permesso con `Notification.requestPermission()`, sottoscrive con `userVisibleOnly: true` e `applicationServerKey`, restituisce `{ endpoint, p256dh, auth }` oppure un esito con il motivo. Non chiama la Server Action: lo fa il componente, così il modulo resta testabile senza Actions.
- `disableNotifications()`: legge la subscription corrente, la annulla con `unsubscribe()` e restituisce l'endpoint da passare all'azione di rimozione.

La registrazione del Service Worker avviene solo dentro `enableNotifications()`, mai al caricamento della pagina: chi non attiva le notifiche non ha un Service Worker attivo, e `getDevicePushState()` usa `getRegistration()` senza effetti collaterali.

### 8. Manifest, icone e metadati Apple

- `app/manifest.ts` con `MetadataRoute.Manifest`: `id: "/"`, `name: "SdC Tessera"`, `short_name: "SdC Tessera"`, `description`, `start_url: "/"`, `scope: "/"`, `display: "standalone"`, `orientation: "portrait"`, `background_color: "#f8fafc"` (slate-50, come `body`), `theme_color: "#0f172a"` (slate-900, come `.button`) e tre icone: `/icons/icon-192.png` (`192x192`, `any`), `/icons/icon-512.png` (`512x512`, `any`) e `/icons/icon-maskable-512.png` (`512x512`, `maskable`).
- `scripts/generate-pwa-icons.mjs`: script senza dipendenze che disegna un monogramma minimalista (quadrato arrotondato slate-900 con una "T" bianca composta da rettangoli) in un buffer RGBA e codifica il PNG con `zlib.deflateSync` e CRC-32 dei soli moduli Node. La variante `maskable` ha sfondo a tutto campo e monogramma dentro la zona sicura centrale (60% del lato). Scrive `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` e `public/apple-touch-icon.png` (180x180); `public/icons/icon.svg` è la versione vettoriale dello stesso disegno. I PNG sono committati: il build non dipende dallo script, che serve solo a rigenerarli.
- `app/layout.tsx`: `metadata.appleWebApp = { capable: true, statusBarStyle: "default", title: "SdC Tessera" }`, `metadata.icons.apple = [{ url: "/apple-touch-icon.png", sizes: "180x180" }]` e `export const viewport: Viewport = { themeColor: "#0f172a" }`.

PNG generati da script invece di file binari disegnati a mano: un agente non può produrre immagini affidabili in altro modo, lo script è deterministico e ripetibile, e l'output è un asset statico come qualsiasi altro in `public/`.

### 9. Service Worker `public/sw.js`

File JavaScript semplice, senza librerie e senza passaggio di build:

- `install`: `event.waitUntil(self.skipWaiting())`. `activate`: `event.waitUntil(self.clients.claim())`. Nessun handler `fetch`: le pagine, le Server Actions e le API passano sempre dalla rete e nulla viene messo in cache.
- `push`: legge `event.data?.text()` e lo interpreta come JSON in `try/catch`; `title` e `body` devono essere stringhe non vuote (altrimenti "SdC Tessera" e "Hai una nuova notifica."), `url` deve essere un percorso che inizia con `/` senza `//` (altrimenti `/`), `tag` stringa opzionale. Chiama `self.registration.showNotification(title, { body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", tag, data: { url } })`.
- `notificationclick`: chiude la notifica, cerca con `clients.matchAll({ type: "window", includeUncontrolled: true })` una finestra la cui origine coincide con `self.location.origin`; se esiste la naviga con `client.navigate(url)` e la porta in primo piano, altrimenti `clients.openWindow(url)`. Tutto dentro `event.waitUntil`.

Alternativa scartata: Workbox o un precache dell'app shell. Con App Router e pagine tutte autenticate, una cache delle risposte rischia di servire HTML di `/login` o dati di un utente a un altro, e viola il requisito "nessuna libreria di caching".

### 10. Header HTTP e risorse pubbliche

- `next.config.ts`: `async headers()` con una voce `source: "/sw.js"` e `Content-Type: application/javascript; charset=utf-8`, `Cache-Control: no-cache, no-store, must-revalidate`, `X-Content-Type-Options: nosniff`.
- `proxy.ts`: il matcher diventa `"/((?!_next/|favicon\\.ico$|sw\\.js$|manifest\\.webmanifest$|apple-touch-icon\\.png$|icons/).*)"`. Il browser richiede `/sw.js` periodicamente anche senza sessione: senza esclusione riceverebbe un redirect e il Service Worker non si aggiornerebbe più.

`proxy.test.ts` verifica il matcher come espressione regolare contro i percorsi, perché la funzione `proxy()` non consulta il matcher: `/sw.js`, `/manifest.webmanifest`, `/icons/icon-192.png` e `/apple-touch-icon.png` non devono corrispondere, `/`, `/settings/profile`, `/admin/polls` e `/sw.js.backup` sì.

### 11. Banner di installazione e sezione notifiche

- **`app/components/install-pwa-banner.tsx`**: client component montato in cima al `<main>` di [app/page.tsx](../../../app/page.tsx). Non rende nulla finché non è montato; legge `localStorage` (`sdc:pwa-banner-dismissed`); in modalità autonoma non rende nulla e ascolta `appinstalled`. L'evento `beforeinstallprompt` viene catturato da un listener registrato a livello di modulo (dentro una guardia `typeof window`), così non viene perso se scatta prima dell'idratazione. Su iOS mostra i due passi; altrove mostra "Installa app" se l'evento è arrivato, oppure il suggerimento generico "Dal menu del browser scegli Installa app o Aggiungi a schermata Home."; sempre con un pulsante "Chiudi" con `aria-label`.
- **`app/components/notification-settings.tsx`**: client component con prop `{ notifyNewPosts, notifyNewPolls, deviceCount }`. Al mount calcola `getDevicePushState()`; prima mostra "Verifica del dispositivo...". Mostra lo stato con etichetta, il pulsante primario "Attiva le notifiche su questo dispositivo" oppure "Disattiva le notifiche su questo dispositivo" (disabilitato con spiegazione per `unsupported`, `ios_needs_install`, `denied`, `unconfigured`), il conteggio ("N dispositivi collegati", oppure "Conteggio non disponibile" se `deviceCount` è `null`), i due toggle "Avvisami per nuovi post" e "Avvisami per nuovi sondaggi" e "Invia notifica di prova" (attivo solo con `active`). Attivazione: `enableNotifications()` → `savePushSubscription` → `router.refresh()`; se il salvataggio fallisce la subscription appena creata viene annullata con `unsubscribe()`. Disattivazione: `disableNotifications()` → `removePushSubscription(endpoint)` → `router.refresh()`. I toggle salvano al cambio disabilitandosi entrambi durante la richiesta e ripristinano il valore in caso di errore.
- **`app/settings/profile/page.tsx`**: legge il conteggio con il client cookie (`select("id", { count: "exact", head: true }).eq("user_id", user.id)`), passando `null` in caso di errore, e rende `<NotificationSettings>` sotto il form esistente.

### 12. Test

- `supabase/tests/push_notifications.sql`: colonne e vincoli, `user_agent` a 301 caratteri, endpoint duplicato, trigger (cambio di `user_id`, `id`, `created_at` rifiutati anche per `service_role`, `updated_at` che avanza), matrice RLS (proprietario, altro membro, anonimo) e cascata alla cancellazione del profilo.
- `scripts/supabase-push-rls.mjs` con `npm run test:push-rls`: matrice RLS via REST con account temporanei, inclusa la pulizia delle fixture.
- `lib/push/validation.test.ts`, `lib/push/send-notifications.test.ts` e `app/actions/push.test.ts` registrati in `npm run test:push`: mock di `web-push` (export nominali), di `next/server.js` (`after` che esegue subito il callback) e di `lib/supabase/admin.ts`.
- Aggiornamenti: `app/actions/posts.test.ts` e `app/actions/polls.test.ts` sostituiscono `../../lib/push/send-notifications.ts` e verificano che la notifica venga pianificata una sola volta al successo con gli argomenti attesi e mai al fallimento; `proxy.test.ts` copre il matcher; `app/pages.test.ts` allinea le fixture dei profili e verifica la sezione notifiche e il banner.
- `scripts/push-ui.mjs` con `npm run test:push-ui`: Playwright a 320 CSS pixel con evento `beforeinstallprompt` sintetico e user agent iOS.

## Risks / Trade-offs

- [Durata di `after()` su Vercel Serverless] -> L'invio gira entro la durata massima della funzione: un gruppo molto grande potrebbe non completare. Invii in parallelo e timeout di dieci secondi per endpoint contengono il caso; se si osservassero troncamenti si valuterebbe `maxDuration` sul layout, fuori da questo change.
- [Notifiche push su iOS solo da app installata] -> Il banner e lo stato "Installa l'app su Home su iOS" guidano l'utente; fuori dall'app installata l'attivazione è disabilitata con spiegazione.
- [Riassegnazione di un endpoint da parte di un membro] -> Richiede di conoscere l'endpoint segreto di un altro dispositivo; l'effetto è limitato al distacco di quella subscription, e le chiavi inviate dal nuovo proprietario non corrispondono a quelle del browser, quindi il servizio push rifiuta e la riga viene rimossa alla prima spedizione.
- [Endpoint inattivi senza `404`/`410`] -> Restano nella tabella fino a un errore esplicito; gli altri errori sono solo contati. Accettabile per una community chiusa, senza cron di pulizia.
- [`beforeinstallprompt` prima dell'idratazione] -> Il listener a livello di modulo conserva l'evento; in sua assenza compare il suggerimento generico.
- [Chiusura del banner permanente] -> Rimane finché `localStorage` non viene svuotato; l'installazione resta possibile dal menu del browser.
- [`web-push` 4.x ESM senza tipi propri] -> Import nominali soltanto; `@types/web-push` è in devDependencies e resta da verificare a ogni aggiornamento maggiore.
- [Rigenerazione dei tipi] -> `npm run db:types` riscrive l'intero file e aggiunge due colonne a `profiles`: tutte le fixture tipizzate vanno allineate e `npm run typecheck` deve tornare a exit code 0 prima di procedere.
- [Nessun handler `fetch`] -> Nessuna modalità offline: voluto, per non servire risposte autenticate dalla cache.
- [`tag` che sostituisce la notifica precedente] -> Due post pubblicati a breve distanza producono una sola notifica visibile: scelta utile per un feed di gruppo, da rivalutare se servisse uno storico.
- [Nessun test automatico con servizio push reale] -> I test Node simulano `web-push`; la verifica su dispositivi reali è una checklist manuale nel README.
- [Transizione tra gruppi di task] -> Dal gruppo 1 al gruppo 5 il conteggio dei dispositivi e la sezione notifiche non esistono ancora: `app/pages.test.ts` viene esteso solo nel gruppo 5; `npm run typecheck` è atteso verde già dalla fine del gruppo 1.

## Migration Plan

1. Sul progetto Supabase di sviluppo dedicato, applicare una sola volta `20261207120000_push_notifications.sql` dal SQL Editor come `postgres`, dopo la migration dei sondaggi. Non usare `npm run db:migrate`.
2. Eseguire `supabase/tests/push_notifications.sql` e rieseguire `auth_and_roles.sql`, `feed_and_media.sql`, `user_profiles.sql` e `polls_and_voting.sql` per confermare che nulla sia regredito; poi `npm run test:push-rls`.
3. Rigenerare i tipi con `npm run db:types` e verificare che `push_subscriptions` e le due colonne di `profiles` siano presenti, con `npm run typecheck` a exit code 0.
4. Generare le chiavi con `npx web-push generate-vapid-keys` e inserirle in `.env.local` (mai committate) e nelle variabili d'ambiente Vercel di Preview e Production; `NEXT_PUBLIC_VAPID_PUBLIC_KEY` deve esistere prima del build.
5. Implementare nell'ordine di [tasks.md](tasks.md), eseguendo i test di ciascun gruppo; chiudere con `npm run typecheck` e `npm run build`.
6. Distribuzione: la migration è additiva (tabella nuova e colonne con default), quindi si applica prima del rilascio dell'app senza impatti sul codice precedente. Rollback applicativo: ridistribuire la versione precedente, che ignora la tabella e le colonne nuove. Non eliminare la tabella automaticamente: contiene le subscription e la rimozione richiede esplicita autorizzazione.
7. Verifica manuale sui dispositivi: Android Chrome con installazione dal banner e notifica ricevuta; iOS Safari con "Aggiungi alla schermata Home" e notifica ricevuta dall'app installata. Il push richiede HTTPS in produzione; in locale funziona solo su `localhost` con Chrome desktop.

## Open Questions

- Grafica definitiva delle icone: questo change consegna un placeholder generato da script; il disegno finale si sostituisce rigenerando o sostituendo i file in `public/icons/`, senza toccare manifest né metadata.
- Valore di `maxDuration` per l'invio su Vercel: da decidere solo se si osservassero invii troncati, senza modificare specs, approccio o task.
