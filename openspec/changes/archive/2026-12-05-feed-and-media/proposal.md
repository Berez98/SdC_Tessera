# Proposal

## Why

La community autenticata dispone di utenti e ruoli ma non ancora di uno spazio condiviso per pubblicare contenuti. Un feed con foto ottimizzate e pulizia manuale permette la condivisione mantenendo privati i media e sostenibile lo spazio del free tier Supabase.

## What Changes

- Introdurre `public.posts`, trigger, indice per cursori, RLS e bucket privato `post-images` con policy per utenti e admin.
- Consentire pubblicazione di testo, link e singola foto, modifica solo da parte dell'autore ed eliminazione da parte dell'autore o di un admin.
- Comprimere le immagini nel browser in WebP senza EXIF/GPS e leggere i metadati OpenGraph sul server con limiti e protezione anti-SSRF; un link non recuperabile non impedisce la pubblicazione.
- Integrare composer, card, lightbox e paginazione cronologica nella home, preservando identita, badge ruolo, logout e navigazione esistenti.
- Aggiungere `/admin/cleanup` con soglia temporale, anteprima esatta e conferma esplicita. La pulizia riguarda solo l'insieme dell'anteprima confermata; cambiamenti a tale insieme richiedono una nuova anteprima.
- Esporre errori operativi e risultati parziali senza dichiarare riuscite eliminazioni incomplete.
- Escludere profili `/u/[username]`, modifica profilo, commenti/reazioni, sondaggi, push e Cron Job.

## Capabilities

### New Capabilities

- `shared-feed`: persistenza e autorizzazione dei post, query cronologica, creazione/modifica/eliminazione e interfaccia feed.
- `post-media`: compressione client, upload privato, signed URL e ciclo di vita delle foto.
- `link-previews`: estrazione OpenGraph server-side limitata e protetta, fallback e visualizzazione sicura.
- `post-cleanup`: anteprima, conferma coerente ed eliminazione amministrativa dei vecchi post e file.

### Modified Capabilities

Nessuna. L'inventario principale non contiene ancora specifiche; il change `auth-and-roles`, completato ma non archiviato, resta invariato. I suoi requisiti di shell autenticata e autorizzazione admin vengono preservati.

## Impact

- Nuova migration successiva a `20261129180654_auth_and_roles.sql`, nuovi test SQL e aggiornamento dei tipi generati in `lib/supabase/database.types.ts`, inclusa la relazione posts/profiles.
- Nuove utility `lib/media/compress-image.ts` e `lib/opengraph.ts`, query feed tipizzate e Server Actions per post e cleanup.
- Componenti `PostComposer`, `PostCard`, `FeedList`, aggiornamento di `app/page.tsx` e nuova pagina `app/admin/cleanup/page.tsx`.
- Riutilizzo di `getCurrentProfile`, `requireAdmin`, client Supabase browser/cookie-based e client admin server-only dopo autorizzazione esplicita.
- Canvas API nativa per la compressione; eventuali dipendenze minime per parser HTML e trasporto HTTP con DNS vincolato saranno motivate nel design.
- Documentare la nuova migration e le verifiche nel README: l'attuale `db:migrate` esegue soltanto la migration auth iniziale e non deve essere riutilizzato alla cieca per il nuovo schema.
- Nessun servizio media esterno: viene scelta l'alternativa Supabase Storage gia prevista dal progetto. Nessuna applicazione di migration o modifica del codice durante questa proposta.
