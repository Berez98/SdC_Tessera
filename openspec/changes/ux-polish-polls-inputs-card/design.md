# Design

## Context

Per le motivazioni si rimanda a `proposal.md`; per i requisiti osservabili ai file `specs/*/spec.md`. Qui sono riepilogati stato attuale e vincoli tecnici degli ambiti interessati:

1. **Votazione in `PollCard`** (`app/components/poll-card.tsx`):
   - Attualmente `PollCard` usa un booleano `busy` + `busyRef` condiviso tra voto, chiusura/riapertura, risoluzione pareggio ed eliminazione.
   - Nel voto a scelta singola, i pulsanti delle opzioni hanno `disabled={busy}` e `disabled:opacity-60`, ma nessuna indicazione visiva o testuale che il voto sia in corso di invio.
   - Nel voto a scelta multipla, il pulsante `"Salva voto"` / `"Ritira voto"` non cambia testo né mostra uno spinner durante `busy`.
   - I test in `scripts/polls-ui.mjs` e `app/pages.test.ts` individuano i bottoni tramite il loro nome accessibile (es. `card.getByRole("button", { name: "Trattoria" })`).

2. **Campi testuali descrittivi, QR multilinea e `MarkdownEditor`**:
   - I campi descrittivi usano `<textarea className="field min-h-... resize-y">` in `app/components/profile-settings-form.tsx` (`#settings-bio`), `app/components/admin-user-edit-form.tsx` (`#admin-edit-bio`), `app/components/poll-composer.tsx` (`#poll-question`, `#poll-description`), `app/components/poll-edit-form.tsx` (`#poll-edit-question`, `#poll-edit-description`), `app/components/calendar-event-form.tsx` (`#calendar-event-description`), `app/components/post-composer.tsx` (`#post-content`) e `app/components/post-card.tsx` (`#edit-content-${post.id}`).
   - Il campo `#admin-edit-qr-content` in `app/components/admin-user-edit-form.tsx` è un `<input className="field" maxLength={200}>`: su 320px o con testi lunghi tronca orizzontalmente e non permette ritorni a capo (`\n`). Lato server (`readQrContent` in `lib/profile/validation.ts`) e database (`profiles_qr_content_valid` in `supabase/migrations/20261211120000_profile_membership_card.sql`), il contenuto QR oggi blocca `chr(10)` (`\n`).
   - La generazione QR in `lib/profile/qr-code.ts` usa già `new TextEncoder().encode(value)` in modalità `"Byte"` di `qrcode-generator`, che codifica nativamente i byte UTF-8 compreso `\n` (`0x0A`) senza richiedere modifiche all'encoder.
   - In `app/components/composer-tabs.tsx`, `PostComposer` e `PollComposer` sono montati dentro `<div hidden={!expanded}>`: al mount iniziale `scrollHeight` può essere `0` mentre il contenitore è nascosto (`display: none`).
   - `components/notes/MarkdownEditor.tsx` usa una `<textarea>` dedicata con `rows={14}` e `min-h-[18rem]` affiancata all'anteprima `max-h-[34rem] overflow-y-auto`: deve restare esplicitamente non dinamico.

3. **Tessera profilo `MembershipCard`** (`app/components/membership-card.tsx`):
   - È un Server Component sincrono reso in `app/(app)/u/[username]/page.tsx` dentro `AppShell` (`max-w-3xl`).
   - Attualmente mostra: intestazione con `/icons/logo.png` e `Riprendiamoci`, banner alto `h-24 sm:h-28 ${theme.banner}`, `Avatar` `lg` sovrapposto con `-mt-12`, nome/cognome o `display_name`, `@username`, `bio`, e infine una riga inferiore (`border-t`) con `<dl>` (`Membro dal`, `Post`) a sinistra e il QR code a destra (`h-28 w-28 sm:h-32 sm:w-32`), causando una fascia vuota sopra il QR quando la bio è breve e facendo sembrare il QR un allegato in fondo invece che parte della tessera.
   - `lib/profile-themes.ts` espone `PROFILE_THEME_CLASSES` (`banner`, `avatarRing`, `badge`, `button`, `swatch`). I test `scripts/profile-ui.mjs` verificano la visibilità di `.from-rose-500` (usata in `theme.banner`), il testo `Contenuto: ...`, `aria-label="QR code della tessera"`, nessun `<a>` per il contenuto QR e la decodifica `jsQR` a 320 CSS pixel con `deviceScaleFactor: 3` in Light e Dark mode senza overflow orizzontale.

## Goals / Non-Goals

**Goals:**
- Rendere evidente, accessibile e non invasivo lo stato di caricamento durante l'invio del voto nei sondaggi, disabilitando tutti i controlli della card per evitare doppie sottomissioni o azioni concorrenti.
- Introdurre un componente condiviso `AutoResizeTextarea` cross-browser (incluso iOS Safari 16.4+) che si adatti in crescita e riduzione al contenuto, al reveal da contenitori nascosti e ai cambi di larghezza fino a 320 CSS pixel, e adottarlo su tutti i campi descrittivi incluso `qrContent`.
- Consentire contenuti QR multilinea reali (`\n`) su database (`profiles_qr_content_valid`), validazione server (`readQrContent`) e form admin (`#admin-edit-qr-content`), preservando il blocco degli altri caratteri di controllo e il limite di 200 caratteri.
- Ridisegnare `MembershipCard` come autentica tessera fedeltà compatta, mantenendo intatti accessibilità, contrasto Light/Dark, temi colore, regole nome/cognome, leggibilità QR e zero overflow a 320px.

**Non-Goals:**
- Nuove tabelle, colonne, policy RLS o modifiche al trigger `protect_profile_fields` (si aggiorna il solo vincolo `profiles_qr_content_valid`).
- Introduzione di nuove dipendenze npm o utilizzo di CSS sperimentali non supportati uniformemente (es. affidarsi solo a `field-sizing: content`).
- Modifiche a `components/notes/MarkdownEditor.tsx`, anteprima live del QR in modifica utente o esportazione/stampa della tessera.

## Decisions

### 1. Stato di caricamento granulare e blocco controlli in `PollCard`
- **Scelta**: affianchiamo allo stato `busy` esistente uno stato più descrittivo in `app/components/poll-card.tsx`:
  - `pendingAction`: `"idle" | "voting" | "closing" | "resolving_tie" | "deleting"`
  - `pendingOptionId`: `string | null` (l'opzione cliccata nella scelta singola)
  - `pendingVoteIntent`: `"save" | "withdraw" | null` (per distinguere registrazione e ritiro sia nella scelta singola sia nella scelta multipla)
  - `busy` resta derivato come `pendingAction !== "idle"`, mantenendo `disabled={busy}` su tutti i pulsanti di voto, sul pulsante di salvataggio multi-scelta, sui radio/conferma spareggio, su `ActionMenu` e su `ConfirmDialog`.
- **Feedback visivo e accessibile**:
  - Sui pulsanti opzione a scelta singola e sul pulsante di salvataggio multi-scelta aggiungiamo `disabled:cursor-wait` quando `pendingAction === "voting"`.
  - Nella **scelta singola**: sull'opzione premuta (`pendingAction === "voting" && pendingOptionId === option.id`), al posto della spunta o sul lato destro compare `<Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent" aria-hidden="true" />`. L'icona ha `aria-hidden="true"` così il nome accessibile del pulsante resta invariato (es. `"Trattoria"`). Inoltre, nella riga di stato con `role="status"` e `aria-live="polite"`, quando `pendingAction === "voting"` viene mostrato un indicatore discreto con mini spinner e testo `"Registrazione voto..."` oppure `"Rimozione voto..."` (che viene poi sostituito da `"Voto registrato."` / `"Voto ritirato."` o dall'eventuale errore).
  - Nella **scelta multipla**: il pulsante principale di invio (`"Salva voto"` / `"Ritira voto"`) mostra `<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />` e testo `"Salvataggio..."` (o `"Rimozione..."`) mentre `pendingAction === "voting"`.
- **Perché questa soluzione**: evita overlay invadenti sull'intera card o salti di layout; mantiene stabili i selettori accessibili delle opzioni nei test; comunica chiaramente sia visivamente (spinner inline + controlli disabilitati) sia agli screen reader (`aria-busy={busy}` + `role="status"`).
- **Alternative scartate**: overlay semi-trasparente sull'intera scheda (invasivo e poco coerente con la densità del feed); disabilitare solo l'opzione cliccata (lascerebbe cliccabili le altre opzioni o il menu azioni durante la richiesta).

### 2. Componente `AutoResizeTextarea` cross-browser e adozione selettiva
- **Scelta**: creare `app/components/auto-resize-textarea.tsx` come Client Component leggero che wrappa `<textarea>` inoltrando `ref`, prop standard di `TextareaHTMLAttributes<HTMLTextAreaElement>` e una prop opzionale `maxHeightPx?: number` (default `480`) oltre la quale attiva `overflow-y: auto` per evitare textarea infinite su testi molto lunghi, restando privo di scrollbar interna al di sotto. Non serve alcuna restrizione `singleLine`: tutti i campi descrittivi (incluso `#admin-edit-qr-content`) consentono di andare a capo liberamente con `Invio`.
- **Algoritmo di ridimensionamento**:
  - Una funzione `syncHeight()` legge l'elemento DOM, imposta temporaneamente `el.style.height = "auto"`, calcola la differenza di bordo verticale (`const borderY = el.offsetHeight - el.clientHeight`, poiché `.field` usa `box-sizing: border-box` con `border`), calcola `targetHeight = el.scrollHeight + borderY`, quindi applica `Math.min(targetHeight, maxHeightPx)` e commuta `el.style.overflowY` tra `"hidden"` e `"auto"`.
  - Se l'elemento è nascosto (es. `el.offsetParent === null`, dentro `<div hidden={!expanded}>` in `ComposerTabs`), `scrollHeight` è `0`: la funzione evita di sovrascrivere `height` con `0` in quello stato, e un `ResizeObserver` osserva la `<textarea>` così da rieseguire `syncHeight()` appena il contenitore diventa visibile (`width > 0`) o cambia larghezza (es. rotazione o ridimensionamento a 320px).
  - Un `useLayoutEffect` (con fallback sicuro al mount lato client) sincronizza l'altezza al primo render e a ogni cambio di `value` (inclusi reset a `""` dopo invio form o precompilazione in modifica).
- **Stile CSS**: i campi convertiti sostituiscono `resize-y` con `resize-none` mantenendo `.field` e una classe minima appropriata (`min-h-11` per `#admin-edit-qr-content` con `rows={1}`, `min-h-16` per domanda/descrizione sondaggi, `min-h-20` per descrizione evento, `min-h-24` per Bio e testo post).
- **Punti di adozione**:
  1. `app/components/profile-settings-form.tsx` (`#settings-bio`)
  2. `app/components/admin-user-edit-form.tsx` (`#admin-edit-bio` e `#admin-edit-qr-content` con `rows={1}`)
  3. `app/components/poll-composer.tsx` (`#poll-question` e `#poll-description`)
  4. `app/components/poll-edit-form.tsx` (`#poll-edit-question` e `#poll-edit-description`)
  5. `app/components/calendar-event-form.tsx` (`#calendar-event-description`)
  6. `app/components/post-composer.tsx` (`#post-content`)
  7. `app/components/post-card.tsx` (`#edit-content-${post.id}`)
- **Esclusione esplicita**: `components/notes/MarkdownEditor.tsx` non viene toccato.
- **Alternative scartate**: solo CSS `field-sizing: content` (supporto ancora parziale su Safari/iOS WebKit meno recenti rispetto al target iOS 16.4+); librerie terze come `react-textarea-autosize` (superfluo aggiungere dipendenze per ~50 righe di codice deterministico).

### 3. Restyling a tessera fedeltà della `MembershipCard`
- **Scelta**: mantenere `app/components/membership-card.tsx` come Server Component sincrono con la stessa firma props (`profile`, `avatarUrl`, `postCount`, `isOwner`, `viewerIsAdmin`) e lo stesso `svg` QR generato da `buildQrSvg` (sfondo `#ffffff`, moduli `#000000`, `viewBox` con zona di quiete di 4 moduli, `aria-label="QR code della tessera"`, testo `sr-only` `Contenuto: ...`), riorganizzando la gerarchia visiva per richiamare una vera tessera fedeltà / pass:
  1. **Fascia tema superiore sottile**: `<div aria-hidden="true" className={`h-2.5 sm:h-3 ${theme.banner}`} />` — dà l'accento cromatico del profilo in testa alla tessera senza rubare spazio verticale né mostrare un vuoto banner social, preservando le classi `theme.banner` (inclusa `.from-rose-500` verificata dai test UI).
  2. **Intestazione della tessera**: riga `flex items-center justify-between gap-3 border-b border-border-subtle bg-surface px-4 py-3 sm:px-6` con logo `/icons/logo.png`, nome gruppo `Riprendiamoci`, micro-etichetta discreta `Tessera` (`text-[11px] font-semibold uppercase tracking-wider text-ink-muted`) e, per gli admin, badge `Admin` (`theme.badge`).
  3. **Corpo principale a due zone (`px-4 py-5 sm:px-6 sm:py-6`)**:
     - Contenitore `flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6`.
     - **Sinistra — Identità del titolare** (`min-w-0 flex-1 space-y-3`):
       - Intestazione titolare (`flex flex-wrap items-center gap-3.5 sm:gap-4`): `<Avatar src={avatarUrl} name={profile.display_name} themeColor={profile.theme_color} size="lg" />` affiancato a `h1#profile-heading` (regola `getCardName`: etichette `Nome`/`Cognome` con `aria-labelledby="profile-first-name profile-last-name"`, oppure `display_name`) e `@${profile.username}`.
       - `profile.bio`, se valorizzata (`break-words whitespace-pre-wrap text-sm leading-relaxed text-ink sm:text-base`).
     - **Destra (su `sm+`) / Pass inferiore nel corpo (su `< sm`) — Zona QR dedicata**, resa **solo se `qr` è presente**:
       - Contenitore `flex shrink-0 flex-col items-center justify-center border-t border-dashed border-border-subtle pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6`.
       - Cornice bianca nitida `rounded-2xl border border-border-subtle bg-white p-2.5 shadow-xs` contenente `<svg className="h-32 w-32 sm:h-36 sm:w-36" ...>` + `<span className="sr-only">Contenuto: {profile.qr_content}</span>`.
       - Se `qr` è `null`, l'intero blocco viene omesso e l'identità occupa l'intera larghezza senza divisori o spazi vuoti.
  4. **Fascia inferiore compatta (footer della tessera)**:
     - `flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle bg-surface-muted/40 px-4 py-3 sm:px-6`.
     - A sinistra `<dl>` con `Membro dal` e `Post`; a destra l'azione contestuale (`Modifica profilo` / `Modifica utente` con `theme.button`) se `isOwner || viewerIsAdmin`.
- **Perché questa struttura**: separa nettamente l'intestazione del gruppo, il titolare + QR code (che su desktop formano il fronte orizzontale della tessera e su 320px mostrano il QR come blocco pass dedicato invece che relegato in un angolo della riga metadati) e la fascia di chiusura con i dati statistici e il pulsante di modifica.
- **Alternative scartate**: card a rapporto fisso `aspect-[1.586/1]` (a 320 CSS pixel non contiene insieme nome/cognome lunghi, bio da 300 caratteri e QR leggibile); spostare il pulsante di modifica sopra il banner o fuori dalla tessera (romperebbe l'unità compatta della sezione profilo).

### 4. Supporto multilinea per `qr_content` (migration SQL + validazione)
- **Scelta (database)**: nuova migration `supabase/migrations/20261212180000_multiline_qr_content.sql` che sostituisce il solo vincolo `profiles_qr_content_valid` su `public.profiles`:
  ```sql
  BEGIN;

  ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_qr_content_valid,
    ADD CONSTRAINT profiles_qr_content_valid CHECK (
      qr_content IS NULL OR (
        qr_content = btrim(qr_content, E' \t\n\r')
        AND qr_content <> ''
        AND char_length(qr_content) <= 200
        AND qr_content !~ ('[' || chr(1) || '-' || chr(9) || chr(11) || '-' || chr(31) || chr(127) || ']')
      )
    );

  NOTIFY pgrst, 'reload schema';

  COMMIT;
  ```
- **Perché `btrim(qr_content, E' \t\n\r')`**: in PostgreSQL `btrim(text)` a un solo argomento rimuove soltanto lo spazio `' '`, lasciando `\n` ai margini e creando disallineamento con `String.prototype.trim()` lato TypeScript (che rimuove spazi, tab e newline ai bordi). Specificando `E' \t\n\r'`, database e applicazione applicano la stessa semantica: gli a capo `\n` interni sono ammessi, mentre spazi/a capo iniziali o finali (e stringhe composte solo da spazi o `\n`) vengono rifiutati.
- **Scelta (validazione applicativa)**: in `lib/profile/validation.ts`:
  - `QR_CONTENT_CONTROL_PATTERN` diventa `/[\u0000-\u0009\u000B-\u001F\u007F]/` (ammette `\n` `U+000A`, continua a bloccare `U+0000–U+0009`, `U+000B–U+001F` incluso `\r`, e `U+007F`).
  - `readQrContent` normalizza i fine riga prima del trim: `const content = value.replace(/\r\n?/g, "\n").trim();`, quindi verifica `QR_CONTENT_CONTROL_PATTERN` e `Array.from(content).length <= 200`, con messaggio d'errore `"Il contenuto QR non puo contenere caratteri di controllo."`.
- **Encoder QR e UI**: `lib/profile/qr-code.ts` non richiede modifiche perché codifica già UTF-8 in modalità `"Byte"`; aggiungeremo copertura nei test unitari (`lib/profile/qr-code.test.ts`), nei test di validazione (`lib/profile/validation.test.ts`), nei test SQL/REST (`supabase/tests/profile_membership_card.sql`, `npm run test:profile-rls`) e nella decodifica reale multilinea con `jsQR` (`scripts/profile-ui.mjs`).
- **Alternative scartate**: salvare una versione escaped (`\\n`) in una colonna a riga singola (corromperebbe la lettura diretta da parte degli scanner QR standard, che si aspettano veri caratteri `LF`); disabilitare del tutto il filtro sui caratteri di controllo (lascerebbe entrare byte di controllo invisibili come NUL/TAB/ESC non voluti).

## Risks / Trade-offs

- **[Ridimensionamento dentro contenitori nascosti in `ComposerTabs`]** → Quando un composer è chiuso (`hidden={!expanded}`), `scrollHeight` è `0`. L'uso di `ResizeObserver` più guardia `el.offsetParent === null` (o `el.clientWidth === 0`) assicura che all'apertura del composer la textarea calcoli subito l'altezza esatta prima dell'interazione utente.
- **[`#admin-edit-qr-content` convertito da `<input>` a `<textarea>` multilinea]** → Gli utenti/test che usavano `getByLabel("Contenuto QR della tessera")` continuano a trovare il campo invariato tramite `id="admin-edit-qr-content"`. In un `<textarea>`, il tasto `Invio` inserisce `\n` invece di inviare il form (comportamento voluto dall'utente); per salvare si preme il pulsante `"Salva modifiche"`.
- **[Test `PollCard` su stato di caricamento]** → In ambiente locale le Server Actions possono rispondere in pochi millisecondi rendendo difficile osservare lo stato transitorio senza sincronizzazione nei test E2E. In `scripts/polls-ui.mjs` è possibile verificare il feedback di caricamento intercettando/ritardando brevemente la richiesta di voto (`page.route` sul POST della action) così da asserire in modo deterministico la disabilitazione dei bottoni e la presenza dello spinner/testo di stato prima che la risposta completi.
- **[Decodifica QR multilinea a 320px dopo il restyling della `MembershipCard`]** → Aumentare leggermente il formato del QR (`h-32 w-32 sm:h-36 sm:w-36`) migliora la tolleranza di inquadratura rispetto al precedente `h-28 w-28`; resta necessario verificare la decodifica reale di un contenuto multilinea (con `\n` e caratteri accentati) tramite `jsQR` in `scripts/profile-ui.mjs` in Light e Dark mode a 320px e il layout desktop (`1280x800`) senza overflow.

## Migration Plan

1. La migration `supabase/migrations/20261212180000_multiline_qr_content.sql` rilassa il solo vincolo `profiles_qr_content_valid`: ogni riga già presente nel database (che rispettava il vincolo più restrittivo precedente) soddisfa automaticamente il nuovo vincolo senza trasformazioni dati.
2. Applicare la migration sul progetto Supabase di sviluppo (`npm run db:migrate`), eseguire `supabase/tests/profile_membership_card.sql` e verificare `npm run test:profile-rls`.
3. Rilasciare la migration prima (o contestualmente) al deploy applicativo così che i primi salvataggi multilinea non vengano respinti dal DB; rollback immediato possibile sul solo codice UI (eventuali righe già salvate con `\n` andrebbero ripulite prima di ripristinare il vecchio `CHECK`).
