# Spec Delta: responsive-navigation-and-pwa-chrome

## ADDED Requirements

### Requirement: Shell persistente e assente senza profilo valido
Tutte le pagine autenticate (`/`, `/polls`, `/calendar`, `/u/[username]`, `/settings/profile`, `/admin/*`) MUST condividere una shell resa una sola volta per visita, che resta montata durante la navigazione tra queste pagine; in assenza di un profilo valido la shell MUST NOT essere mostrata.

#### Scenario: Shell persistente tra due schede
- **WHEN** un utente autenticato passa da `/` a `/polls` e poi a `/calendar` con la navigazione in-app
- **THEN** header e barra inferiore restano gli stessi elementi già presenti, non vengono ricreati, restano utilizzabili durante il caricamento e aggiornano la voce attiva; solo l'area contenuti cambia

#### Scenario: Senza profilo valido
- **WHEN** un visitatore senza sessione valida oppure con profilo non configurato o non leggibile raggiunge una di queste pagine
- **THEN** la shell di navigazione non viene mostrata e il visitatore viene reindirizzato al login (sessione assente) oppure vede il messaggio di errore con la possibilità di uscire

### Requirement: Transizione immediata con scheletro di caricamento
Quando un membro autenticato passa da una scheda all'altra della navigazione principale (`/`, `/polls`, `/calendar`), il sistema MUST mostrare subito, nella sola area contenuti, uno scheletro di caricamento coerente con la scheda di destinazione (card del feed per Post e Sondaggi, griglia mensile per Calendario), lasciando header e barra inferiore visibili e utilizzabili, e MUST sostituirlo con il contenuto appena la pagina è pronta.

#### Scenario: Passaggio da Post a Sondaggi con server lento
- **WHEN** un membro su `/` attiva `Sondaggi` nella navigazione e la risposta del server non è ancora arrivata
- **THEN** l'indirizzo è `/polls`, header e barra inferiore restano al loro posto e utilizzabili e l'area contenuti mostra lo scheletro a card al posto dell'elenco dei post

#### Scenario: Arrivo del contenuto
- **WHEN** la risposta del server per `/polls` arriva
- **THEN** lo scheletro viene sostituito dal titolo `Sondaggi` e dall'elenco dei sondaggi

#### Scenario: Scheletro del calendario
- **WHEN** un membro raggiunge `/calendar` con una navigazione in-app
- **THEN** l'area contenuti mostra lo scheletro della griglia mensile e poi il calendario del mese e del giorno richiesti dall'indirizzo

#### Scenario: Accessibilità e larghezza minima
- **WHEN** è visibile uno scheletro di caricamento, in Light o Dark mode e a 320 CSS pixel
- **THEN** lo scheletro è annunciato come stato di caricamento agli assistenti, usa i colori del tema attivo e non introduce overflow orizzontale

### Requirement: Navigazione principale precaricata
I collegamenti `Post`, `Sondaggi` e `Calendario` di header e barra inferiore MUST essere precaricati dal browser quando entrano nel viewport, in modo che al clic lo scheletro sia disponibile senza attendere il server; il precaricamento MUST NOT eseguire sul server i dati della pagina di destinazione.

#### Scenario: Collegamenti visibili
- **WHEN** un membro autenticato ha visibili i collegamenti della navigazione principale
- **THEN** ciascuna delle tre rotte viene precaricata fino al proprio limite di caricamento, senza richiedere al server i dati della pagina

#### Scenario: Contenuto sempre aggiornato al clic
- **WHEN** un membro torna con la navigazione a una scheda già visitata nella stessa sessione
- **THEN** la pagina viene richiesta di nuovo al server e mostra i dati correnti, senza riusare contenuti salvati in una cache del client

### Requirement: Identità e profilo del visitatore risolti una volta per richiesta
Per ogni richiesta server di una pagina autenticata, identità e profilo del visitatore MUST essere verificati una sola volta e condivisi tra shell e contenuto della pagina. Pagine, funzioni dati e Server Actions MUST continuare a verificare identità e ruolo lato server a ogni richiesta, senza considerare la shell già visibile una prova di autenticazione.

#### Scenario: Shell e contenuto nella stessa richiesta
- **WHEN** il server elabora `/polls` per un membro
- **THEN** la sessione viene verificata e il profilo letto una sola volta, condivisi da header, barra inferiore ed elenco dei sondaggi

#### Scenario: Avatar del visitatore richiesto una volta
- **WHEN** nella stessa richiesta la shell e il contenuto della pagina hanno entrambi bisogno dell'URL dell'avatar del visitatore
- **THEN** l'URL firmato viene richiesto una sola volta

#### Scenario: Cambio di scheda
- **WHEN** un membro passa da `/` a `/calendar` con la navigazione in-app
- **THEN** la nuova richiesta verifica di nuovo la sessione sul server prima di restituire il contenuto del calendario

#### Scenario: Sessione non più valida
- **WHEN** la sessione di un membro non è più valida mentre passa a `/calendar`
- **THEN** viene reindirizzato al login oppure vede la card di errore con la possibilità di uscire, senza ricevere il contenuto del calendario
