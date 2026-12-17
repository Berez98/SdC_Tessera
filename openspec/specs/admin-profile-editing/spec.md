# admin-profile-editing Specification

## Purpose

Permettere agli amministratori di consultare e correggere il profilo di qualsiasi membro, compreso username, ruolo e avatar, senza rischiare di lasciare la community senza amministratori.

## Requirements

### Requirement: Autorizzazione server della modifica di un profilo
Ogni richiesta di modifica di un profilo da parte dell'admin MUST verificare sul server una sessione autenticata e il ruolo `admin` riletto dal profilo persistente. Dati del form, metadata Auth e visibilità dei link MUST NOT essere fonti di autorizzazione. La pagina di modifica MUST negare l'accesso prima di interrogare il database.

#### Scenario: Invocazione anonima
- **WHEN** un visitatore senza sessione invoca direttamente l'operazione di modifica
- **THEN** la richiesta viene negata senza leggere o scrivere profili o file

#### Scenario: Invocazione da un utente `user`
- **WHEN** un utente `user` invoca l'operazione dichiarando di essere admin nei dati inviati
- **THEN** la richiesta viene negata e nessun profilo viene modificato

#### Scenario: Ruolo revocato
- **WHEN** un admin con la pagina già aperta perde il ruolo prima dell'invio
- **THEN** la nuova verifica server nega l'operazione

#### Scenario: Accesso diretto alla pagina
- **WHEN** un utente `user` o un anonimo apre `/admin/users/<id>/edit`
- **THEN** viene reindirizzato senza ricevere dati del profilo

### Requirement: Validazione della modifica amministrativa
Il sistema MUST validare display name (1-100 caratteri dopo trim), bio (al massimo 300 caratteri), tema (sei valori ammessi), ruolo (`admin` o `user`), username (lowercase alfanumerico o underscore, 3-24 caratteri, unicità), avatar nella cartella dell'utente target, nome e cognome (fino a 60 caratteri) e contenuto QR (fino a 200 caratteri, anche su più righe `\n`, normalizzando `\r\n`/`\r` e rifiutando altri caratteri di controllo). Un username invariato fuori da 3-24 MUST restare accettato.

#### Scenario: Dati non validi
- **WHEN** un admin invia display name vuoto, bio oltre 300 caratteri, tema o ruolo non ammessi, oppure un avatar che non inizia con la cartella dell'utente target
- **THEN** riceve errori sui campi e nessuna scrittura avviene

#### Scenario: Nome, cognome o contenuto QR lasciati vuoti
- **WHEN** un admin salva lasciando vuoti uno o più tra nome, cognome e contenuto QR
- **THEN** il salvataggio viene accettato e i campi vuoti restano nulli

#### Scenario: Contenuto QR multilinea valido
- **WHEN** un admin invia un contenuto QR con più righe (fino a 200 caratteri dopo normalizzazione di `\r\n`/`\r` in `\n` e trim)
- **THEN** la validazione accetta il contenuto preservando i ritorni a capo `\n` interni

#### Scenario: Nome, cognome o contenuto QR non validi
- **WHEN** un admin invia un nome o un cognome oltre 60 caratteri, oppure un contenuto QR oltre 200 caratteri o con caratteri di controllo diversi da `\n` (es. tabulazione `\t` o `DEL`)
- **THEN** riceve un errore sul campo e nessuna scrittura avviene

#### Scenario: Username non conforme
- **WHEN** un admin invia un nuovo username con maiuscole, caratteri non ammessi o lunghezza fuori da 3-24 caratteri
- **THEN** riceve un errore sul campo e nessuna scrittura avviene

#### Scenario: Username invariato fuori intervallo
- **WHEN** un admin salva un utente il cui username esistente, creato con la regola precedente di 1-32 caratteri, non rispetta 3-24 e viene lasciato invariato
- **THEN** il salvataggio viene accettato

#### Scenario: Username già utilizzato
- **WHEN** un admin invia uno username già usato da un altro profilo, anche in caso di richieste concorrenti
- **THEN** nessun secondo profilo con tale username viene creato e l'admin riceve un messaggio leggibile sul campo

#### Scenario: Utente target inesistente
- **WHEN** l'id dell'utente target non è un UUID valido oppure non corrisponde a un profilo
- **THEN** l'operazione fallisce con un errore esplicito e nessuna scrittura avviene

### Requirement: Protezione anti-lockout dell'ultimo admin
Quando un admin tenta di cambiare il proprio ruolo da `admin` a `user`, il sistema MUST verificare che esista almeno un altro utente `admin`; in sua assenza MUST bloccare l'operazione con un errore esplicito senza modifiche. La modifica del ruolo di altri utenti da parte di un admin MUST restare consentita.

#### Scenario: Unico admin
- **WHEN** l'unico admin tenta di portare il proprio ruolo a `user`
- **THEN** l'operazione viene bloccata con un errore esplicito sul campo ruolo e nessun dato del profilo cambia

#### Scenario: Altro admin presente
- **WHEN** un admin con almeno un altro admin esistente porta il proprio ruolo a `user`
- **THEN** la modifica viene accettata e l'utente perde l'accesso alle funzioni admin

#### Scenario: Ruolo di un altro utente
- **WHEN** un admin promuove ad `admin` oppure riporta a `user` un altro utente
- **THEN** la modifica viene accettata e l'admin che opera mantiene il proprio ruolo

### Requirement: Pagina di modifica amministrativa `/admin/users/[id]/edit`
La pagina admin SHALL mostrare il form per `display_name`, `username`, `first_name`, `last_name`, `bio`, `theme_color`, `role`, avatar e contenuto QR, con selettore tema e anteprima avatar. `Bio` e `Contenuto QR` MUST espandersi verticalmente al testo supportando più righe (`Invio` consente di andare a capo nel QR). Un id inesistente MUST dare 404; invio riuscito conferma, errore sul campo senza perdere l'input.

#### Scenario: Accesso a un utente esistente
- **WHEN** un admin apre `/admin/users/<id>/edit` di un profilo esistente
- **THEN** vede il form precompilato con i dati attuali dell'utente, compresi nome, cognome e contenuto QR, con Bio e Contenuto QR adattati verticalmente al testo presente

#### Scenario: Utente inesistente
- **WHEN** un admin apre `/admin/users/<id>/edit` con un id che non corrisponde a nessun profilo
- **THEN** riceve la pagina 404

#### Scenario: Impostazione del contenuto QR
- **WHEN** un admin compila il campo del contenuto QR con un testo lungo o su più righe usando `Invio` (fino a 200 caratteri) e salva
- **THEN** il campo si espande verticalmente per mostrarlo per intero senza tagli orizzontali, vede la conferma e la tessera dell'utente mostra un QR code che codifica esattamente il testo multilinea inserito

#### Scenario: Rimozione del contenuto QR
- **WHEN** un admin svuota il campo del contenuto QR e salva
- **THEN** il campo torna all'altezza minima, vede la conferma e la tessera dell'utente non mostra più alcun QR code

#### Scenario: Modifica di nome e cognome
- **WHEN** un admin compila o svuota Nome e Cognome e salva
- **THEN** vede la conferma, i campi mantengono il valore inviato e la tessera dell'utente segue la regola nome/cognome di `membership-card`

#### Scenario: Cambio di username
- **WHEN** un admin salva un nuovo username valido per l'utente
- **THEN** vede una conferma, il profilo è raggiungibile al nuovo `/u/<username>` e il vecchio indirizzo restituisce 404

#### Scenario: Cambio dell'avatar da parte dell'admin
- **WHEN** un admin carica un nuovo avatar per l'utente selezionato e salva
- **THEN** il profilo dell'utente mostra il nuovo avatar e il file precedente viene rimosso dal bucket `avatars`

#### Scenario: Errore di salvataggio
- **WHEN** il salvataggio fallisce per un errore di validazione o del database
- **THEN** l'admin vede il messaggio sul campo e l'input inserito resta nel form

### Requirement: Collegamenti ai profili nell'elenco utenti admin
`/admin/users` SHALL mostrare per ogni utente avatar oppure iniziali e un collegamento cliccabile al profilo `/u/[username]`, più un link "Modifica" verso la pagina di modifica dell'utente. Dati, ordinamento, form di creazione e stati di elenco esistenti MUST essere preservati.

#### Scenario: Elenco esistente
- **WHEN** un admin apre `/admin/users` con profili presenti
- **THEN** ogni riga mostra avatar oppure iniziali, il collegamento al profilo `/u/<username>` e il link "Modifica" verso `/admin/users/<id>/edit`

#### Scenario: Stati di elenco preservati
- **WHEN** la lettura dell'elenco riesce senza profili oppure fallisce
- **THEN** lista vuota ed errore restano distinti come prima e il form di creazione è ancora presente

#### Scenario: Firma degli avatar in batch
- **WHEN** l'elenco contiene più utenti con avatar
- **THEN** gli URL degli avatar vengono richiesti in un'unica chiamata per i percorsi distinti
