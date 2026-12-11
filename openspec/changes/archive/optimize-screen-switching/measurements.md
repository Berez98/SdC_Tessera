# Misure — optimize-screen-switching

Valori misurati sul build di produzione locale (`npm run build` e `next start` su `127.0.0.1:3100`) con Chromium headless 1280×800 e un membro temporaneo con avatar, 4 post (uno con immagine) e un sondaggio a due opzioni. Le richieste a Supabase partono dal server: sono state contate con un tracciamento temporaneo dei processi Node (canale `undici:request:create` e richieste HTTP in ingresso), non dal pannello di rete del browser. Da riprendere nella descrizione della pull request.

## Prima dei cambiamenti (2026-12-08)

Ogni round trip verso Supabase costa 100–190 ms da questa macchina.

| Scheda | Passi sequenziali a Supabase | Passi | Risposta del server | Clic → contenuto |
| --- | --- | --- | --- | --- |
| `/` | user (proxy) → user (pagina) → profiles → feed_items → posts → sign post-images ∥ sign avatars → sign avatars (header) | 7 | 873–1065 ms | 937 / 1147 ms |
| `/polls` | user (proxy) → user (pagina) → profiles → polls (finalizzazione) → feed_items → polls (dettagli) → poll_options ∥ poll_votes → sign avatars → sign avatars (header) | 9 | 1016–1724 ms | 1115 / 1817 ms |
| `/calendar` | user (proxy) → user (pagina) → profiles → polls (finalizzazione) → calendar_events → calendar_event_voters → sign avatars → sign avatars (header) | 8 | 854–1032 ms | 923 / 1116 ms |

Caricamenti hard (apertura indirizzo → contenuto): `/polls` 1603 ms, `/calendar` 1118 ms, `/` 1242 ms.

Osservazioni:

- La deduplicazione automatica delle `fetch` GET di Next.js è già attiva: il secondo `getCurrentProfile()` dentro `getFeedPage` non produce richieste. Per un membro senza contenuti i passi sono 4 (`/`), 5 (`/polls`) e 6 (`/calendar`).
- Ogni caricamento di pagina genera 6 richieste RSC di prefetch (due per ciascun link `/`, `/polls`, `/calendar`, `/u/<username>`), ciascuna con una verifica `getUser()` nel proxy: chiamate Auth aggiuntive, fuori dall'attesa percepita.
- Il primo passaggio a `/calendar` scarica un chunk JavaScript dopo la risposta del server.
- Nessun riscontro visivo tra il clic e la risposta del server (0,9–1,8 s in locale).

## Dopo i cambiamenti (2026-12-08)

Misura ripetuta sul build di produzione locale (`127.0.0.1:3100`) con Chromium headless 1280×800 e un membro temporaneo con avatar, 4 post (uno con immagine) e un sondaggio a due opzioni (due passaggi completi `/` → `/polls` → `/calendar` → `/`).

| Scheda | Passi sequenziali a Supabase (navigazione soft) | Passi (prima → dopo) | Risposta del server | Clic → scheletro | Clic → contenuto |
| --- | --- | --- | --- | --- | --- |
| `/` | user (proxy) → user (pagina) → profiles → feed_items → posts → sign post-images ∥ sign avatars | 7 → 6 | 494–961 ms | 37–63 ms | 983 / 1445 ms |
| `/polls` | user (proxy) → user (pagina) → profiles → polls (finalizzazione) ∥ feed_items → polls (dettagli) → poll_options ∥ poll_votes → sign avatars | 9 → 7 | 583–641 ms | 43–66 ms | 870 / 929 ms |
| `/calendar` | user (proxy) → user (pagina) → profiles → polls (finalizzazione) ∥ calendar_events → calendar_event_voters | 8 → 5 (6 con avatar votanti) | 367–458 ms | 43–47 ms | 886 / 901 ms |

Caricamenti hard (apertura indirizzo → contenuto): `/polls` 934 ms, `/calendar` 645 ms, `/` 861 ms.

Osservazioni verificate dal tracciamento server-side:

- **Identità e profilo una volta per caricamento**: su ogni caricamento hard (`/` , `/polls`, `/calendar`) e su ogni navigazione soft compaiono una sola verifica `user` per il rendering (oltre a quella di `proxy.ts`) e una sola lettura di `profiles` (`profileCount: 1`).
- **Firma dell'avatar non bloccante**: nei caricamenti hard `sign avatars` per l'header (`ViewerAvatar` in `<Suspense>`) parte in parallelo alle prime query della pagina (`feed_items` / `calendar_events` / `finalizeDueEventPolls`); nelle navigazioni soft la shell condivisa resta montata e non ri-firma l'avatar dell'header.
- **Finalizzazione in parallelo**: su `/polls` la finalizzazione (`polls`) parte in parallelo a `feed_items`, e i dettagli dei sondaggi seguono dopo; su `/calendar` la finalizzazione parte in parallelo a `calendar_events` e il mese viene letto una sola volta quando `processed === 0`.
- **Prefetch sicuro**: da `/` i 6 prefetch RSC (`next-router-prefetch` verso `/polls`, `/calendar` e `/u/<username>`) eseguono solo `getUser()` nel proxy e **nessuna** lettura di `profiles`, `feed_items`, `polls`, `calendar_events` o `storage` (né `AppLayout` né la pagina di destinazione vengono eseguiti).
- **Riscontro immediato**: lo scheletro compare entro `37–66 ms` dal clic (anche nei test `test:navigation-ui` con ritardo artificiale di `1500 ms`, compare entro `38–76 ms`).
