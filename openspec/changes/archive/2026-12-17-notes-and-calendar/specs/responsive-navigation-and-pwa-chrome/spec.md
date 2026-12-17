# Spec Delta

## MODIFIED Requirements

### Requirement: Shell unificata per desktop e mobile
Tutte le pagine autenticate (`/`, `/polls`, `/notes/*`, `/calendar/*`, `/u/[username]`, `/settings/profile`, `/admin/*`) MUST condividere una shell coerente: su desktop (`md+`) top bar sticky con `"Riprendiamoci"`, link `Post`, `Sondaggi`, `Appunti`, `Calendario` e menu utente (con Admin); su mobile (`< md`) top bar con `"Riprendiamoci"`, `Admin` condizionale, impostazioni, uscita e tema, più bottom bar a 5 voci (`Post`, `Sondaggi`, `Appunti`, `Calendario`, `Profilo`) ≥ 44×44px.

#### Scenario: Navigazione su desktop
- **WHEN** un utente autenticato visualizza una pagina su schermo desktop
- **THEN** vede il brand `"Riprendiamoci"` cliccabile verso la home, i collegamenti principali (`Post`, `Sondaggi`, `Appunti`, `Calendario`) e il menu utente con accesso al proprio profilo, alle impostazioni e alle funzioni admin (inclusa `Gestione appunti`) se abilitato

#### Scenario: Navigazione su mobile tramite Bottom Bar
- **WHEN** un utente autenticato apre l'app su uno smartphone
- **THEN** vede la barra inferiore fissa con 5 voci (`Post`, `Sondaggi`, `Appunti`, `Calendario`, `Profilo`) e nella top bar mobile il collegamento rapido alle impostazioni (e il pulsante `Admin` per gli amministratori), tutti con target tattili di almeno 44×44 CSS pixel e zero overflow a 320 CSS pixel

#### Scenario: Coerenza nelle pagine admin
- **WHEN** un amministratore apre `/admin/users`, `/admin/users/[id]/edit`, `/admin/polls`, `/admin/notes`, `/admin/notes/merge` oppure `/admin/cleanup`
- **THEN** la shell di navigazione principale rimane disponibile per spostarsi tra Post, Sondaggi, Appunti, Calendario e sezioni admin

### Requirement: Shell persistente e assente senza profilo valido
Tutte le pagine autenticate (`/`, `/polls`, `/notes`, `/notes/*`, `/calendar`, `/calendar/*`, `/u/[username]`, `/settings/profile`, `/admin/*`) MUST condividere una shell resa una sola volta per visita, che resta montata durante la navigazione tra queste pagine; in assenza di un profilo valido la shell MUST NOT essere mostrata.

#### Scenario: Shell persistente tra due schede
- **WHEN** un utente autenticato passa da `/` a `/polls`, `/notes` e `/calendar` con la navigazione in-app
- **THEN** header e barra inferiore restano gli stessi elementi già presenti, non vengono ricreati, restano utilizzabili durante il caricamento e aggiornano la voce attiva; solo l'area contenuti cambia

#### Scenario: Senza profilo valido
- **WHEN** un visitatore senza sessione valida oppure con profilo non configurato o non leggibile raggiunge una di queste pagine
- **THEN** la shell di navigazione non viene mostrata e il visitatore viene reindirizzato al login (sessione assente) oppure vede il messaggio di errore con la possibilità di uscire

### Requirement: Transizione immediata con scheletro di caricamento
Quando un membro autenticato passa da una scheda all'altra della navigazione principale (`/`, `/polls`, `/notes`, `/calendar`), il sistema MUST mostrare subito, nella sola area contenuti, uno scheletro di caricamento coerente con la scheda di destinazione (card del feed per Post, Sondaggi e Appunti, griglia mensile per Calendario), lasciando header e barra inferiore visibili e utilizzabili, e MUST sostituirlo con il contenuto appena la pagina è pronta.

#### Scenario: Passaggio da Post a Sondaggi con server lento
- **WHEN** un membro su `/` attiva `Sondaggi` nella navigazione e la risposta del server non è ancora arrivata
- **THEN** l'indirizzo è `/polls`, header e barra inferiore restano al loro posto e utilizzabili e l'area contenuti mostra lo scheletro a card al posto dell'elenco dei post

#### Scenario: Arrivo del contenuto
- **WHEN** la risposta del server per `/polls` arriva
- **THEN** lo scheletro viene sostituito dal titolo `Sondaggi` e dall'elenco dei sondaggi

#### Scenario: Scheletro del calendario
- **WHEN** un membro raggiunge `/calendar` con una navigazione in-app
- **THEN** l'area contenuti mostra lo scheletro della griglia mensile e poi il calendario del mese e del giorno richiesti dall'indirizzo

#### Scenario: Scheletro della sezione appunti
- **WHEN** un membro raggiunge `/notes` con una navigazione in-app
- **THEN** l'area contenuti mostra lo scheletro a card coerente con gli appunti prima di visualizzare l'elenco caricato dal server

#### Scenario: Accessibilità e larghezza minima
- **WHEN** è visibile uno scheletro di caricamento, in Light o Dark mode e a 320 CSS pixel
- **THEN** lo scheletro è annunciato come stato di caricamento agli assistenti, usa i colori del tema attivo e non introduce overflow orizzontale

### Requirement: Navigazione principale precaricata
I collegamenti `Post`, `Sondaggi`, `Appunti` e `Calendario` di header e barra inferiore MUST essere precaricati dal browser quando entrano nel viewport, in modo che al clic lo scheletro sia disponibile senza attendere il server; il precaricamento MUST NOT eseguire sul server i dati della pagina di destinazione.

#### Scenario: Collegamenti visibili
- **WHEN** un membro autenticato ha visibili i collegamenti della navigazione principale
- **THEN** ciascuna delle quattro rotte viene precaricata fino al proprio limite di caricamento, senza richiedere al server i dati della pagina

#### Scenario: Contenuto sempre aggiornato al clic
- **WHEN** un membro torna con la navigazione a una scheda già visitata nella stessa sessione
- **THEN** la pagina viene richiesta di nuovo al server e mostra i dati correnti, senza riusare contenuti salvati in una cache del client
