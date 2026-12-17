# Spec Delta

## MODIFIED Requirements

### Requirement: Temi del profilo
I sei temi (`slate`, `indigo`, `emerald`, `rose`, `amber`, `violet`) MUST essere definiti in una mappa statica e tipizzata che associa a ogni valore le classi di stile complete per la barra d'accento della tessera, il bordo avatar con offset coerente con la superficie, il badge e lo swatch, compatibili con Light e Dark mode e presenti nel CSS generato. Un valore non riconosciuto MUST degradare su `slate` senza errori a runtime.

#### Scenario: Tema applicato
- **WHEN** un profilo con `theme_color = 'emerald'` viene reso in tema chiaro oppure scuro
- **THEN** barra d'accento, bordo avatar e badge usano le classi del tema `emerald` mantenendo contrasto leggibile

#### Scenario: Valore non riconosciuto
- **WHEN** viene reso un profilo con un `theme_color` non presente nella mappa
- **THEN** viene usato il tema `slate` senza eccezioni

#### Scenario: Classi presenti nel CSS di build
- **WHEN** viene eseguito il build di produzione
- **THEN** le classi di tutti e sei i temi sono presenti nel CSS generato

### Requirement: Pagina delle impostazioni profilo
`/settings/profile` SHALL presentare in card ordinate e compatibili con Light e Dark mode il form profilo (display name, nome e cognome facoltativi, bio con contatore su 300, sei swatch tema con anteprima, avatar con anteprima circolare, `username` e `role` in sola lettura) e le impostazioni delle notifiche push, senza mostrare alcun box di selezione della modalità chiara/scura dell'app. MUST funzionare da tastiera e a 320 CSS pixel senza overflow con esito accessibile.

#### Scenario: Anteprima immediata del tema
- **WHEN** l'utente seleziona uno dei sei swatch
- **THEN** l'anteprima di barra d'accento, bordo avatar e badge cambia subito, prima del salvataggio, e non compare alcun pulsante nel colore del tema

#### Scenario: Assenza del box modalità chiara/scura nelle impostazioni
- **WHEN** l'utente apre `/settings/profile`
- **THEN** gestisce profilo e notifiche e non trova alcun selettore `Sistema / Chiaro / Scuro` in pagina

#### Scenario: Campi nome e cognome
- **WHEN** un utente autenticato apre `/settings/profile`
- **THEN** trova i campi facoltativi Nome e Cognome precompilati con i valori salvati e nessun campo per il contenuto QR della tessera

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

#### Scenario: Sezione notifiche
- **WHEN** un utente autenticato apre `/settings/profile`
- **THEN** sotto il form del profilo vede la sezione "Notifiche" con lo stato del dispositivo, il pulsante di attivazione o disattivazione, il numero di dispositivi collegati, i toggle "Avvisami per nuovi post" e "Avvisami per nuovi sondaggi" e il pulsante "Invia notifica di prova"
