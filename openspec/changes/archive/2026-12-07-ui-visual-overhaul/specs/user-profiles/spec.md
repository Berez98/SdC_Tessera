# Spec Delta

## MODIFIED Requirements

### Requirement: Pagina delle impostazioni profilo
`/settings/profile` SHALL presentare in card ordinate e compatibili con Light e Dark mode: il form profilo (display name, bio con contatore su 300, sei swatch tema con anteprima, avatar con anteprima circolare, `username` e `role` in sola lettura), la sezione Aspetto dell'app (`Sistema / Chiaro / Scuro`) e le Notifiche. MUST funzionare da tastiera e a 320 CSS pixel senza overflow con esito accessibile.

#### Scenario: Anteprima immediata del tema
- **WHEN** l'utente seleziona uno dei sei swatch
- **THEN** l'anteprima di banner, bordo avatar, badge e pulsante cambia subito, prima del salvataggio

#### Scenario: Cambio del tema dell'applicazione dalle impostazioni
- **WHEN** l'utente seleziona `Scuro`, `Chiaro` oppure `Sistema` nella sezione Aspetto di `/settings/profile`
- **THEN** il tema visivo si applica immediatamente e resta salvato sul dispositivo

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

### Requirement: Temi del profilo
I sei temi (`slate`, `indigo`, `emerald`, `rose`, `amber`, `violet`) MUST essere definiti in una mappa statica e tipizzata che associa a ogni valore le classi di stile complete per gradiente del banner, bordo avatar con offset coerente con la superficie, badge e pulsante accent, compatibili con Light e Dark mode e presenti nel CSS generato. Un valore non riconosciuto MUST degradare su `slate` senza errori a runtime.

#### Scenario: Tema applicato
- **WHEN** un profilo con `theme_color = 'emerald'` viene reso in tema chiaro oppure scuro
- **THEN** banner, bordo avatar, badge e pulsante usano le classi del tema `emerald` mantenendo contrasto leggibile

#### Scenario: Valore non riconosciuto
- **WHEN** viene reso un profilo con un `theme_color` non presente nella mappa
- **THEN** viene usato il tema `slate` senza eccezioni

#### Scenario: Classi presenti nel CSS di build
- **WHEN** viene eseguito il build di produzione
- **THEN** le classi di tutti e sei i temi sono presenti nel CSS generato

### Requirement: Integrazione in navigazione e feed
La navigazione principale SHALL rendere sempre raggiungibili la home (`/`), il profilo dell'utente corrente (`/u/[username]`), `/settings/profile` e l'uscita, sia su desktop sia tramite la bottom bar mobile. Le card del feed MUST mostrare l'avatar dell'autore oppure le sue iniziali, con avatar e nome cliccabili verso `/u/[username]` dell'autore. I dati del feed MUST includere avatar e tema dell'autore per ogni card.

#### Scenario: Navigazione dall'header
- **WHEN** un utente autenticato apre una pagina con la shell principale su desktop o mobile
- **THEN** avatar e nome oppure voce `Profilo` portano al proprio `/u/<username>` e il collegamento rapido porta a `/settings/profile`

#### Scenario: Navigazione dalla bottom bar mobile
- **WHEN** un utente autenticato usa l'app su smartphone
- **THEN** la bottom bar consente di raggiungere direttamente home, creazione, proprio `/u/<username>` e `/settings/profile`

#### Scenario: Navigazione dalle card
- **WHEN** il feed mostra una card
- **THEN** avatar oppure iniziali e nome dell'autore portano a `/u/<username>` dell'autore

#### Scenario: Card senza avatar
- **WHEN** l'autore non ha un avatar oppure la firma del suo URL fallisce
- **THEN** la card mostra le iniziali e testo, link e foto del post restano disponibili

#### Scenario: Funzioni esistenti preservate
- **WHEN** un utente `user` oppure un admin apre la home
- **THEN** badge ruolo, logout e collegamenti admin condizionali restano disponibili secondo il ruolo
