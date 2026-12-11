# Proposal

## Why

La pagina del profilo (`/u/[username]`) mostra oggi un'intestazione generica da social (banner, avatar, nome, bio, data di iscrizione e numero di post): non richiama la tessera di un membro del gruppo e non porta i dati che la identificherebbero. Il nome è un unico campo libero (`display_name`), non esistono Nome e Cognome separati né un QR code associato al membro, e il simbolo del gruppo compare solo nell'header dell'app.

## What Changes

- **Tessera al posto dell'intestazione del profilo**:
  - `/u/[username]` presenta in cima una tessera: striscia con il simbolo del gruppo (il logo già usato in header e login, `/icons/logo.png`) e il nome **Riprendiamoci**, badge `Admin` se applicabile, fascia nel colore del tema del profilo, avatar oppure iniziali, nome, `@username`, bio, QR code se presente, data di iscrizione e numero di post.
  - Compatibile con Light e Dark mode, senza overflow a 320 CSS pixel. Pulsante contestuale (`Modifica profilo` / `Modifica utente`), elenco dei post, 404 per username inesistente e gestione degli errori restano invariati.
- **Nome e cognome dedicati**:
  - `public.profiles` riceve `first_name` e `last_name` (nullable, al massimo 60 caratteri ciascuno). Il membro li modifica in `/settings/profile`, l'admin in `/admin/users/[id]/edit`.
  - Quando entrambi sono valorizzati la tessera li mostra con le etichette **Nome** e **Cognome**; altrimenti mostra il `display_name` esistente. I profili già presenti restano validi e invariati.
- **QR code della tessera, impostato dagli admin per singolo membro**:
  - `public.profiles` riceve `qr_content` (nullable, al massimo 200 caratteri, su una sola riga). Solo un admin può modificarlo, dalla pagina **Modifica utente**; un membro senza ruolo `admin` non può cambiarlo né dall'app né con una richiesta diretta al database, perché il trigger è l'ultima barriera.
  - La tessera genera il QR code sul server come SVG inline, nero su bianco con zona di quiete, indipendente da tema chiaro/scuro e dal colore del tema del profilo. Senza contenuto la tessera non mostra alcun QR e nessun segnaposto. Il contenuto è trattato come testo: non viene mai reso come link né come HTML.
- **Verifica**: test SQL della migration, test REST di RLS e trigger, test unitari di validazione, generazione del QR e rendering della pagina, test Playwright che decodifica davvero il QR renderizzato a 320 CSS pixel.
- **Fuori scope** (valutabili in cambi separati): contenuto QR unico per tutto il gruppo o descrizione del gruppo impostabile dall'admin; simbolo del gruppo caricabile dall'admin; stampa, export o wallet pass della tessera; una pagina di verifica raggiungibile dal QR (l'app non interpreta il contenuto); anteprima live del QR nel form admin; contenuti multi-riga (per esempio vCard); modifiche a `display_name` e al nome dell'autore in feed, sondaggi e calendario.

## Capabilities

### New Capabilities

- `membership-card`: aspetto e contenuto della tessera del profilo (simbolo del gruppo, nome e cognome con ripiego sul nome visualizzato, dati del membro, QR code leggibile e accessibile).

### Modified Capabilities

- `user-profiles`: `profiles` si arricchisce di `first_name`, `last_name` e `qr_content` con i relativi vincoli; il contenuto QR diventa modificabile solo dagli admin a livello database; l'intestazione di `/u/[username]` diventa la tessera; il membro può modificare anche Nome e Cognome, mai il contenuto QR; le impostazioni profilo mostrano i campi Nome e Cognome.
- `admin-profile-editing`: la modifica amministrativa accetta e valida anche Nome, Cognome e contenuto QR della tessera; la pagina `/admin/users/[id]/edit` mostra i tre campi.

## Impact

- **Schema e dati**: nuova migration `supabase/migrations/20261211120000_profile_membership_card.sql` (tre colonne, tre `CHECK`, sostituzione di `public.protect_profile_fields()` per proteggere `qr_content`), nuovi test SQL, aggiornamento di `scripts/supabase-profile-rls.mjs`, rigenerazione di `lib/supabase/database.types.ts` con `npm run db:types`. Nessuna nuova tabella, bucket, policy RLS o variabile d'ambiente.
- **Lettura e Actions**: `getProfileByUsername` continua a usare `select("*")` e non cambia; `updateOwnProfile` scrive anche `first_name` e `last_name`; `updateUserProfileAsAdmin` scrive anche `qr_content`. Entrambe continuano a usare il client cookie di chi richiede.
- **Componenti e pagine**: `app/(app)/u/[username]/page.tsx` usa il nuovo Server Component `app/components/membership-card.tsx`; nuovi moduli puri `lib/profile/qr-code.ts` (matrice e SVG del QR) e `lib/profile/card-name.ts` (regola nome/cognome); nuovi campi in `app/components/profile-settings-form.tsx` e `app/components/admin-user-edit-form.tsx`.
- **Dipendenze**: `qrcode-generator` (runtime, MIT, zero dipendenze, tipi inclusi) per generare il QR; `jsqr` (solo `devDependencies`, Apache-2.0) per decodificare il QR renderizzato nel test UI.
- **Test e documentazione**: aggiornamento di `lib/profile/validation.test.ts`, `app/actions/profile.test.ts`, `app/actions/admin-profile.test.ts`, `app/pages.test.ts` e delle fixture tipizzate come `Profile` nei test esistenti; nuovi `lib/profile/qr-code.test.ts`, `lib/profile/card-name.test.ts` e `supabase/tests/profile_membership_card.sql`; estensione di `scripts/profile-ui.mjs`. `README.md` aggiornato nelle sezioni su profili, pagine, test e dipendenze.
