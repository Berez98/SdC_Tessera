# Proposal

## Why

A seguito di test funzionali e visivi sull'applicazione **Riprendiamoci**, sono emerse tre frizioni di usabilità che penalizzano l'esperienza quotidiana:
1. Quando si esprime o si ritira un voto nei sondaggi, non è evidente che la richiesta sia in corso di elaborazione e i pulsanti non comunicano chiaramente l'attesa.
2. Le caselle di testo descrittive (come Bio, contenuto QR della tessera, domanda e descrizione dei sondaggi, descrizione degli eventi e testo dei post) mantengono un'altezza fissa invece di espandersi dinamicamente con il testo scritto, costringendo a scorrere manualmente (mentre l'editor Markdown degli appunti deve restare ad altezza fissa con scroll interno); inoltre il campo `Contenuto QR della tessera` blocca anche gli a capo reali (`\n`), impedendo di salvare testi su più righe.
3. La pagina del profilo (`/u/[username]`) mantiene ancora un'impostazione da testata social con banner alto e il QR code isolato sotto il divisore inferiore accanto ai metadati e a molto spazio vuoto, anziché richiamare visivamente una tessera fedeltà compatta e riconoscibile.

## What Changes

- **Feedback di caricamento e blocco pulsanti durante il voto nei sondaggi**:
  - In `PollCard`, durante l'invio di un voto (sia a scelta singola sia a scelta multipla), tutti i pulsanti di votazione e le azioni di gestione della scheda vengono disabilitati (`disabled`) con cursore di attesa.
  - Viene mostrato un segnale di caricamento pulito e non invasivo: uno spinner discreto direttamente sull'opzione selezionata (nella scelta singola) o sul pulsante di conferma (`Salvataggio...` / `Rimozione...` nella scelta multipla), accompagnato da un testo di stato accessibile (`Registrazione voto...` / `Rimozione voto...`) fino alla risposta del server.
- **Campi descrittivi auto-espandibili (escluso l'editor appunti) e QR multilinea**:
  - Introduzione di un componente riutilizzabile `AutoResizeTextarea` basato su calcolo dinamico dell'altezza e `ResizeObserver` (compatibile con iOS Safari 16.4+, Android e desktop, inclusi moduli precompilati o rivelati dinamicamente).
  - Adozione nei campi descrittivi dell'app: `Bio` in impostazioni profilo e modifica admin, `Contenuto QR della tessera` nella modifica admin (convertito da `<input>` a `AutoResizeTextarea` multilinea con `rows={1}` che supporta il tasto `Invio` e cresce dinamicamente all'aggiunta di nuove righe o testo lungo fino a 200 caratteri), `Domanda` / `Nome evento` e `Descrizione (facoltativa)` in creazione e modifica sondaggio, `Descrizione (facoltativa)` negli eventi del calendario, e `Testo` in creazione e modifica post.
  - Estensione del vincolo database `profiles_qr_content_valid` su `public.profiles` (tramite nuova migration `supabase/migrations/20261212180000_multiline_qr_content.sql`) e della validazione server (`readQrContent` in `lib/profile/validation.ts`) per consentire ritorni a capo `\n` (normalizzando `\r\n` / `\r` in `\n`), continuando a rifiutare gli altri caratteri di controllo (`chr(1)–chr(9)`, `chr(11)–chr(31)`, `chr(127)`), valori vuoti o di soli spazi/a capo e lunghezze superiori a 200 caratteri.
  - L'editor Markdown degli appunti (`MarkdownEditor`) resta esplicitamente escluso e mantiene l'altezza fissa con scorrimento interno.
- **Restyling a tessera fedeltà della `MembershipCard`**:
  - Sostituzione dell'attuale struttura da profilo social (banner alto, avatar sporgente e QR relegato nella riga finale dei metadati) con un layout da tessera fedeltà: fascia superiore sottile nel colore tema del profilo, striscia intestazione con logo `/icons/logo.png`, nome **Riprendiamoci**, etichetta discreta `Tessera` e badge `Admin` se applicabile.
  - Corpo della tessera con dati identificativi del membro (`Avatar`, `Nome`/`Cognome` o `display_name`, `@username`, `bio`) affiancati su desktop (`sm+`) alla zona dedicata del QR code su sfondo bianco separata da un divisore tratteggiato verticale, e su mobile (`< sm`) seguiti da una zona pass centrata e separata da un divisore tratteggiato orizzontale; in assenza di `qr_content`, nessuna zona QR né spazio vuoto viene mostrato.
  - Fascia inferiore compatta con `Membro dal`, conteggio `Post` e pulsante contestuale (`Modifica profilo` / `Modifica utente`).
- **Fuori scope**: nessuna nuova tabella o modifica a policy RLS e trigger di `profiles` (solo aggiornamento del `CHECK` `profiles_qr_content_valid`), nessuna nuova dipendenza npm, nessuna anteprima live del QR nel form admin, nessun export PDF/Wallet della tessera e nessun ridimensionamento dinamico su `MarkdownEditor`.

## Capabilities

### New Capabilities

<!-- Nessuna nuova capability introdotta: tutte le modifiche raffinano capability esistenti. -->

### Modified Capabilities

- `group-polls`: stato di caricamento pulito e non invasivo durante l'espressione o il ritiro del voto dalla scheda, con disabilitazione completa dei controlli di voto e gestione durante la richiesta.
- `design-system-and-theme`: comportamento di espansione e contrazione verticale automatica per i campi testuali descrittivi dell'interfaccia, con esplicita esclusione dell'editor degli appunti.
- `user-profiles`: estensione del vincolo su `public.profiles.qr_content` (vincolo `CHECK` su DB e validazione) per consentire contenuti multilinea con ritorni a capo `\n`, continuando a rifiutare gli altri caratteri di controllo e stringhe vuote o oltre 200 caratteri.
- `admin-profile-editing`: supporto multilinea reale (`\n`) ed espansione verticale dinamica dei campi `Bio` e `Contenuto QR della tessera` in `/admin/users/[id]/edit`.
- `membership-card`: riorganizzazione visiva della tessera su `/u/[username]` in formato tessera fedeltà con fascia tema sottile, corpo con identità e zona QR dedicata (affiancata su `sm+`, centrata su mobile, assente senza contenuto QR) e fascia inferiore compatta per metadati e azione contestuale.

## Impact

- **Database e validazione**: nuova migration `supabase/migrations/20261212180000_multiline_qr_content.sql` (aggiornamento del solo vincolo `profiles_qr_content_valid`, nessuna nuova colonna/tabella/policy/trigger), aggiornamento di `lib/profile/validation.ts`, `supabase/tests/profile_membership_card.sql`, `lib/profile/validation.test.ts` e `lib/profile/qr-code.test.ts`.
- **Componenti UI**: nuovo componente `app/components/auto-resize-textarea.tsx` (senza blocco `singleLine`); aggiornamenti a `app/components/poll-card.tsx`, `app/components/profile-settings-form.tsx`, `app/components/admin-user-edit-form.tsx`, `app/components/poll-composer.tsx`, `app/components/poll-edit-form.tsx`, `app/components/calendar-event-form.tsx`, `app/components/post-composer.tsx`, `app/components/post-card.tsx` e `app/components/membership-card.tsx`. Nessuna modifica a `components/notes/MarkdownEditor.tsx`.
- **Dipendenze**: nessun impatto su `package.json`.
- **Test**: aggiornamento/estensione di `app/pages.test.ts`, `scripts/polls-ui.mjs`, `scripts/profile-ui.mjs`, `lib/profile/validation.test.ts`, `lib/profile/qr-code.test.ts` e `supabase/tests/profile_membership_card.sql` (con riesecuzione di `npm run test:profile-rls`) per coprire lo stato di caricamento del voto, l'auto-espansione dei campi, il QR multilinea e il layout della tessera con decodifica QR a 320 CSS pixel in Light e Dark mode.
