# Design

## Context

Per le motivazioni vedere `proposal.md`; per i requisiti osservabili vedere `specs/*/spec.md`. Qui solo lo stato attuale e i vincoli che determinano l'approccio.

**Pagina profilo.** `/u/[username]` è un Server Component asincrono (`app/(app)/u/[username]/page.tsx`, `force-dynamic`). Chiama `getCurrentProfile()` e `getProfileByUsername()` e rende un `<section aria-labelledby="profile-heading">` con: banner decorativo `theme.banner` (`aria-hidden`), `Avatar` `lg` che sopravanza il banner, pulsante contestuale, `h1` con `display_name`, `@username`, bio, `<dl>` con data di iscrizione e numero di post. Sotto sta `FeedList`. `joinDate` è una funzione locale alla pagina.

**Dati.** `Profile = Omit<Tables<"profiles">, "role"> & { role: Role }`; `getProfileByUsername` usa `select("*")` e restituisce `{ profile, avatarUrl, postCount, firstPage, pageError }`. Su `public.profiles` agiscono:
- il trigger `BEFORE UPDATE` `profiles_protect_fields` → `public.protect_profile_fields()` (`SECURITY INVOKER`, `search_path = public`): `id` e `created_at` immutabili per tutti, `role` e `username` modificabili solo dagli admin per i ruoli client, `updated_at` impostato dal server;
- la policy `profiles_update_owner_or_admin` (proprietario o admin);
- i `CHECK` nominati `profiles_bio_length`, `profiles_theme_color_valid`, `profiles_avatar_path_relative`.

`display_name` è il nome usato ovunque fuori dal profilo: header e menu, card di feed e sondaggi, votanti del calendario, testo delle notifiche push (`authorName` in `app/actions/posts.ts`, `polls.ts`).

**Scritture.** `updateOwnProfile` e `updateUserProfileAsAdmin` rileggono sessione e ruolo, validano in `lib/profile/validation.ts`, usano il client cookie di chi richiede in modalità `read-write` e mai la chiave `service_role`; `23514` e `42501` del database diventano il messaggio "I dati inviati non sono validi.". I form `ProfileSettingsForm` e `AdminUserEditForm` sono client component con errori per campo tipizzati in `ProfileField`.

**Temi e token.** `PROFILE_THEME_CLASSES` ha esattamente cinque chiavi per tema (`banner`, `avatarRing`, `badge`, `button`, `swatch`) e `lib/profile-themes.test.ts` fissa insieme di chiavi e forma delle classi. Il gradiente `amber` parte da `amber-400`: il bianco sopra non ha contrasto sufficiente e l'ink scuro non ce l'ha sopra gli altri cinque, quindi nessun testo può stare sulla fascia. Classi di base: `card`, `button`, `field`, `bg-surface`, `text-ink`, `border-border-subtle`, con variante `dark:`.

**Simbolo del gruppo.** `/icons/logo.png` (256 px, generato da `Logo.jpeg`, fondo bianco) è già usato in `site-header.tsx` e in `login/page.tsx`; il nome «Riprendiamoci» è un letterale in `site-header.tsx`.

**QR.** Non esiste alcuna libreria QR nelle dipendenze. `qrcode-generator` 2.0.4 è MIT, senza dipendenze, con tipi propri ed esportazione ESM (`export default qrcode`): API `qrcode(typeNumber, errorCorrectionLevel)`, `addData(data, mode)`, `make()`, `getModuleCount()`, `isDark(row, col)`. Verificato in Node su entrambi i build: la funzione predefinita `qrcode.stringToBytes` comprime ogni unità UTF-16 in un byte e viene consultata da `addData`, quindi i caratteri non ASCII verrebbero troncati a meno di sostituirla, come la documentazione suggerisce. `jsqr` 1.4.0 (Apache-2.0, senza dipendenze) decodifica pixel grezzi ed è adatto ai soli test.

**Vincoli di progetto** (`openspec/project.md`, `README.md`): budget 0€; RLS esplicita e schema versionato in `supabase/migrations/`; azioni admin che riverificano sessione e ruolo sul server; 320 CSS pixel senza overflow e contrasto in Light e Dark mode; log senza contenuti o segreti; tipi rigenerati con `npm run db:types` dopo ogni modifica allo schema; migration applicate a mano dal SQL Editor su un progetto di sviluppo; test con il runner Node (mock di modulo, import con estensione esplicita) e script Playwright sul server locale di produzione.

## Goals / Non-Goals

**Goals:**
- Sostituire l'intestazione con una tessera che mantiene tutti i dati già presenti, il pulsante contestuale e il comportamento della pagina.
- Regole di nome, cognome e contenuto QR applicate a tre livelli: form, validazione dell'azione, database (`CHECK` e trigger).
- QR generato sul server, senza JavaScript client aggiuntivo, leggibile dagli scanner e accessibile.
- Nessuna nuova tabella, bucket, policy o variabile d'ambiente.

**Non-Goals:**
- Interpretare il contenuto QR (link di verifica, pagina di destinazione, shortcode).
- Derivare `display_name` da Nome e Cognome o viceversa; toccare il nome dell'autore in feed, sondaggi e calendario.
- Anteprima live del QR nei form; anteprima della tessera nelle impostazioni; stampa ed export.
- Forma a proporzioni fisse da carta di identità: a 320 CSS pixel non contiene bio e QR insieme.

## Decisions

### 1. Tre colonne nullable su `profiles`
- **Scelta**: la migration `20261211120000_profile_membership_card.sql` aggiunge `first_name`, `last_name` e `qr_content` a `public.profiles`, tutte `text` nullable e senza default, con tre `CHECK`:
  ```sql
  ALTER TABLE public.profiles
    ADD COLUMN first_name text,
    ADD COLUMN last_name text,
    ADD COLUMN qr_content text,
    ADD CONSTRAINT profiles_first_name_valid CHECK (
      first_name IS NULL OR char_length(btrim(first_name)) BETWEEN 1 AND 60
    ),
    ADD CONSTRAINT profiles_last_name_valid CHECK (
      last_name IS NULL OR char_length(btrim(last_name)) BETWEEN 1 AND 60
    ),
    ADD CONSTRAINT profiles_qr_content_valid CHECK (
      qr_content IS NULL OR (
        qr_content = btrim(qr_content)
        AND qr_content <> ''
        AND char_length(qr_content) <= 200
        AND qr_content !~ ('[' || chr(1) || '-' || chr(31) || chr(127) || ']')
      )
    );
  ```
  Chiude con `NOTIFY pgrst, 'reload schema'`, come le migration di sondaggi, notifiche e calendario, perché PostgREST deve rileggere le colonne.
- **Perché colonne sul profilo**: sono lette nella stessa riga (`select("*")` continua a funzionare), non richiedono tabelle, grant o policy nuovi e restano coperte da RLS e trigger esistenti. `display_name` non cambia: è il nome di feed, sondaggi, calendario e push, e ricavarlo dai nuovi campi toccherebbe le specifiche di `mixed-feed`, `group-polls` e `calendar-events` oltre ai dati già presenti.
- **Limiti**: 60 caratteri per Nome e Cognome (i nomi composti stanno ampiamente); 200 caratteri per il contenuto QR, contato in code point come la bio (`Array.from` in TypeScript, `char_length` in PostgreSQL). La capacità di un QR si misura in byte: a correzione d'errore `M`, 200 caratteri ASCII danno la versione 10 (57×57 moduli) e 200 caratteri a tre byte la versione 19 (93×93), densità ancora inquadrabili da uno schermo. Il caso estremo di 200 caratteri a quattro byte resta comunque entro la versione 40, quindi ogni contenuto accettato è codificabile.
- **Perché una sola riga e nessun carattere di controllo**: un QR multilinea (per esempio una vCard) richiederebbe normalizzazione dei fine riga e un controllo multilinea; il caso d'uso della tessera è un codice o un link. L'intervallo `chr(1)–chr(31)` più `DEL` è indipendente dal locale, a differenza di `[[:cntrl:]]`.
- **Alternative**: colonna JSON per i dati anagrafici (nessun `CHECK` possibile, tipi meno netti); tabella `profile_cards` separata (RLS, grant e join nuovi per tre colonne); campi calcolati da `display_name` (inaffidabile con nomi composti).

### 2. Trigger esteso con `CREATE OR REPLACE`
- **Scelta**: `public.protect_profile_fields()` viene sostituita con `CREATE OR REPLACE FUNCTION`, stesso corpo odierno più un ramo nel blocco riservato ai ruoli client non admin:
  ```sql
  IF NEW.qr_content IS DISTINCT FROM OLD.qr_content THEN
    RAISE EXCEPTION 'Only administrators can change the card QR content'
      USING ERRCODE = '42501';
  END IF;
  ```
  Il trigger `profiles_protect_fields` resta collegato alla stessa funzione e non viene ricreato; `REVOKE … FROM PUBLIC, anon` e `GRANT EXECUTE … TO authenticated, service_role` vengono ridichiarati. `first_name` e `last_name` restano modificabili dal proprietario come `display_name` e `bio`.
- **Perché**: una sola funzione, una sola policy d'aggiornamento e lo stesso errore `42501` già tradotto dalle Actions. Un non admin che lascia `qr_content` invariato passa, come già avviene per `username` e `role`, quindi `updateOwnProfile` e `updateNotificationPreferences` non cambiano il proprio modo di scrivere.
- **Alternative**: secondo trigger dedicato al QR (due funzioni da mantenere e due errori); privilegio di colonna `REVOKE UPDATE (qr_content)` (sopperito dal trigger e non verificabile dai test SQL esistenti).

### 3. Validazione condivisa in `lib/profile/validation.ts`
- **Scelta**: due lettori nuovi usati da entrambe le azioni.

  | Campo | Regola | Chi lo invia |
  | --- | --- | --- |
  | `firstName`, `lastName` | assente, `null` o stringa vuota dopo trim → `null`; al massimo 60 code point dopo trim; altro tipo → errore sul campo | membro e admin |
  | `qrContent` | assente, `null` o vuoto dopo trim → `null`; al massimo 200 code point; nessun carattere `U+0000–U+001F` e `U+007F`; altro tipo → errore sul campo | solo admin |

  `ProfileField` guadagna `firstName`, `lastName` e `qrContent`; `UpdateOwnProfileInput` guadagna i due nomi, `AdminProfileUpdateInput` anche `qrContent`.
- **Azioni**: `updateOwnProfile` scrive `first_name` e `last_name` e non include mai `qr_content` nell'aggiornamento: un `qrContent` inviato da un membro viene ignorato. `updateUserProfileAsAdmin` include anche `qr_content`. Mancanza e valore vuoto sono equivalenti (azzera), come per `bio`.
- **Perché non fidarsi solo del form**: `maxLength` conta unità UTF-16 e il form non è una barriera; validazione, `CHECK` e trigger ripetono la stessa regola con lo stesso esito.

### 4. QR generato sul server con `qrcode-generator`
- **Scelta**: nuovo modulo puro `lib/profile/qr-code.ts`, unico punto che importa la libreria:
  ```ts
  import qrcode from "qrcode-generator";

  // Il valore predefinito tronca ogni unita UTF-16 a un byte: codifica UTF-8.
  qrcode.stringToBytes = (value) => Array.from(new TextEncoder().encode(value));

  export function buildQrMatrix(content: string) {
    const qr = qrcode(0, "M");      // versione automatica, correzione d'errore M
    qr.addData(content, "Byte");
    qr.make();
    return { moduleCount: qr.getModuleCount(), isDark: (row, col) => qr.isDark(row, col) };
  }
  ```
  `stringToBytes` viene sostituito una sola volta al caricamento del modulo perché il valore predefinito troncherebbe i caratteri non ASCII. Il rendering è un `<svg>` React costruito dalla matrice: il `viewBox` va da `-4 -4` a `n + 4` (lato `n + 8`, dove `n` è il numero di moduli), così la zona di quiete di quattro moduli scala con il codice; contiene un rettangolo bianco di fondo e un unico `<path fill="#000000">` che unisce in rettangoli le corse orizzontali di moduli scuri, con `shape-rendering="crispEdges"`. La generazione costa frazioni di millisecondo e avviene a ogni rendering: nessuna cache, nessun file o riga da conservare.
- **Alternative**: `qrcode` (quattro dipendenze transitive, tipi separate, SVG restituito come stringa da iniettare con `dangerouslySetInnerHTML`); `createSvgTag()` della stessa libreria (stessa iniezione di stringa, un `<path>` per modulo); canvas nel browser (JavaScript client e salto di layout); servizio esterno di immagini QR (invia dati dei membri a un terzo e aggiunge una dipendenza di rete); encoder scritto in casa (sproporzionato).

### 5. `MembershipCard` e regola del nome
- **Scelta**: `app/components/membership-card.tsx` è un Server Component sincrono con prop `profile`, `avatarUrl`, `postCount` e uno slot `action: ReactNode` per il pulsante contestuale. La pagina gli passa i dati e mantiene guard, `redirect`, `notFound()` e `FeedList`; `joinDate` si sposta nel componente. Struttura, dall'alto verso il basso e con la larghezza mobile come riferimento:
  1. **striscia di identità** su `bg-surface` con bordo inferiore: logo in una tessera bianca arrotondata (il PNG ha fondo bianco), nome del gruppo in `text-ink font-bold`, badge `Admin` a destra;
  2. **fascia** decorativa `aria-hidden` con `theme.banner`, alta quanto l'attuale banner, con l'avatar che la sopravanza;
  3. **nome**: `h1#profile-heading`; con Nome e Cognome valorizzati mostra due colonne «Nome» e «Cognome» (etichetta in maiuscoletto `text-ink-muted`, valore in grassetto) e usa `aria-labelledby` sui due valori, così il titolo accessibile è «<nome> <cognome>»; altrimenti mostra il nome visualizzato come oggi; sotto `@username`;
  4. **bio**, se presente;
  5. **riga finale** `flex-wrap` con data di iscrizione e numero di post a sinistra e, se c'è il contenuto QR, la tessera bianca del QR a destra (`h-28 w-28`, `sm:h-32 sm:w-32`), che va a capo quando non entra.
- **Perché nessun testo sulla fascia**: nessun colore di testo ha contrasto su tutti e sei i gradienti in entrambi i temi (vedi Context); tenere logo e nome sulla superficie lascia `PROFILE_THEME_CLASSES` invariata.
- **Regola del nome** (`lib/profile/card-name.ts`, `getCardName(profile)`): le etichette compaiono solo quando entrambi i campi hanno almeno un carattere non bianco; altrimenti vince il nome visualizzato. Mescolare un campo dedicato con il nome visualizzato produce etichette sbagliate («Nome: Mario Rossi», «Cognome: Rossi»); lo stato con un solo campo compilato è transitorio perché nei form i due campi sono affiancati, con un suggerimento che li riguarda entrambi.
- **QR e accessibilità**: `<svg role="img" aria-label="QR code della tessera">` con il percorso in `aria-hidden`, seguito da `<span class="sr-only">Contenuto: …</span>`. Il contenuto entra nel markup soltanto come nodo di testo React (quindi escapato), mai in un `href`, in un attributo o in HTML grezzo. Il QR è nero su bianco in ogni tema perché la sua leggibilità dipende dal contrasto, non dall'estetica.
- **Alternative**: client component (JavaScript inutile); rotta separata `/u/[username]/tessera` (la richiesta è che la pagina del profilo sembri una tessera); proporzione fissa ID-1 85,6×54 mm (a 320 CSS pixel lascia circa 288×181 px, insufficienti per bio e QR).

### 6. Form
- **`ProfileSettingsForm`**: dopo «Nome visualizzato» i campi facoltativi «Nome» e «Cognome» (`autoComplete` `given-name` e `family-name`, `maxLength={60}`) con suggerimento «Se compili entrambi, sulla tessera compaiono al posto del nome visualizzato.»; invia `firstName` e `lastName`.
- **`AdminUserEditForm`**: stessi due campi più «Contenuto QR della tessera» (`maxLength={200}`, contatore su 200) con suggerimento «Chi apre la tessera puo leggere questo contenuto scansionando il QR. Lascia vuoto per non mostrare il QR.»; invia anche `qrContent`. Nessun campo QR nel form del membro.
- **Nessuna anteprima live**: richiederebbe la libreria nel bundle client. Dopo il salvataggio l'admin apre il profilo dall'elenco utenti, come già fa per l'avatar.

### 7. Come si verifica
- **SQL** (`supabase/tests/profile_membership_card.sql`, `BEGIN … ROLLBACK` e helper `pg_temp` come in `user_profiles.sql`): colonne e vincoli presenti; tre colonne `NULL` sui profili esistenti; 60 e 200 caratteri accettati, 61 e 201 rifiutati con `23514`; nome di soli spazi, contenuto QR vuoto e contenuto con `chr(10)` rifiutati; da `authenticated` non admin il cambio di `qr_content` fallisce con `42501` scartando l'intero `UPDATE`, mentre il cambio di nome e cognome con `qr_content` invariato passa; l'admin imposta e rimuove `qr_content`; SQL Editor e `service_role` liberi; `protect_profile_fields()` ancora `SECURITY INVOKER` con `search_path = public` e trigger ancora collegato. Rieseguire tutti i test SQL esistenti.
- **REST** (`scripts/supabase-profile-rls.mjs`, `npm run test:profile-rls`): la stessa matrice con token reali — `PATCH` del membro con `qr_content` negato e non persistito, nomi del membro persistiti, `qr_content` impostato e rimosso dall'admin su un profilo altrui, nome di 61 caratteri respinto con errore client.
- **Unitari** (voci aggiunte a `test:profile`): `lib/profile/validation.test.ts` (limiti e casi dei tre campi); `lib/profile/qr-code.test.ts` («HELLO WORLD» → 21 moduli con i tre quadrati di ritrovamento, 14 volte «é» → 29 moduli perché in UTF-8 sono 28 byte mentre con la codifica predefinita a byte singolo risulterebbero 21; 200 caratteri ASCII → 57 moduli; numero di corsa unite nel percorso); `lib/profile/card-name.test.ts` (entrambi, nessuno, uno solo, stringhe di spazi).
- **Actions** (`app/actions/profile.test.ts`, `app/actions/admin-profile.test.ts`): payload di aggiornamento con i nuovi campi, `qr_content` assente dall'aggiornamento del membro anche quando l'input lo contiene, errori sui campi.
- **Rendering** (`app/pages.test.ts`): `MembershipCard` resa da sola (logo, nome del gruppo, etichette o ripiego, QR presente o assente, testo nascosto del contenuto, nessun `<a>` per il contenuto) e dentro la pagina. I due form sono sostituiti da stub in questo file, quindi i loro campi si verificano solo end-to-end.
- **End-to-end** (`scripts/profile-ui.mjs`, `npm run test:profile-ui`): `/settings/profile` mostra Nome e Cognome precompilati e nessun campo QR; l'admin compila Nome, Cognome e contenuto QR dalla pagina Modifica utente; un altro membro vede etichette, titolo e QR; lo screenshot dell'elemento QR in un contesto a 320 CSS pixel con `deviceScaleFactor: 3`, decodificato con `jsqr` caricato nella pagina, restituisce esattamente il contenuto, caratteri accentati compresi, in Light e in Dark mode; svuotando il campo il QR sparisce; nessun overflow.

## Risks / Trade-offs

- [Contenuti vicini al limite danno QR densi] → il limite di 200 caratteri mantiene il caso ASCII alla versione 10 (a 320 CSS pixel e DPR 3 circa 5 pixel dispositivo per modulo); su schermi a un pixel per punto i contenuti molto lunghi restano difficili da inquadrare, quindi il suggerimento nel form admin invita a contenuti brevi e il test UI copre un contenuto di 100 caratteri.
- [`shape-rendering="crispEdges"` con moduli di dimensione frazionaria] → i moduli cadono su pixel interi di dimensione alternata; la decodifica reale nel test UI è il giudice: se fallisse si passa al rendering antialias, senza toccare specifiche né compiti.
- [Modifica di una funzione trigger condivisa] → `CREATE OR REPLACE` sullo stesso corpo con un solo ramo in più; i test SQL e REST esistenti di `user_profiles` e `supabase-profile-rls.mjs` vengono rieseguiti per dimostrare che `username`, `role`, `id` e `created_at` si comportano come prima.
- [I tipi rigenerati cambiano `Profile`] → ogni fixture tipizzata come `Profile` o `ProfileResult` deve ricevere i tre campi: `npm run typecheck` le elenca tutte (verosimilmente `app/pages.test.ts`, `app/actions/*.test.ts`, `lib/*/queries.test.ts`); i test a runtime non dipendono dai tipi.
- [Dati parziali nome/cognome] → con un solo campo compilato la tessera mostra il nome visualizzato; il suggerimento nei form spiega la regola.
- [Il contenuto QR è leggibile da ogni autenticato che apre il profilo] → è il comportamento voluto (il QR è sulla tessera); il suggerimento nel form admin avverte, il contenuto non entra mai nei log e nessun campo QR è esposto al membro.
- [`qrcode.stringToBytes` è uno stato globale del modulo] → impostato una sola volta in `lib/profile/qr-code.ts`, unico import della libreria; il test dei 29 moduli per 14 volte «é» dimostra la codifica UTF-8 e farebbe fallire una regressione a byte singolo (21 moduli).
- [`jsqr` è una dipendenza dei soli test] → resta in `devDependencies`, caricata via `page.addScriptTag` dal percorso `node_modules/jsqr/dist/jsQR.js`; nessun effetto sul bundle.
- [Applicazione manuale della migration] → la nuova app con lo schema vecchio fallisce salvando i campi nuovi con l'errore generico del database; la migration deve precedere il deploy (vedi Migration Plan).

## Migration Plan

1. Sul progetto Supabase di sviluppo: applicare la migration dal SQL Editor come `postgres`, eseguire integralmente `supabase/tests/profile_membership_card.sql` e rieseguire gli altri test SQL, rigenerare i tipi con `npm run db:types`.
2. Applicare in un unico commit, nell'ordine: dipendenze, migration e test SQL, validazione e Actions, moduli QR e nome, componente e pagina, form, test, README.
3. Verificare con `npm run typecheck`, `npm run build` e i test senza accesso a Supabase (`npm run test:profile`, `test:actions`, `test:pages`, `test:feed`, `test:polls`, `test:calendar`, `test:push`), poi sul server locale di produzione `npm run test:profile-rls` e `npm run test:profile-ui`.
4. Deploy: rilascio ordinario su Vercel, senza variabili d'ambiente. La migration può precedere il deploy perché l'app precedente ignora le colonne nuove e non le scrive. Rollback: revert del commit; lo schema resta com'è, perché il trigger nuovo è innocuo per il codice precedente.
