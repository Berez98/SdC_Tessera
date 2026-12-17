# responsive-navigation-and-pwa-chrome Specification

## Purpose

Definisce la shell di navigazione responsiva per Web desktop e PWA mobile (iOS 16.4+ e Android), con gestione delle safe area, barra inferiore su schermi piccoli, header sticky su desktop e assenza di overflow orizzontale fino a 320 CSS pixel.

## Requirements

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

### Requirement: Adattamento PWA per iOS e Android con safe area
Il viewport e i contenitori della PWA MUST dichiarare `viewportFit: "cover"` e rispettare `env(safe-area-inset-top)` e `env(safe-area-inset-bottom)` su header fisso, bottom navigation e modali a schermo intero. Il colore della barra di sistema (`themeColor`) MUST adattarsi al tema chiaro o scuro attivo.

#### Scenario: Apertura in modalità standalone su iOS con notch o barra inferiore
- **WHEN** l'app viene aperta dalla schermata Home su iOS
- **THEN** top bar, contenuto principale e bottom navigation non risultano coperti dalla status bar né dall'indicatore Home inferiore

#### Scenario: Stabilità del layout a 320 CSS pixel
- **WHEN** una qualsiasi vista viene aperta a 320 CSS pixel di larghezza
- **THEN** non compare alcun overflow orizzontale e il contenuto scorrevole non resta nascosto sotto la bottom navigation

### Requirement: Pagina di accesso `/login` rinnovata
La pagina `/login` MUST presentare una card centrata con l'identità visiva di **Riprendiamoci** (incluso titolo `"Accedi a Riprendiamoci"`), campi accessibili ad alto contrasto in tema chiaro e scuro e nessun collegamento alla registrazione pubblica.

#### Scenario: Visualizzazione su mobile e desktop
- **WHEN** un visitatore non autenticato apre `/login`
- **THEN** visualizza la card di accesso centrata con il brand `"Riprendiamoci"`, il form e nessun link di registrazione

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
