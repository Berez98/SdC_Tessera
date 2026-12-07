# Proposal

## Why

Oggi un membro viene a sapere di un nuovo post o di un nuovo sondaggio solo aprendo l'app: nessun avviso arriva sul telefono e chi non controlla il feed perde voti e discussioni in corso. L'app è già pensata come "mobile-first PWA installabile su iOS (16.4+) e Android" con "Push Notifications: Web Push API nativa tramite libreria `web-push` (chiavi VAPID, nessun servizio terzi)" (`openspec/project.md`), ma `README.md` registra che "le notifiche push e la configurazione PWA non sono implementate". Questo change chiude quel gap con costo 0: nessun servizio di notifica esterno, solo standard Web Push, chiavi VAPID e Supabase già in uso.

## What Changes

- **Database (migration SQL)**: nuova tabella `public.push_subscriptions` (endpoint unico, chiavi `p256dh`/`auth`, `user_agent` facoltativo, timestamps), trigger `BEFORE UPDATE` che aggiorna `updated_at` e rende immutabile `user_id`, Row Level Security owner-only per `SELECT`/`INSERT`/`UPDATE`/`DELETE`; `public.profiles` acquista le preferenze `notify_new_posts` e `notify_new_polls` (booleani, default `true`).
- **PWA installabile**: `app/manifest.ts` (`standalone`, orientamento portrait, icone), icone placeholder in `public/icons/` più `public/apple-touch-icon.png`, `appleWebApp` nei metadata di `app/layout.tsx`; Service Worker minimalista `public/sw.js` senza librerie di caching e senza handler `fetch`; header HTTP `no-store` per `/sw.js` in `next.config.ts`; esclusione di `manifest.webmanifest`, `sw.js`, icone e `apple-touch-icon.png` dal redirect al login in `proxy.ts`.
- **Invio server (VAPID)**: dipendenza `web-push` + `@types/web-push`, variabili VAPID documentate in `.env.example`; modulo server-only `lib/push/send-notifications.ts` con `sendPushToGroup` (invio parallelo, TTL breve, pulizia degli endpoint `404`/`410`) e `sendPushToUser`, inizializzazione lazy che degrada senza chiavi.
- **Agganci ai flussi esistenti**: `createPost` e `createPoll` inviano la notifica al gruppo dopo la creazione riuscita tramite `after()` di `next/server`, senza mai far fallire la creazione.
- **Server Actions**: `savePushSubscription`, `removePushSubscription`, `updateNotificationPreferences`, `sendTestPushNotification`.
- **UI mobile-first**: helper client `lib/push/client.ts`; banner di installazione `InstallPwaBanner` in cima a `/`; sezione "Notifiche" in `/settings/profile` con stato del dispositivo, attivazione/disattivazione, contatore dispositivi, due toggle di preferenza e notifica di prova.
- **Tipi, test e documentazione**: `lib/supabase/database.types.ts` rigenerato dal database; test SQL, REST e Node affiancati ai gruppi che li introducono; README aggiornato.
- **Fuori scope**: modalità offline completa con coda di sincronizzazione di post e voti, notifiche via email/Telegram, badge numerico sull'icona, gestione granulare dei singoli dispositivi remoti.

## Capabilities

### New Capabilities

- `push-notifications`: conservazione delle subscription Web Push per dispositivo con RLS owner-only, preferenze per tipo di evento, invio server con chiavi VAPID e pulizia delle subscription scadute, avviso al gruppo alla pubblicazione di un post o di un sondaggio, notifica di prova, attivazione e disattivazione dal dispositivo corrente, gestione degli eventi `push` e `notificationclick` del Service Worker e contenuto delle notifiche.
- `installable-pwa`: manifest e metadati di installazione (iOS e Android), icone, Service Worker con ciclo di vita `install`/`activate` senza caching delle risposte autenticate, header di cache per `/sw.js`, risorse PWA pubbliche non sottoposte al redirect al login e banner di installazione in cima alla home.

### Modified Capabilities

- `user-profiles`: il requisito "Dati estesi del profilo" acquista le colonne `notify_new_posts` e `notify_new_polls`; il requisito "Pagina delle impostazioni profilo" acquista la sezione "Notifiche". Gli altri requisiti restano invariati.

`mixed-feed` e `group-polls` non cambiano: i requisiti di feed e sondaggi (composer, pubblicazione, voto, risultati) restano validi e la creazione di post e sondaggi continua a restituire gli stessi esiti. L'effetto collaterale "avviso push al gruppo" è specificato per intero in `push-notifications`, dove vive anche il vincolo che un errore dell'invio non alteri l'esito della creazione.

## Impact

- **Database**: nuova migration in `supabase/migrations/`, con timestamp successivo a `20261206120000_polls_and_voting.sql`. Come per i change precedenti si applica una volta dal SQL Editor del progetto di sviluppo (`npm run db:migrate` esegue solo la migration auth iniziale) e i tipi si rigenerano con `npm run db:types`.
- **Tipi**: `lib/supabase/database.types.ts` acquista `push_subscriptions` e due colonne su `profiles`; poiché `Profile` è `Omit<Tables<"profiles">, "role">`, tutte le fixture tipizzate di `app/pages.test.ts` e dei test di Actions e query vanno allineate.
- **Nuovi moduli**: `lib/push/send-notifications.ts` (server-only), `lib/push/client.ts` (browser), `lib/push/validation.ts`, `lib/push/action-types.ts`, `lib/push/queries.ts`, `app/actions/push.ts`, `app/manifest.ts`, `public/sw.js`, `public/icons/*`, `public/apple-touch-icon.png`, `app/components/install-pwa-banner.tsx`, `app/components/notification-settings.tsx`, `scripts/generate-pwa-icons.mjs`.
- **File modificati**: `app/actions/posts.ts` e `app/actions/polls.ts` (aggancio della notifica), `app/page.tsx` (banner), `app/settings/profile/page.tsx` (sezione notifiche e conteggio dispositivi), `app/layout.tsx` (metadata Apple), `next.config.ts` (header), `proxy.ts` (matcher), `.env.example`, `package.json` (dipendenze e script di test), `README.md`.
- **Dipendenze e configurazione**: `web-push` (runtime) e `@types/web-push` (sviluppo); tre variabili nuove: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Senza di esse il server logga un avviso e non invia, e il client mostra lo stato "non configurate": build e test non dipendono dalle chiavi.
- **Sicurezza**: la chiave privata VAPID e `SUPABASE_SECRET_KEY` restano nei soli moduli server. La lettura delle subscription degli altri membri per l'invio e la pulizia degli endpoint scaduti avviene solo lato server con `createAdminClient()` (`lib/supabase/admin.ts`, `service_role`); dalla API REST ogni membro vede e modifica soltanto le proprie.
- **Middleware**: il progetto usa `proxy.ts` (in Next.js 16 `middleware` è rinominato `proxy`). Il matcher esclude oggi solo `/_next/` e `favicon.ico`, quindi intercetta anche `/sw.js` e il manifest: vanno esclusi, altrimenti il Service Worker non si aggiorna senza sessione e il manifest non è leggibile in fase di installazione.
- **Test**: da aggiornare `proxy.test.ts`, `app/pages.test.ts`, `app/actions/posts.test.ts`, `app/actions/polls.test.ts` e le fixture dei profili; da aggiungere `supabase/tests/push_notifications.sql`, `scripts/supabase-push-rls.mjs`, i test Node di validazione, invio e Actions (`npm run test:push`) e `scripts/push-ui.mjs` (Playwright a 320 CSS pixel).
- **Invariati**: schema di `posts`, `polls`, opzioni e voti; bucket Storage; configurazione Auth; contract delle Actions di post e sondaggi; requisiti di `mixed-feed` e `group-polls`.

### Ipotesi da confermare

Richiesta e codice non fissano questi punti; il piano assume quanto segue e va corretto prima dell'implementazione se una scelta è diversa.

1. **Posizione della UI delle notifiche**: sezione dedicata dentro `/settings/profile`, sotto il form del profilo, invece di una pagina `/settings/notifications` separata. Evita una rotta nuova e il collegamento già presente nell'header continua a bastare; spostarla in una scheda propria richiede solo di cambiare il requisito "Pagina delle impostazioni profilo".
2. **Versione di `web-push`**: `web-push@^4.0.0`, oggi l'ultima su npm, è un pacchetto ESM soltanto con export nominali (`sendNotification`, `setVapidDetails`, `WebPushError`, `generateVAPIDKeys`) e senza tipi; `@types/web-push@^3.6.4` descrive gli stessi export nominali. Il modulo userà soltanto import nominali, mai l'import di default tipico delle guide per la 3.x.
3. **Contenuto della notifica di post**: se c'è un testo, il corpo è un'anteprima del testo (a capo e spazi multipli compattati, troncata a 100 caratteri); altrimenti "Ha condiviso una foto.", "Ha condiviso un articolo." oppure "Ha condiviso una foto e un articolo." secondo il contenuto. Titolo e corpo del sondaggio seguono la richiesta (testo della domanda troncato a 100 caratteri).
4. **Tag delle notifiche**: `new-post` e `new-poll`, così due avvisi consecutivi dello stesso tipo si sostituiscono invece di accumularsi nel centro notifiche.
5. **Trigger un po' più ampio**: oltre a `user_id`, il trigger di `push_subscriptions` rende immutabili anche `id` e `created_at`, sul modello di `profiles_protect_fields`. La riassegnazione di un endpoint a un altro account resta possibile solo come eliminazione e reinserimento, come richiesto.
6. **Stato aggiuntivo "non configurate"**: se `NEXT_PUBLIC_VAPID_PUBLIC_KEY` manca (ambiente locale senza chiavi), la sezione notifiche lo dice esplicitamente invece di mostrare "Browser non supportato".
7. **Salvataggio immediato dei toggle**: le due preferenze si salvano al cambio dello switch, con esito annunciato, senza un pulsante "Salva" separato da quello del profilo.
