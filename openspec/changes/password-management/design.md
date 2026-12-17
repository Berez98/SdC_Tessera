# Design

## Context

Per la motivazione vedere `proposal.md`; per il comportamento richiesto vedere `specs/password-management/spec.md`. Qui solo lo stato attuale e i vincoli che determinano l'approccio.

**Password oggi.** L'unico punto in cui viene impostata una password è `createUserAsAdmin` (`app/actions/admin.ts`): `auth.admin.createUser({ email, password, email_confirm: true })` con il client di servizio, validata da `validateCreateUser` (`lib/auth/validation.ts`) a 8-128 caratteri e senza trim. `lib/auth/types.ts` definisce `ActionFailure` (codici `validation`, `unauthenticated`, `forbidden`, `auth`, `database`, `profile_missing`, `rollback` ed errori di campo tipizzati in `UserField`), `FormState` e `CreateUserInput`. Il login (`validateSignIn`) non applica i limiti di provisioning. Nessuna migration è coinvolta: le password vivono solo in Auth.

**Guardie.** `lib/auth/session.ts` espone `getCurrentProfile()` (identità verificata con `getUser()`, poi profilo) e `requireAdmin()` (ruolo riletto dal profilo persistente). Entrambe restituiscono un `ActionFailure` in caso di rifiuto, quindi le nuove azioni possono restituire tale risultato senza conversioni. `updateUserProfileAsAdmin` è il modello delle azioni admin: `requireAdmin()`, `isUuid`, lettura del profilo target con il client cookie, poi l'operazione.

**Client.** `createClient(mode)` è il client cookie per richiesta (`read-only` predefinito, `read-write` nelle Actions); `createAdminClient()` è il client di servizio `server-only`, oggi usato da `createUserAsAdmin` e `savePushSubscription`.

**SDK installato** (`@supabase/supabase-js` e `@supabase/auth-js` 2.119.2, `@supabase/ssr` 0.12.7), verificato nei sorgenti:
- `auth.signInWithPassword` è `POST /token?grant_type=password` e salva la sessione; `auth.updateUser` è `PUT /user` con l'access token della sessione e salva di nuovo la sessione. Entrambe scrivono cookie: servono `read-write`.
- `PUT /user` non verifica la password attuale. La riautenticazione offerta dall'SDK è un nonce inviato via email da `reauthenticate()`, richiesto con «Secure password change» solo se la sessione non è stata creata nelle ultime 24 ore. `UserAttributes` prevede anche `current_password` per i progetti che lo richiedono.
- `auth.admin.updateUserById` è `PUT /admin/users/{uid}`: «changes are applied directly without confirmation flows»; con un UUID non valido lancia prima di chiamare il provider.
- Lo storage server del client cookie restituisce per primo i valori scritti nella stessa richiesta (`setItems`), quindi una seconda chiamata sullo stesso client usa la sessione appena creata.
- Codici d'errore rilevanti: `invalid_credentials`, `same_password`, `weak_password`, `validation_failed`, `reauthentication_needed`, `session_not_found`, `session_expired`, `user_not_found`, `over_request_rate_limit`.

**Pagine.** `/settings/profile` (`app/(app)/settings/profile/page.tsx`) rende la card «Dati del profilo» con `ProfileSettingsForm` e poi `NotificationSettings`; `/admin/users/[id]/edit` rende una card con `AdminUserEditForm`. I due form sono client component con input controllati, blocco `busyRef` e chiamata diretta all'azione. `app/pages.test.ts` li sostituisce con stub. Gli script UI selezionano i campi con `getByLabel(..., { exact: true })` e `scripts/push-ui.mjs` trova la sezione «Notifiche» per ruolo e nome, non per posizione.

**Change in corso.** `ux-polish-polls-inputs-card` e `notes-and-calendar` sono completi ma non archiviati; il primo ha un delta `MODIFIED` sul requisito `Pagina di modifica amministrativa /admin/users/[id]/edit`. Per non creare conflitti in archiviazione questo change aggiunge requisiti a una capability nuova e non riscrive i requisiti delle due pagine.

**Vincoli di progetto** (`openspec/project.md`, `README.md`): budget 0€ e nessun SMTP configurato; chiavi privilegiate solo in Server Actions e Route Handlers; ogni azione admin riverifica sessione e ruolo; 320 CSS pixel senza overflow e contrasto in Light e Dark mode; log senza contenuti e segreti; test con il runner Node (mock di modulo) e script Playwright sul server locale di produzione collegato al progetto Supabase di sviluppo.

## Goals / Non-Goals

**Goals:**
- Stesso modello di autorizzazione delle azioni esistenti: sessione e ruolo riletti sul server a ogni chiamata, client di servizio usato nell'azione admin solo dopo autorizzazione e verifica del target.
- Una sola regola di password per creazione, cambio proprio e impostazione admin, definita in un unico punto.
- Esiti distinguibili (password attuale errata, nuova password non accettata, utente inesistente, errore generico) senza mai dichiarare un successo fittizio.
- Nessuna modifica a schema, RLS, variabili d'ambiente o dipendenze.

**Non-Goals:**
- Gestire le sessioni aperte sugli altri dispositivi (revoca o conservazione).
- Audit trail applicativo delle modifiche: Auth conserva già il proprio registro di controllo.
- Throttle applicativo dei tentativi, generatori di password, toggle di visibilità, obbligo di cambio al primo accesso.

## Decisions

### 1. Tipi e validazione in `lib/auth`
- **Scelta**: `UserField` guadagna `currentPassword`, `newPassword` e `confirmPassword`; `ActionFailure.code` guadagna `not_found`; nascono `PasswordChangeInput` (`currentPassword`, `newPassword`) e `AdminPasswordChangeInput` (`newPassword`). Le due azioni restituiscono `ActionFailure | { ok: true; message: string }`.
- In `lib/auth/validation.ts` un lettore unico della nuova password (stringa di 8-128 caratteri, senza trim) viene usato da `validateCreateUser`, `validatePasswordChange` e `validateAdminPasswordChange`. La conferma deve coincidere; nel cambio della propria la nuova password deve differire da quella attuale, che deve essere una stringa non vuota ma senza limiti di lunghezza, come al login. Campi estranei (per esempio un'email o un id inviati dal client) vengono ignorati.
- **Perché**: stesso stile di `lib/profile/validation.ts` (lettori tipizzati, nessuna libreria di validazione); riusare il lettore in `validateCreateUser` impedisce alle regole di divergere, e i test esistenti di creazione (7, 8, 128, 129) fanno da regressione al riuso.
- **Alternative**: modulo dedicato alla password (file da poche righe in più); estendere `AdminProfileUpdateInput` e `UpdateOwnProfileInput` (vedi Decisione 4).

### 2. Cambio della propria password: nuovo accesso con la password attuale, poi `updateUser`
- **Scelta**: `changeOwnPassword(input)` in `app/actions/auth.ts`, sul client cookie `read-write`:
  1. `getCurrentProfile()`: un rifiuto viene restituito così com'è, prima di qualsiasi chiamata al provider.
  2. `validatePasswordChange(input)`.
  3. Se l'utente autenticato non ha un'email, rifiuto esplicito (gli account dell'app sono tutti email e password).
  4. `signInWithPassword` con l'email letta dall'identità autenticata e la password attuale; se l'utente restituito non è quello della sessione, rifiuto.
  5. `updateUser({ password: newPassword, current_password: currentPassword })`.
- **Perché la verifica con un nuovo accesso**: `PUT /user` non chiede la password attuale, quindi senza questo passo basterebbe una sessione incustodita. L'alternativa dell'SDK (`reauthenticate()` con nonce) richiede la consegna di email, che il progetto non ha. Il nuovo accesso verifica la password presso il provider senza nuove infrastrutture e ha lo stesso effetto del login: cookie rinnovati per lo stesso utente. Se poi l'aggiornamento fallisce, l'utente resta autenticato e la password è invariata.
- **Perché anche `current_password`**: l'SDK lo documenta per i progetti che lo richiedono in `updateUser`; dove non è richiesto viene ignorato. Costa nulla, perché la password è appena stata verificata.
- **Perché `reauthentication_needed` non è atteso**: con «Secure password change» attivo il provider chiede la riautenticazione solo se la sessione non è recente, e l'aggiornamento parte dalla sessione creata un istante prima. Il codice resta comunque mappato su un messaggio azionabile (Decisione 5).
- **Alternative**: chiamare soltanto `updateUser({ password })` (nessuna prova di possesso della password attuale); leggere l'hash dal database (non accessibile e da non replicare).

### 3. Cambio da parte dell'admin: verifica del target con il client cookie, poi `updateUserById`
- **Scelta**: `updateUserPasswordAsAdmin(targetUserId, input)` in `app/actions/admin.ts`:
  1. `requireAdmin()`, poi `isUuid(targetUserId)`: il controllo dell'UUID precede la chiamata, che altrimenti lancerebbe.
  2. `validateAdminPasswordChange(input)`.
  3. Lettura del profilo target con il client cookie `read-only` (la RLS consente la `SELECT` a ogni autenticato): nessuna riga o errore di lettura fermano l'operazione.
  4. `createAdminClient().auth.admin.updateUserById(target.id, { password })`.
- **Perché la lettura preliminare**: dà un errore leggibile per id senza profilo e evita di toccare account Auth che non sono utenti dell'app. Il client di servizio viene creato solo a questo punto e usato per la sola chiamata privilegiata.
- **Perché `{ password }` e basta**: senza `email_confirm` o metadata l'aggiornamento non tocca lo stato di conferma dell'email né i dati dell'utente e non avvia flussi di conferma o email.
- **Nessun caso speciale per l'admin stesso**: il ruolo `admin` già consente di impostare la password di ogni account, quindi non vi è un privilegio nuovo; è anche la via di recupero per un admin che ha smarrito la propria password ma ha ancora una sessione.
- **Nessuna invalidazione di cache**: nulla di reso dal server cambia.
- **Alternative**: aggiungere la password al salvataggio del profilo (vedi Decisione 4); chiamare `updateUserById` senza leggere il profilo (errori meno leggibili).

### 4. Due card con form propri
- **Scelta**: due client component nuovi, `app/components/change-password-form.tsx` (nessuna prop) e `app/components/admin-password-form.tsx` (prop `userId`), montati come card autoneme:
  - `/settings/profile`: `<section className="card" aria-labelledby="password-settings-heading">` con titolo «Password», tra la card «Dati del profilo» e `NotificationSettings`; il sottotitolo della pagina cita anche la password.
  - `/admin/users/[id]/edit`: una seconda card sotto quella del profilo, con titolo «Password».
- Stesso schema dei form accanto: input controllati, blocco `busyRef`, chiamata diretta all'azione con l'id passato come argomento e non come campo del form. Campo «Password attuale» con `autoComplete="current-password"`, campi della nuova password con `autoComplete="new-password"`, `minLength={8}` e `maxLength={128}`. A successo i campi si svuotano e compare un `role="status"`; in caso di errore messaggio sul campo con `role="alert"`, `aria-invalid` e `aria-describedby`, e quanto digitato resta nel form. Nessun `router.refresh()`.
- Nessun controllo client di coincidenza o uguaglianza: il server è l'unico giudice e i suoi errori di campo sono mostrati inline, così il test end-to-end li esercita dal form reale.
- **Perché form separati**: cambiare una password non deve richiedere l'invio dei dati del profilo, né viceversa. `updateOwnProfile` e `updateUserProfileAsAdmin`, i loro tipi (`ProfileField`, `UpdateOwnProfileInput`, `AdminProfileUpdateInput`) e le rispettive specifiche restano invariati.
- **Alternative**: pagina dedicata `/settings/password` (una rotta e una voce di navigazione in più, mentre la richiesta parla di impostazioni del profilo); campi aggiunti ai due form esistenti (accoppiamento tra salvataggi indipendenti).

### 5. Traduzione degli errori del provider
Solo `invalid_credentials` significa «password attuale errata»; ogni altro errore del provider deve lasciare aperta la causa, senza accusare la password.

| Chiamata | `error.code` | Esito |
| --- | --- | --- |
| verifica | `invalid_credentials` | `auth`, errore sul campo «Password attuale»: «Password attuale non corretta.» |
| verifica | `over_request_rate_limit` | `auth`: «Troppi tentativi: riprova tra qualche minuto.» |
| verifica | qualsiasi altro | `auth`: «Impossibile verificare la password attuale. Riprova.» |
| aggiornamento | `same_password`, `weak_password`, `validation_failed` | `validation`, errore su «Nuova password»: «La nuova password non soddisfa i requisiti di sicurezza. Scegli un'altra password.» |
| aggiornamento | `reauthentication_needed` | `auth`: «Esci, rientra e riprova a cambiare la password.» |
| aggiornamento | `session_not_found`, `session_expired` | `unauthenticated`: «Sessione scaduta. Accedi di nuovo.» |
| aggiornamento | qualsiasi altro | `auth`: «Impossibile aggiornare la password. Riprova.» |
| admin | `user_not_found` | `not_found`: «L'account di accesso di questo utente non esiste più.» |
| admin | `weak_password`, `validation_failed` | `validation`, errore su «Nuova password» come sopra |
| admin | qualsiasi altro | `auth`: «Impossibile aggiornare la password. Riprova.» |

I log seguono la convenzione delle azioni esistenti: `console.error` con oggetto `{ code, status }` più l'id dell'utente o del target, mai il messaggio del provider e mai dati del form.

### 6. Come si verifica
- **Validazione** (`lib/auth/validation.test.ts`, in `test:actions`): nuova password di 7, 8, 128 e 129 caratteri per entrambe le funzioni; conferma divergente; nuova password uguale all'attuale; spazi iniziali e finali conservati; campi mancanti o non di tipo stringa; input admin che ignora `currentPassword`, email e id; i test di creazione esistenti restano verdi dopo il riuso del lettore.
- **Azioni** (nuovo `app/actions/password.test.ts`, aggiunto a `test:actions`), con client cookie e client di servizio simulati come in `app/actions/actions.test.ts`:
  - proprio: anonimo e profilo mancante non contattano il provider; input non valido non lo contatta; password attuale errata restituisce l'errore sul campo senza chiamare `updateUser`; un altro errore di verifica non produce il messaggio di password errata; successo nell'ordine `signInWithPassword` con l'email della sessione e poi `updateUser` con `{ password, current_password }`; nuova password rifiutata dal provider con errore sul campo; risultato e log senza password; client sempre `read-write`.
  - admin: anonimo, `user` e ruolo revocato vengono negati senza letture né client di servizio; UUID non valido; profilo assente o lettura fallita; successo con `updateUserById(targetId, { password })` e client usato solo `read-only` per la lettura; `user_not_found`; password rifiutata dal provider; log con l'id del target e senza password.
- **Rendering** (`app/pages.test.ts`): stub dei due componenti; `/settings/profile` mostra la card «Password» solo con un profilo valido e nell'ordine tra form del profilo e notifiche; la pagina di modifica utente la mostra per un target esistente e non negli stati di errore o 404.
- **End-to-end** (`scripts/auth-ui.mjs`, `test:ui`, sul server locale di produzione):
  - il membro vede la card tra il profilo e le notifiche, l'ordine di tabulazione e nessun overflow a 320 CSS pixel; conferma divergente e password attuale errata mostrano gli errori del server; il cambio valido mostra «Password aggiornata.», svuota i campi e lascia la sessione attiva; dopo l'uscita la password precedente è rifiutata e la nuova accettata;
  - l'admin imposta la password di un altro utente dalla pagina di modifica e anche la propria; dopo ogni aggiornamento amministrativo il provider revoca le sessioni dell'utente: l'admin ritrova il redirect al login e rientra con la nuova password; l'accesso dell'utente riesce con la nuova password e fallisce con la precedente (verifica con `POST /auth/v1/token?grant_type=password`, come già fa lo script);
  - le invocazioni dirette dell'azione admin con sessione `user` e senza sessione vengono negate senza cambiare alcuna password; la risposta dell'azione non contiene la password;
  - ogni password usata entra nel set `sensitive` dello script e quella cambiata viene aggiornata nell'identità, perché lo script la riusa per i login successivi.
- **Regressione**: `npm run test:profile-ui`, `test:push-ui` e `test:navigation-ui` toccano le due pagine e devono restare verdi.

## Risks / Trade-offs

- [Impostazioni Auth del progetto] → Lette via Management API sul progetto di sviluppo durante l'implementazione: lunghezza minima 6 (la regola 8-128 è più restrittiva), nessun carattere richiesto, protezione da password trapelate disattivata, `security_update_password_require_current_password` e `security_update_password_require_reauthentication` disattivate, signup pubblico disattivato. Nessun vincolo in conflitto con la regola comune; i test end-to-end usano password casuali generate in memoria.
- [Sessioni dell'utente dopo un aggiornamento amministrativo] → Osservato sul progetto di sviluppo con il provider reale: dopo `updateUserById` con cambio password il provider revoca le sessioni dell'utente, quindi anche l'admin che cambia la propria password viene riportato al login e rientra con la nuova. È il comportamento documentato dallo script end-to-end e dal README; la specifica non promette nulla sulle sessioni in questo percorso. La revoca degli altri dispositivi nel cambio della propria password (percorso `changeOwnPassword`) resta da osservare a freddo.
- [Limiti di frequenza del provider sulla verifica] → Ogni tentativo consuma una richiesta `password grant` con i limiti del progetto; il codice `over_request_rate_limit` diventa un invito ad attendere e il form disabilitato durante la richiesta evita doppi invii. Nessun throttle applicativo, come per il login.
- [La verifica sostituisce la sessione corrente] → È l'effetto di un nuovo accesso: stessi cookie rinnovati, stesso utente. Solo con l'impostazione non predefinita «Single session per user» la verifica scollegherebbe gli altri dispositivi.
- [Account senza email o con email non confermata] → Il primo è rifiutato con errore esplicito; il secondo riceve l'errore generico di verifica, non quello di password errata.
- [I test unitari simulano il provider] → Le chiamate in sequenza sullo stesso client cookie, la conservazione della sessione e i rifiuti reali del provider sono provati soltanto dallo script end-to-end, che va eseguito sul progetto di sviluppo prima di dichiarare completo il change.
- [Selettore ambiguo nei test UI] → `getByLabel("Nuova password")` corrisponde anche a «Conferma nuova password»: gli script usano `{ exact: true }`, come quelli esistenti.

## Migration Plan

1. Prima di implementare, leggere le impostazioni Auth del progetto di sviluppo e annotarle nella descrizione della pull request; se la lunghezza minima superasse 8 caratteri, decidere se allineare la regola comune prima di procedere.
2. Applicare nell'ordine: tipi e validazione con i relativi test, azioni con i relativi test e la sezione «Server Actions» del README, componenti e pagine con i test di rendering, script end-to-end e README.
3. Verificare con `npm run typecheck`, `npm run build` e i test senza accesso a Supabase (`npm run test:actions`, `npm run test:pages`, `npm run test:profile`, `npm run test:proxy`), poi sul server locale di produzione `npm run test:ui`, `npm run test:profile-ui`, `npm run test:push-ui` e `npm run test:navigation-ui`.
4. Deploy: rilascio ordinario su Vercel, senza migration né variabili d'ambiente. Rollback: revert del commit; le password già cambiate restano cambiate perché vivono nel provider e non vi è dato applicativo da ripristinare.
