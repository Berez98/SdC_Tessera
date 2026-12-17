# Proposal

## Why

Oggi l'app non offre alcun modo di cambiare una password: viene impostata una sola volta, quando un admin crea l'account con `createUserAsAdmin`. Chi la smarrisce o vuole rinnovarla può essere aiutato solo dalla Dashboard Supabase, fuori dall'app e accessibile solo a chi amministra il progetto; il README dà il cambio password esplicitamente fuori perimetro. Un membro con una sessione ancora valida e un admin che gestisce gli utenti dovrebbero poter intervenire direttamente dall'app.

## What Changes

- **Cambio della propria password da `/settings/profile`**:
  - Nuova card «Password», tra il form del profilo e la sezione «Notifiche», con i campi **Password attuale**, **Nuova password** e **Conferma nuova password** e il pulsante **Aggiorna password**.
  - L'azione server rilegge la sessione, verifica la password attuale presso il provider Auth e solo poi aggiorna la password. Chi ha una sessione aperta ma non conosce la password attuale non può cambiarla da qui.
  - Al termine la sessione del dispositivo corrente resta valida: l'utente vede la conferma senza dover rifare l'accesso.
- **Impostazione della password di un utente da parte dell'admin, da `/admin/users/[id]/edit`**:
  - Nuova card «Password» sotto il form del profilo, con **Nuova password**, **Conferma nuova password** e **Aggiorna password**. Ha un invio proprio: non condivide il pulsante «Salva modifiche» del profilo.
  - L'azione server verifica sessione e ruolo `admin` e imposta la nuova password con la chiave `service_role`, usata solo sul server. Vale per qualsiasi utente, compreso l'admin stesso: è la via di recupero per chi ha smarrito la password.
  - Nessuna email viene inviata: la nuova password si comunica all'utente con un canale sicuro esterno, come già avviene per le credenziali di creazione.
- **Regole comuni**: la nuova password deve avere 8-128 caratteri come alla creazione e non viene mai alterata con trim; la conferma deve coincidere; per il membro deve inoltre essere diversa da quella attuale. I rifiuti del provider (password troppo debole o non conforme alla policy del progetto) diventano errori leggibili sul campo, mai un successo fittizio.
- **Riservatezza**: le password non compaiono nei log server, nelle risposte delle azioni né nello stato restituito ai form.
- **Verifica**: test unitari di validazione e delle due azioni con provider simulato, test di rendering delle due pagine e test Playwright end-to-end sul progetto di sviluppo con il provider reale (sessione conservata, vecchia password rifiutata, nuova accettata, invocazioni dirette negate).
- **Recupero di una password smarrita** (assunzione): passa dall'admin. Non viene introdotto il recupero autonomo via email («Password dimenticata»), che richiederebbe un servizio di invio email e un flusso di reset separati. Se l'unico admin smarrisce la propria password senza avere una sessione aperta, il recupero resta dalla Dashboard Supabase.
- **Fuori scope**: cambio dell'email ed eliminazione dell'account; password temporanee con obbligo di cambio al primo accesso; generazione automatica di password; revoca esplicita delle altre sessioni dell'utente, che dipende dall'impostazione Auth «Secure password change» del progetto.

## Capabilities

### New Capabilities

- `password-management`: cambio della propria password e impostazione della password di un utente da parte dell'admin: autorizzazione server, verifica della password attuale, regole di validazione, riservatezza delle password e collocazione delle due card «Password» in `/settings/profile` e `/admin/users/[id]/edit`.

### Modified Capabilities

Nessuna. I requisiti `Pagina delle impostazioni profilo` (`user-profiles`) e `Pagina di modifica amministrativa /admin/users/[id]/edit` (`admin-profile-editing`) restano validi perché non elencano in modo esclusivo le card delle due pagine; contenuto e posizione della card «Password» sono specificati in `password-management`.

## Impact

- **Azioni**: `app/actions/auth.ts` riceve `changeOwnPassword`; `app/actions/admin.ts` riceve `updateUserPasswordAsAdmin`. Entrambe usano le guardie esistenti `getCurrentProfile` e `requireAdmin`.
- **Tipi e validazione**: `lib/auth/types.ts` estende `UserField` con i tre campi password e aggiunge i tipi di input; `lib/auth/validation.ts` riceve `validatePasswordChange` e `validateAdminPasswordChange`, con la regola di lunghezza condivisa con `validateCreateUser`.
- **Componenti e pagine**: nuovi client component `app/components/change-password-form.tsx` e `app/components/admin-password-form.tsx`; `app/(app)/settings/profile/page.tsx` e `app/(app)/admin/users/[id]/edit/page.tsx` li montano in una card propria. `ProfileSettingsForm`, `AdminUserEditForm` e il middleware non cambiano.
- **Database**: nessuna migration, nessuna modifica a tabelle, RLS, trigger o tipi (`lib/supabase/database.types.ts` resta invariato). Le password continuano a vivere solo in Auth.
- **Dipendenze e configurazione**: nessuna nuova dipendenza né variabile d'ambiente; si usano `auth.updateUser` e `auth.admin.updateUserById` già disponibili in `@supabase/supabase-js`. Le impostazioni Auth del progetto (lunghezza minima, requisiti delle password, protezione da password trapelate, «Secure password change») devono essere compatibili con la regola 8-128 e vengono verificate durante l'implementazione.
- **Test**: `lib/auth/validation.test.ts`, nuovo `app/actions/password.test.ts` (aggiunto a `test:actions`), `app/pages.test.ts` e `scripts/auth-ui.mjs` (`test:ui`); riesecuzione di `test:profile-ui`, `test:push-ui` e `test:navigation-ui`, che toccano le due pagine.
- **Documentazione**: `README.md` — sezioni «Server Actions» e «Pagine e flussi» con le due nuove azioni e card, e la frase che oggi dà il cambio password fuori perimetro.
