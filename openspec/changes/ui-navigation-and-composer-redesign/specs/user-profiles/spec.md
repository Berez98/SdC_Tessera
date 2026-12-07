# Spec Delta

## MODIFIED Requirements

### Requirement: Pagina delle impostazioni profilo
`/settings/profile` SHALL presentare in card ordinate e compatibili con Light e Dark mode il form profilo (display name, bio con contatore su 300, sei swatch tema con anteprima, avatar con anteprima circolare, `username` e `role` in sola lettura) e le impostazioni delle notifiche push, senza mostrare alcun box di selezione della modalità chiara/scura dell'app. MUST funzionare da tastiera e a 320 CSS pixel senza overflow con esito accessibile.

#### Scenario: Anteprima immediata del tema
- **WHEN** l'utente seleziona uno dei sei swatch
- **THEN** l'anteprima di banner, bordo avatar, badge e pulsante cambia subito, prima del salvataggio

#### Scenario: Assenza del box modalità chiara/scura nelle impostazioni
- **WHEN** l'utente apre `/settings/profile`
- **THEN** gestisce profilo e notifiche e non trova alcun selettore `Sistema / Chiaro / Scuro` in pagina

#### Scenario: Contatore della bio
- **WHEN** l'utente digita la bio
- **THEN** il contatore mostra i caratteri usati su 300 e non consente di superare il limite

#### Scenario: Anteprima locale dell'avatar
- **WHEN** l'utente seleziona un file oppure sceglie di rimuovere l'avatar
- **THEN** l'anteprima circolare mostra la nuova immagine oppure torna alle iniziali, prima del salvataggio

#### Scenario: Salvataggio riuscito o fallito
- **WHEN** l'utente invia il form
- **THEN** a successo vede una conferma e i dati aggiornati; in caso di errore vede il messaggio accessibile e conserva quanto inserito

#### Scenario: Sessione assente o profilo mancante
- **WHEN** un anonimo oppure un autenticato senza profilo apre `/settings/profile`
- **THEN** il primo viene reindirizzato al login e il secondo vede l'errore distinto con la possibilità di uscire

### Requirement: Integrazione in navigazione e feed
Su versione web desktop (`md+`), il box nell'header con avatar e nome utente MUST aprire un menu a discesa accessibile che raccoglie profilo, impostazioni, funzioni admin condizionali ed uscita, rimuovendo tali voci sparse dalla barra principale. Su mobile (`< md`), la barra inferiore espone le schede principali e le azioni di profilo/admin; le card del feed MUST mantenere avatar e nome autore cliccabili verso `/u/[username]`.

#### Scenario: Navigazione dall'header
- **WHEN** un utente autenticato apre una pagina con la shell principale su desktop
- **THEN** dal menu a discesa su avatar e nome raggiunge `"Il mio profilo"` (`/u/<username>`) e `"Impostazioni profilo"` (`/settings/profile`)

#### Scenario: Menu a discesa utente per membro standard su desktop
- **WHEN** un utente con ruolo `user` apre il menu a discesa dal proprio box avatar e nome su desktop
- **THEN** vede `"Il mio profilo"`, `"Impostazioni profilo"` e `"Esci"`, e non vede le voci di amministrazione

#### Scenario: Menu a discesa utente per amministratore su desktop
- **WHEN** un utente con ruolo `admin` apre il menu a discesa dal proprio box avatar e nome su desktop
- **THEN** vede `"Il mio profilo"`, `"Impostazioni profilo"`, le voci admin (`"Gestione utenti"`, `"Gestione sondaggi"`, `"Pulizia post"`) ed `"Esci"`

#### Scenario: Chiusura accessibile del menu a discesa
- **WHEN** il menu utente è aperto e l'utente preme `Escape`, clicca all'esterno oppure seleziona una voce
- **THEN** il menu si chiude e alla pressione di `Escape` il focus torna sul pulsante del menu utente

#### Scenario: Navigazione dalla bottom bar mobile
- **WHEN** un utente autenticato usa l'app su smartphone
- **THEN** la bottom bar consente di raggiungere direttamente `Post`, `Sondaggi`, il proprio `/u/<username>`, `/settings/profile` e (se admin) le funzioni `Admin`

#### Scenario: Navigazione dalle card
- **WHEN** il feed mostra una card
- **THEN** avatar oppure iniziali e nome dell'autore portano a `/u/<username>` dell'autore

#### Scenario: Card senza avatar
- **WHEN** l'autore non ha un avatar oppure la firma del suo URL fallisce
- **THEN** la card mostra le iniziali e testo, link e foto del post restano disponibili

#### Scenario: Funzioni esistenti preservate
- **WHEN** un utente `user` oppure un admin apre l'applicazione
- **THEN** badge ruolo, logout e collegamenti admin condizionali restano disponibili secondo il ruolo (nel menu a discesa su desktop e nella barra/drawer su mobile)
