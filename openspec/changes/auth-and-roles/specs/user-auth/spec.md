# Spec Delta

## Purpose

Consentire accesso autenticato a una community chiusa, mantenendo sessioni valide e impedendo navigazione anonima o amministrativa non autorizzata.

## ADDED Requirements

### Requirement: Registrazione pubblica disabilitata
Il sistema MUST consentire solo login per gli account esistenti e MUST disabilitare la registrazione pubblica nel provider Auth, non soltanto nasconderla nell'interfaccia.

#### Scenario: Signup diretto rifiutato
- **WHEN** un visitatore invoca la registrazione pubblica tramite API Auth
- **THEN** il provider rifiuta la creazione e nessun account viene registrato

#### Scenario: Login senza registrazione
- **WHEN** un visitatore apre `/login`
- **THEN** vede soltanto email, password e invio, senza link o form di registrazione

### Requirement: Login e logout
Il sistema SHALL autenticare tramite email e password, mostrare errori comprensibili senza rivelare segreti e invalidare la sessione corrente al logout. Un errore del provider MUST NOT essere presentato come successo.

#### Scenario: Credenziali valide
- **WHEN** un account esistente invia credenziali valide
- **THEN** viene creata una sessione cookie-based e il browser raggiunge `/`

#### Scenario: Credenziali errate
- **WHEN** vengono inviate credenziali non valide
- **THEN** il form mostra un errore generico di autenticazione senza distinguere email inesistente da password errata

#### Scenario: Logout riuscito
- **WHEN** l'utente esegue logout con successo
- **THEN** la sessione corrente viene rimossa, il browser raggiunge `/login` e il successivo accesso a `/` richiede login

#### Scenario: Logout fallito
- **WHEN** il provider non riesce a completare il logout
- **THEN** l'interfaccia mostra un errore e non dichiara la disconnessione riuscita

### Requirement: Rinnovo e verifica della sessione
Il sistema MUST verificare l'identita sul server e aggiornare la sessione su ogni richiesta applicativa intercettata, propagando i cookie aggiornati anche nelle risposte di redirect. Asset statici e risorse interne del framework MUST restare caricabili senza login.

#### Scenario: Token rinnovabile
- **WHEN** una richiesta applicativa contiene una sessione con access token scaduto e refresh token valido
- **THEN** la sessione viene rinnovata e i nuovi cookie raggiungono sia l'elaborazione server sia il browser, anche in caso di redirect

#### Scenario: Sessione assente o non valida
- **WHEN** un visitatore senza sessione valida apre una rotta applicativa diversa da `/login`
- **THEN** viene reindirizzato a `/login` senza ricevere contenuti protetti

#### Scenario: Login gia autenticato
- **WHEN** un utente autenticato apre `/login`
- **THEN** viene reindirizzato a `/`

#### Scenario: Asset pubblico necessario al login
- **WHEN** un visitatore richiede un asset statico o una risorsa interna del framework
- **THEN** la richiesta non viene reindirizzata al login

### Requirement: Accesso amministrativo basato sul profilo
Il sistema MUST autorizzare `/admin` e `/admin/*` solo quando il profilo corrente ha ruolo `admin`. Ruolo assente o non verificabile MUST NOT concedere privilegi. Pagine e azioni privilegiate MUST verificare l'autorizzazione server anche indipendentemente dal controllo di navigazione.

#### Scenario: Accesso admin
- **WHEN** un utente autenticato con profilo `admin` apre `/admin/users`
- **THEN** riceve la pagina amministrativa

#### Scenario: Accesso user negato
- **WHEN** un utente con ruolo `user` apre `/admin` o un suo discendente
- **THEN** viene reindirizzato a `/` senza dati o operazioni amministrative

#### Scenario: Profilo mancante
- **WHEN** un utente autenticato senza profilo apre `/admin/users`
- **THEN** viene reindirizzato a `/` e la shell segnala il profilo mancante senza assegnare un ruolo predefinito

#### Scenario: Lettura ruolo fallita
- **WHEN** una verifica del ruolo fallisce per errore del database
- **THEN** l'accesso admin viene negato, l'errore viene registrato sul server e l'interfaccia espone un errore non sensibile

### Requirement: Shell autenticata mobile-first
La pagina `/` SHALL mostrare display name, username, badge del ruolo e logout; il link a `/admin/users` SHALL essere visibile solo agli admin. Login e shell MUST essere utilizzabili con tastiera e viewport mobile senza overflow orizzontale.

#### Scenario: Shell user
- **WHEN** un utente con profilo `user` apre `/`
- **THEN** vede i propri dati, badge e logout ma nessun link amministrativo

#### Scenario: Shell admin
- **WHEN** un utente con profilo `admin` apre `/`
- **THEN** vede anche il link a `/admin/users`

#### Scenario: Uso mobile accessibile
- **WHEN** login e shell vengono usati con tastiera e viewport largo 320 CSS pixel
- **THEN** campi e pulsanti hanno etichette, focus visibile e messaggi accessibili, senza scroll orizzontale della pagina
