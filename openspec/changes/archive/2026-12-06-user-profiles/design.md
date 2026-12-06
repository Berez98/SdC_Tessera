# Design

## Context

Vedere [proposal.md](./proposal.md) per motivazione e perimetro e [specs/](specs/) per i contratti osservabili.

Fatti rilevanti, verificati nel codice:

- `public.profiles` ([migration auth](../../../supabase/migrations/20261129180654_auth_and_roles.sql)) ha `id, username, display_name, role, created_at`. RLS: `profiles_select_authenticated` (`USING (true)`) e `profiles_update_owner_or_admin` (`USING` e `WITH CHECK` su `id = auth.uid() OR public.is_admin()`), senza policy INSERT/DELETE. Il trigger `profiles_protect_role` invoca `public.protect_profile_role()`, che blocca solo il cambio di `role` per richieste `authenticated` non admin (`auth.role()`, errore `42501`).
- Il bucket `post-images` ha policy `post_images_*` sempre vincolate a `bucket_id = 'post-images'` e nessuna policy UPDATE; [il test SQL del feed](../../../supabase/tests/feed_and_media.sql) lo afferma esplicitamente.
- [lib/media/compress-image.ts](../../../lib/media/compress-image.ts) decodifica con `createImageBitmap(file, { imageOrientation: "from-image" })`, esporta WebP 0.8 con `canvasToWebp`, controlla i limiti e libera le risorse in `finally`; è testato in Chromium reale da `scripts/media-compress.test.mjs`.
- [lib/feed/queries.ts](../../../lib/feed/queries.ts) pagina 20+1 con cursore `(created_at, id)`, seleziona `author:profiles!posts_author_id_fkey(username, display_name)` e firma in batch sul bucket `post-images`. [app/actions/feed.ts](../../../app/actions/feed.ts) espone `loadFeedPage(cursor)` e `getFeedPost(postId)`, con una select duplicata e una firma per singolo post.
- [lib/auth/session.ts](../../../lib/auth/session.ts) definisce `Profile = Omit<Tables<"profiles">, "role"> & { role: Role }`; `requireAdmin` rilegge il ruolo a ogni chiamata. Le Actions usano risultati discriminati, logging non sensibile e client `read-write` per le mutazioni; `createPost` verifica l'oggetto con `storage.list` e, a INSERT fallito, rimuove il solo upload nuovo.
- Upload: il browser (`PostComposer`) carica il blob compresso in `<auth.uid()>/<uuid>.webp` con `upsert: false` e passa il percorso all'Action.
- UI: l'header è inline in [app/page.tsx](../../../app/page.tsx); `FeedList` incorpora `PostComposer` e chiama `loadFeedPage`; `PostCard` mostra l'autore come testo; `/admin/users` seleziona `username, display_name, role, created_at` e usa `username` come chiave. `app/pages.test.ts` mocka catene di query precise.
- [proxy.ts](../../../proxy.ts) protegge già `/u/*` e `/settings/*` (login obbligatorio) e `/admin/*` (solo admin): non serve toccarlo.
- `scripts/supabase-db.mjs` applica solo la migration auth iniziale: le successive si applicano una volta dal SQL Editor; `npm run db:types` è riutilizzabile. L'inventario principale OpenSpec è vuoto.
- `validateCreateUser` accetta username `^[a-z0-9_]{1,32}$`; la modifica admin richiesta usa 3-24.

## Goals / Non-Goals

**Goals:**

- Rendere il database l'arbitro finale anche con accesso REST diretto (identità, username, ruolo), mantenendo le verifiche nelle Actions.
- Una sola implementazione di firma batch e di paginazione, riusata da feed, pagina profilo ed elenco admin.
- Restare nei pattern esistenti: risultati discriminati, database prima del file, compensazione del solo upload nuovo, log senza segreti.
- Degrare senza errori: tema non riconosciuto verso `slate`, avatar assente o non firmabile verso le iniziali.

**Non-Goals:**

- Transazione distribuita tra Database e Storage; raccolta automatica degli orfani.
- Allineare la regola username di `createUserAsAdmin` (resta 1-32), cambiare email/password, eliminare account.
- Modifiche a `proxy.ts` o alla configurazione Auth; nuove variabili d'ambiente o dipendenze.
- Paginazione o ricerca dell'elenco admin; header condiviso per le pagine `/admin/*`.

## Decisions

### 1. Migration additiva, trigger unico e bucket `avatars`

Nuovo file `supabase/migrations/<timestamp>_user_profiles.sql` successivo a `20261129223000_feed_and_media.sql`, in una transazione:

- `ALTER TABLE public.profiles ADD COLUMN` per `bio`, `avatar_path`, `theme_color` (`NOT NULL DEFAULT 'slate'`) e `updated_at` (`NOT NULL DEFAULT now()`), con vincoli nominati: `profiles_bio_length CHECK (char_length(bio) <= 300)`, `profiles_theme_color_valid CHECK (theme_color IN (...))` e `profiles_avatar_path_relative`, con la stessa regex di `posts_image_path_relative` (percorso relativo, senza `..`, backslash, `//`, `?` o `#`).
- Sostituire `profiles_protect_role` e `protect_profile_role()` con `public.protect_profile_fields()` e trigger `profiles_protect_fields BEFORE UPDATE`, stessa convenzione di `protect_post_fields`: (a) `id` o `created_at` distinti generano un'eccezione `42501` per ogni chiamante, contesti fidati inclusi; (b) `role` o `username` distinti con `auth.role() = 'authenticated' AND NOT public.is_admin()` generano `42501`; (c) `NEW.updated_at := now()`; infine `RETURN NEW`. `REVOKE EXECUTE` da PUBLIC e anon, `GRANT EXECUTE` ad authenticated e service_role.
- Policy RLS di `profiles` invariate: sono già conformi ai requisiti e il nuovo test SQL lo afferma.
- Bucket `avatars` con `INSERT INTO storage.buckets ... ON CONFLICT (id) DO UPDATE` (`public = false`, `file_size_limit = 524288`, MIME WebP/JPEG/PNG) e quattro policy `avatars_*` su `storage.objects`, tutte con `bucket_id = 'avatars'`: SELECT `TO authenticated USING (true)`; INSERT, UPDATE e DELETE con `USING` e `WITH CHECK` su `(storage.foldername(name))[1] = (SELECT auth.uid()::text) OR (SELECT public.is_admin())`.

La clausola "oppure admin su qualsiasi percorso" è ciò che permette all'admin di caricare e rimuovere l'avatar di un altro utente con il proprio client autenticato, senza la chiave `service_role`. Il vincolo `bucket_id` in ogni policy impedisce alla policy UPDATE di estendersi ad altri bucket: il test che esclude policy UPDATE `post_images_%` continua a passare.

Alternativa scartata: usare il client admin per le operazioni Storage dell'admin, che bypasserebbe RLS senza necessità e allargherebbe l'uso della chiave privilegiata. Alternativa scartata: `CREATE OR REPLACE` di `protect_profile_role`, un nome fuorviante per una funzione con responsabilità più ampie.

Non introdotti, di proposito: un CHECK che vincoli `avatar_path` al prefisso `id::text || '/'` e un indice unico sul percorso. Le Actions impongono il prefisso e i percorsi sono namespaced per proprietario con un UUID nuovo a ogni caricamento, quindi due profili non possono riferire lo stesso file. Restano opzioni future se si vorrà la stessa garanzia anche per scritture REST dirette.

### 2. Tipi rigenerati e mappa dei temi

La migration si applica una volta dal SQL Editor sul progetto di sviluppo, poi `npm run db:types`: `Tables<"profiles">` include le nuove colonne e `Profile` le eredità senza modifiche a `session.ts`. Le fixture tipizzate di test (`app/pages.test.ts`, `lib/feed/queries.test.ts` e le altre) vanno aggiornate, perché `npm run typecheck` include tutti i file `*.ts`.

Nuovo `lib/profile-themes.ts`, sul modello di `lib/supabase/roles.ts` e senza `server-only` così da essere importabile da client e server:

- `PROFILE_THEME_VALUES` (`as const`), `type ProfileTheme`, `isProfileTheme(value): value is ProfileTheme` e `getProfileTheme(value: unknown): ProfileTheme` con fallback `slate`;
- `PROFILE_THEME_CLASSES: Record<ProfileTheme, { banner, avatarRing, badge, button }>` con classi Tailwind complete e letterali per ognuno dei sei temi.

Il generatore rappresenta i CHECK come `string`: il tema si restringe ai punti d'uso con la guardia o con `getProfileTheme`, senza cast.

Alternativa scartata: classi costruite dinamicamente (`bg-${color}-600`), che Tailwind non rileva e rimuove in build. Alternativa scartata: tipizzare `Profile.theme_color` come `ProfileTheme` in `session.ts`, che aggiungerebbe una validazione in `getCurrentProfile` senza beneficio, visto che il CHECK del database garantisce già i valori.

### 3. `compressAvatar`

In `lib/media/compress-image.ts`, estrarre in comune con `compressImage` la decodifica (`createImageBitmap` con `imageOrientation: "from-image"`, così il ritaglio centrato rispetta l'orientamento EXIF) e `canvasToWebp`; il comportamento di `compressImage` resta invariato.

`compressAvatar(file)`: lato `min(width, height)`, origine centrata `((width - lato) / 2, (height - lato) / 2)`, scala `min(1, 400 / lato)` (nessun ingrandimento), canvas quadrato, `toBlob("image/webp", 0.8)`. Rifiuta gli originali oltre `10 * 1024 * 1024` byte (`too-large`) e i risultati pari o superiori a `512 * 1024` byte (`compressed-too-large`, messaggio dedicato); riusa `ImageCompressionError` e libera bitmap e canvas in `finally`.

Alternativa scartata: ritaglio lato server, che richiederebbe l'upload dell'originale e una dipendenza di elaborazione immagini nel runtime serverless.

### 4. Firma batch condivisa e paginazione riusata

Estrarre da `getFeedPage` un helper server-only `lib/supabase/signed-urls.ts` (`signPaths(client, bucket, paths, seconds)` che restituisce `{ urls, failed }`): deduplica i percorsi, non chiama Storage con lista vuota e mappa per percorso senza assumere ordine né successo di ogni voce. Oggi la logica è ripetuta tra `getFeedPage` e `getFeedPost`; con tre consumatori (feed, profilo, elenco admin) conviene una sola implementazione.

`getFeedPage(cursor, { authorId })`:

- select dell'autore estesa a `username, display_name, avatar_path, theme_color`;
- `authorId` opzionale, accettato solo se UUID valido, applicato come filtro `author_id`; cursore e pagina 20+1 restano identici;
- una chiamata `createSignedUrls` per le foto (`post-images`) e una per gli avatar distinti (`avatars`), entrambe a 3600 secondi;
- `FeedPost.author` diventa `{ username, display_name, avatar_path, theme_color, avatarUrl: string | null }`: un avatar non firmabile vale `null` e mostra le iniziali, senza introdurre uno stato d'errore sulle card.

In `app/actions/feed.ts`, `loadFeedPage(cursor, authorId)` delega a `getFeedPage` e `getFeedPost` usa la stessa select e firma l'avatar dell'autore; la select spostata in una costante esportata da `lib/feed/queries.ts` evita le copie.

### 5. Query del profilo e elenco dei post

`lib/profile/queries.ts` (server-only), `getProfileByUsername(username)` restituisce un risultato discriminato con i codici `unauthenticated`, `profile_missing`, `auth`, `database` e `not_found`, oltre a `{ ok: true, data }` con profilo, URL firmato dell'avatar, conteggio dei post e prima pagina. La pagina converte `unauthenticated` in `redirect("/login")` e `not_found` in `notFound()`, come già fa con i codici di `requireAdmin`: le librerie restano senza import da `next/navigation` e continuano a essere testabili con i mock di modulo del runner Node.

Caricamenti in parallelo: profilo per username (`maybeSingle`), conteggio esatto dei post (`head: true, count: "exact"`), firma del singolo avatar e prima pagina con `getFeedPage(undefined, { authorId })`. Un conteggio fallito è un errore, non uno zero.

`FeedList` si generalizza con `authorId`, `showComposer` (predefinito vero) e messaggio di elenco vuoto personalizzabile: in modalità autore non mostra il composer e passa `authorId` a `loadFeedPage`; `PostCard` continua a usare gli handler per singolo post (aggiornamento, eliminazione, lightbox). Dopo un'eliminazione nella pagina profilo la card viene rimossa e `router.refresh()` riallinea il conteggio.

### 6. Validazione e tipi delle Actions

`lib/profile/validation.ts` e `lib/profile/action-types.ts`:

- `ProfileField = "displayName" | "username" | "bio" | "themeColor" | "role" | "avatarPath"`; `ProfileActionFailure` con codici `validation`, `unauthenticated`, `profile_missing`, `forbidden`, `auth`, `database`, `storage`, `not_found`, `conflict`, `partial`, `rollback` e `last_admin`, più `fieldErrors` e `pendingPaths`.
- Display name: trim, 1-100 caratteri come nella creazione. Bio: stringa opzionale, limite 300 verificato con `Array.from(bio).length` (code point, come `char_length`) prima del trim; vuota diventa `null`. Tema: `isProfileTheme`.
- Avatar: `removeAvatar` booleano oppure `avatarPath` conforme a `^<id proprietario>/<uuid v4>\.webp$`, cioè il prefisso richiesto più la stessa forma rigida dei post; inviare entrambi è un errore di validazione.
- Username admin: `^[a-z0-9_]{3,24}$` per i valori nuovi; se coincide con lo username corrente del target è accettato qualsiasi valore conforme al CHECK del database (`^[a-z0-9_]+$`). L'unicità resta affidata al vincolo UNIQUE: errore `23505` tradotto in messaggio leggibile sul campo.

### 7. Server Actions

Caricamento come in `PostComposer`: il form comprime, carica il blob in `avatars/<id proprietario>/<uuid>.webp` (`contentType: "image/webp"`, `upsert: false`) con il client browser e passa il percorso all'Action. Per l'admin il proprietario è l'utente target e la policy INSERT con `is_admin()` lo consente. Se il caricamento riesce ma l'Action fallisce, il form rimuove il file appena caricato dal client (cartella propria per l'utente, policy admin per l'admin), come miglior sforzo e registrando solo il codice dell'errore.

`updateOwnProfile` in `app/actions/profile.ts`:

1. `getCurrentProfile()`; esito negativo riportato con i codici del profilo.
2. Validazione, con errori di campo.
3. Client `read-write`: lettura di `avatar_path` corrente; se `avatarPath` è valorizzato, verifica della presenza dell'oggetto con `storage.from("avatars").list(id, { search })`, come `createPost`.
4. `UPDATE profiles SET display_name, bio, theme_color, avatar_path WHERE id = utente` con `.select("id, avatar_path").maybeSingle()`: zero righe dà `not_found`, `23514` o `42501` danno `validation`, il resto `database`.
5. Se il percorso precedente esiste ed è diverso da quello salvato: manifest non sensibile (operation ID, id utente, percorso), `remove` del vecchio file e verifica con `list`. Errore o presenza residua danno `partial` con `pendingPaths: [vecchio]`; un'assenza già verificata vale come completata.
6. Se l'UPDATE fallisce dopo un caricamento nuovo, rimozione del solo nuovo percorso se diverso da quello referenziato, come `createPost`; altrimenti `rollback`.
7. `revalidatePath` per `/`, `/settings/profile` e `/u/<proprio username>`.

`updateUserProfileAsAdmin` in `app/actions/admin.ts`, accanto a `createUserAsAdmin`:

1. `requireAdmin()` prima di ogni lettura o scrittura.
2. `targetUserId` UUID valido e lettura del profilo target (`id, username, role, avatar_path`); assente dà `not_found`.
3. Validazione, con lo username corrente passato per la regola "invariato".
4. Anti-lockout: se il target è l'admin stesso, ha ruolo `admin` e il nuovo ruolo è `user`, conta gli admin con `id` diverso dal proprio (`limit 1`); zero dà `last_admin` con errore sul campo ruolo e nessuna scrittura.
5. Verifica della presenza dell'eventuale oggetto in `avatars/<targetUserId>/`.
6. `UPDATE` dei sei campi con il client cookie dell'admin, non con `service_role`: RLS e trigger restano la barriera finale anche davanti a un bug dell'app. `23505` dà l'errore di username duplicato; `23514` o `42501` danno `validation`.
7. Rimozione del vecchio file come sopra, consentita dalla policy DELETE admin.
8. `revalidatePath` per `/`, `/admin/users`, `/admin/users/<id>/edit`, `/u/<vecchio username>` e `/u/<nuovo username>`.

Profilo prima del file, come per i post: un fallimento non lascia un profilo vivo che riferisce un file eliminato. Il percorso da rimuovere è solo quello letto prima dell'UPDATE: con percorsi nuovi a ogni caricamento non si può cancellare un file appena referenziato da una richiesta concorrente, al più resta un orfano da riconciliare. Nessun blocco ottimistico su `updated_at`: tra proprietario e admin vale l'ultima scrittura.

### 8. Pagine e componenti

- `Avatar` (`app/components/avatar.tsx`, client per gestire `onError`): prop `src`, `name`, `themeColor`, `size`. Immagine `rounded-full object-cover` con anello del tema oppure iniziali (prime lettere delle prime due parole, simbolo di riserva senza alfanumerici). Renderizza solo il cerchio, così il chiamante lo avvolge in `Link`.
- Header estratto da `app/page.tsx` in `app/components/site-header.tsx` (Server Component), riusato da `/`, `/u/[username]` e `/settings/profile`: `Avatar` e display name verso `/u/<username>`, link "Impostazioni profilo" verso `/settings/profile`, badge ruolo, logout e link admin condizionali invariati. Le pagine `/admin/*` tengono il loro link "Torna alla community".
- `app/u/[username]/page.tsx` (`force-dynamic`): risultato di `getProfileByUsername` gestito con redirect, `notFound()` o errore con logout. Intestazione con banner del tema, `Avatar` grande, nome, `@username`, badge `Admin`, bio (`whitespace-pre-wrap`), data di iscrizione in formato italiano e numero di post; pulsante contestuale in base a `profile.id === viewer.id` oppure `viewer.role === "admin"`; `FeedList` in modalità autore.
- `app/settings/profile/page.tsx`: verifica del visitatore come la home, firma dell'avatar corrente e `ProfileSettingsForm` (client) con input controllati: display name, bio con contatore `n/300`, `ThemeSelector` (`radiogroup` con sei pulsanti e anteprima immediata), `AvatarUploader` (file, `compressAvatar`, anteprima circolare locale con object URL revocato, "Rimuovi avatar"), username e ruolo in sola lettura.
- `app/admin/users/[id]/edit/page.tsx`: `requireAdmin`, lettura del target con `notFound()` se assente, firma dell'avatar, `AdminUserEditForm` (client) che riusa `ThemeSelector` e `AvatarUploader` con il target come proprietario.
- `app/admin/users/page.tsx`: select estesa a `id, avatar_path`, firma batch con l'helper, chiavi per `id`. Ogni riga mostra `Avatar` più username e nome come `Link` a `/u/<username>` e il link "Modifica" a `/admin/users/<id>/edit`. Ordinamento, stati vuoto/errore e `CreateUserForm` restano invariati.

Alternativa scartata: duplicare l'header in tre pagine. Alternativa scartata: `useActionState` con `FormData` per i form del profilo, perché gli swatch e l'upload richiedono input controllati, come il composer.

## Risks / Trade-offs

- [Sostituzione del trigger] -> Nuovo test SQL `supabase/tests/user_profiles.sql` con la matrice membro/admin/contesto fidato per `id`, `created_at`, username, ruolo e `updated_at`; `auth_and_roles.sql` deve continuare a passare senza modifiche.
- [Auto-demotione concorrente di due admin] -> Il controllo anti-lockout è applicativo e non atomico: due richieste simultanee potrebbero vedere entrambe l'altro admin. In una community chiusa con pochi admin è remoto, e il recupero è la promozione da SQL Editor già documentata nel README. Nessun trigger "almeno un admin", che bloccherebbe anche la manutenzione fidata.
- [Ultima scrittura vince tra proprietario e admin] -> Nessun blocco ottimistico su `updated_at`; conflitto raro e limitato ai campi del profilo.
- [File orfani] -> Compensazione del solo upload nuovo; esito parziale con percorso da riconciliare per il vecchio file; nessuna raccolta automatica.
- [Regole username divergenti] -> Creazione 1-32 contro modifica admin 3-24; lo username invariato resta accettato. Divergenza dichiarata nel proposal, da allineare in un change dedicato se lo si vorrà.
- [`updated_at` dei profili preesistenti] -> Vale l'istante della migration, non l'ultima modifica reale; accettabile, perché il campo non è mostrato nella UI.
- [Classi dei temi rimosse in build] -> Mappa statica; l'ultimo gruppo di task verifica la presenza delle classi nel CSS di build.
- [Generalizzazione di `FeedList`] -> La modalità feed resta identica; `test:feed`, `test:pages` e `test:feed-ui` fungono da regressione.
- [URL firmati degli avatar] -> Scadenza di un'ora come per le foto; restano capability bearer fino alla scadenza.
- [Encoder browser variabili] -> Controllo MIME, peso e dimensioni con test in Chromium reale; nessun upload originale di ripiego.
- [Elenco admin senza paginazione] -> Firma tutti gli avatar distinti in una chiamata: adeguato a una community chiusa, da rivalutare con liste lunghe.

## Migration Plan

1. Sul progetto Supabase di sviluppo dedicato, applicare una sola volta il nuovo file SQL dal SQL Editor. Non usare `db:migrate`, che esegue solo la migration auth iniziale.
2. Eseguire il nuovo test SQL e rieseguire `auth_and_roles.sql` e `feed_and_media.sql` per confermare che nessun requisito precedente sia regredito.
3. Rigenerare i tipi con `npm run db:types` e aggiornare le fixture tipizzate.
4. Implementare nell'ordine di [tasks.md](tasks.md), eseguendo i test Node, REST/Storage e Playwright di ciascun gruppo; concludere con `npm run typecheck` e `npm run build`.
5. Rollback applicativo: ridistribuire la versione precedente. Le colonne aggiunte sono ignorate dal codice precedente e il nuovo trigger non interferisce, perché quel codice non modifica username, id o `created_at`. Non eliminare colonne o bucket automaticamente: un eventuale rollback SQL richiede backup ed esplicita autorizzazione.
