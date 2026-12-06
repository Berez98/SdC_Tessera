# Spec Delta

## Purpose

Consentire agli amministratori di provisionare account della community chiusa e consultare i profili, senza esporre credenziali privilegiate ai client.

## ADDED Requirements

### Requirement: Autorizzazione server della gestione utenti
Il sistema MUST verificare identita autenticata e ruolo `admin` dal profilo persistente per ogni richiesta di creazione e per la pagina amministrativa. Dati del form, metadata Auth e sola visibilita UI MUST NOT essere fonti di autorizzazione.

#### Scenario: Invocazione anonima
- **WHEN** un visitatore invoca direttamente l'operazione di creazione
- **THEN** la richiesta viene negata senza chiamare API di provisioning o scrivere profili

#### Scenario: Invocazione user
- **WHEN** un utente `user` invoca l'operazione dichiarando di essere admin nei dati inviati
- **THEN** la richiesta viene negata e nessun account viene creato

#### Scenario: Ruolo revocato
- **WHEN** un admin con pagina gia aperta perde il ruolo prima dell'invio
- **THEN** la nuova verifica server nega l'operazione

### Requirement: Validazione input della creazione
Il sistema MUST validare sul server email, password, username, display name e ruolo prima del provisioning. Username SHALL essere composto solo da lowercase alfanumerici/underscore; ruolo SHALL essere `admin` o `user`. Il sistema MUST rifiutare input mancanti, non validi e username duplicati con feedback comprensibile.

#### Scenario: Dati invalidi
- **WHEN** un admin invia email invalida, username vuoto o con maiuscole, display name vuoto, ruolo non ammesso o password fuori dai limiti documentati
- **THEN** riceve errori sui campi e nessuna API di provisioning viene chiamata

#### Scenario: Password preservata
- **WHEN** un admin invia una password valida con spazi iniziali o finali
- **THEN** la password viene trasmessa invariata, senza trim o normalizzazione

#### Scenario: Username gia presente
- **WHEN** un admin invia username gia usato, anche per creazioni concorrenti
- **THEN** nessun secondo profilo con tale username viene creato e l'operazione fallita viene segnalata

### Requirement: Creazione account confermato e profilo
Il sistema SHALL creare un utente Auth con email confermata (`email_confirm: true`) e inserire il profilo associato con username, display name e ruolo richiesti. MUST NOT richiedere invio SMTP o cambiare la sessione dell'admin. La chiave secret con privilegi `service_role` MUST restare esclusivamente sul server.

#### Scenario: Creazione riuscita
- **WHEN** un admin invia dati validi e il provider e il database completano le operazioni
- **THEN** esistono utente Auth confermato e relativo profilo, il nuovo utente puo fare login e l'admin resta autenticato con la propria identita

#### Scenario: Email duplicata o errore Auth
- **WHEN** la creazione Auth fallisce, inclusa email gia esistente
- **THEN** nessun profilo viene inserito, nessun utente preesistente viene eliminato e l'admin riceve un errore non sensibile

#### Scenario: Credenziale privilegiata confinata
- **WHEN** il browser carica pagine o asset client
- **THEN** nessun bundle, payload, messaggio o log client contiene la chiave secret con privilegi `service_role`

### Requirement: Compensazione del provisioning incompleto
Se l'inserimento del profilo fallisce dopo la creazione Auth, il sistema MUST tentare di eliminare solo il nuovo utente Auth. MUST NOT restituire successo. Se anche la compensazione fallisce, MUST registrare l'id orfano e un errore operativo senza password o chiavi, segnalando la necessita di intervento.

#### Scenario: Insert fallito e rollback riuscito
- **WHEN** l'utente Auth viene creato ma il profilo non puo essere inserito
- **THEN** il nuovo utente Auth viene eliminato e l'admin riceve un errore di creazione

#### Scenario: Rollback fallito
- **WHEN** falliscono sia l'inserimento del profilo sia la cancellazione compensativa
- **THEN** l'operazione resta fallita, il server registra l'id per riconciliazione e l'admin riceve un messaggio di intervento necessario

### Requirement: Elenco e form amministrativi mobile-first
`/admin/users` SHALL mostrare username, display name, ruolo e data creazione dei profili esistenti, e un form con email, password, username, display name e ruolo. MUST distinguere lista vuota da errore di caricamento, mostrare invio in corso e feedback accessibile di successo/errore, senza overflow a 320 CSS pixel.

#### Scenario: Elenco esistente o vuoto
- **WHEN** un admin apre la pagina e la lettura riesce
- **THEN** vede i campi richiesti per ogni profilo oppure un messaggio esplicito di lista vuota

#### Scenario: Caricamento fallito
- **WHEN** la lettura dell'elenco fallisce
- **THEN** vede un errore e non una lista vuota presentata come lettura riuscita

#### Scenario: Invio riuscito
- **WHEN** il form completa la creazione
- **THEN** mostra conferma, aggiorna l'elenco e rimuove la password dal form

#### Scenario: Invio in corso o fallito
- **WHEN** il form sta inviando dati o riceve un errore
- **THEN** impedisce il reinvio mentre pending, mostra il risultato accessibile e non espone password nei messaggi
