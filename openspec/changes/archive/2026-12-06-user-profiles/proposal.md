# Proposal

## Why

I membri della community sono oggi identificati solo da `username`, `display_name` e `role`: nel feed non sono riconoscibili e non hanno uno spazio personale, mentre l'admin non può correggere i dati di un profilo. Le pagine profilo personalizzabili `/u/[username]` con avatar, bio, colore tema ed elenco dei post rendono i membri riconoscibili e danno all'admin la gestione completa di qualsiasi profilo, mantenendo gli URL `/u/[username]` stabili perché lo username resta modificabile solo dall'admin.

## What Changes

- Estendere `public.profiles` con `bio` (massimo 300 caratteri), `avatar_path`, `theme_color` (sei valori, default `slate`) e `updated_at`; aggiornare il trigger `BEFORE UPDATE` per impostare `updated_at`, rendere immutabili `id` e `created_at`, mantenere il blocco del ruolo per i non-admin e riservare agli admin la modifica di `username`.
- Configurare il bucket Storage privato `avatars` (512 KB, WebP/JPEG/PNG): lettura per tutti gli autenticati; inserimento, aggiornamento ed eliminazione nella propria cartella oppure, per gli admin, su qualsiasi percorso del bucket, così l'admin può cambiare l'avatar di altri utenti.
- Aggiungere `compressAvatar` (ritaglio quadrato centrato, massimo 400x400, WebP senza EXIF) e una mappa statica e tipizzata dei sei temi con le classi Tailwind complete.
- Introdurre la query `getProfileByUsername`, arricchire il feed con avatar e tema dell'autore firmando gli URL degli avatar in batch, e le Server Actions `updateOwnProfile` e `updateUserProfileAsAdmin` (protezione anti-lockout, validazione dello username, rimozione del vecchio avatar).
- Realizzare `/u/[username]`, `/settings/profile` e `/admin/users/[id]/edit`, il componente riutilizzabile `Avatar`, e integrare avatar e collegamenti ai profili in header, `PostCard` ed elenco `/admin/users`.
- Escludere cambio email o reset password, eliminazione definitiva dell'account, follower/amici, sondaggi e notifiche push.

## Capabilities

### New Capabilities

- `user-profiles`: contratto dei dati estesi del profilo, protezioni database (trigger e RLS verificate), pagina pubblica `/u/[username]`, modifica del proprio profilo in `/settings/profile`, temi e integrazione in navigazione e feed.
- `profile-avatars`: bucket `avatars` e relative policy, compressione client `compressAvatar`, caricamento/sostituzione/rimozione dell'avatar e URL firmati in batch.
- `admin-profile-editing`: modifica di qualsiasi profilo da parte dell'admin (pagina `/admin/users/[id]/edit`, action `updateUserProfileAsAdmin`, protezione anti-lockout, regole dello username, collegamenti nell'elenco utenti).

### Modified Capabilities

Nessuna. L'inventario principale è ancora vuoto: le delta specifiche archiviate di `auth-and-roles` (`user-auth`, `user-roles`, `admin-user-management`) e `feed-and-media` (`shared-feed`, `post-media`, `link-previews`, `post-cleanup`) restano invariate. I requisiti introdotti qui le estendono senza contraddirla: i controlli su ruolo, creazione utenti, feed e bucket `post-images` restano validi.

## Impact

- Nuova migration in `supabase/migrations/` successiva a `20261129223000_feed_and_media.sql` e nuovi test SQL in `supabase/tests/`. Come per il feed, la migration si applica una volta dal SQL Editor del progetto di sviluppo (`db:migrate` esegue solo la migration auth iniziale) e i tipi si rigenerano con `npm run db:types`: `lib/supabase/database.types.ts` e le fixture che usano `Tables<"profiles">` cambiano.
- Il trigger `profiles_protect_role` viene sostituito da una funzione/trigger che protegge tutti i campi; la policy `post-images` resta senza UPDATE (la nuova policy UPDATE riguarda solo il bucket `avatars`).
- `lib/media/compress-image.ts`, nuovo `lib/profile-themes.ts`, nuovo `lib/profile/` (query, validazione e tipi), `lib/feed/queries.ts` e `app/actions/feed.ts` estesi, nuova `app/actions/profile.ts`, `app/actions/admin.ts` estesa, `lib/auth/session.ts` aggiornato al tipo `Profile`.
- Nuove pagine `app/u/[username]/page.tsx`, `app/settings/profile/page.tsx`, `app/admin/users/[id]/edit/page.tsx`; nuovi componenti `Avatar`, form di modifica ed header condiviso; aggiornamento di `PostCard`, `FeedList`, `app/page.tsx` e `app/admin/users/page.tsx`.
- `proxy.ts` non cambia: `/u/*` e `/settings/*` richiedono già il login, `/admin/users/[id]/edit` è già riservato agli admin.
- Test esistenti da aggiornare (`app/pages.test.ts`, `lib/feed/queries.test.ts`, `scripts/media-compress.test.mjs`) e nuovi test SQL, Node, REST/Storage e UI Playwright; aggiornamento del README. Nessuna dipendenza o variabile d'ambiente nuova.
- Divergenza da conoscere: `createUserAsAdmin` accetta username di 1-32 caratteri mentre la modifica admin usa 3-24. Questo change non tocca la creazione; nella modifica uno username invariato resta accettato anche se fuori intervallo, così i profili esistenti restano modificabili.
