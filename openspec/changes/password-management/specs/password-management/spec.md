# Spec Delta

## Purpose

Dare a membri e amministratori un modo controllato per cambiare le password di accesso: il membro cambia la propria conoscendo quella attuale, l'amministratore imposta quella di qualsiasi utente, con autorizzazione verificata sul server e senza esporre le password.

## ADDED Requirements

### Requirement: Regole della nuova password
La nuova password MUST essere una stringa di 8-128 caratteri, confrontata e trasmessa senza alterazioni (nessun trim); la conferma MUST coincidere con essa. Nel cambio della propria password MUST inoltre essere diversa dalla password attuale. Input mancanti, vuoti o di tipo errato MUST essere rifiutati con errore di validazione, senza alcuna richiesta al provider.

#### Scenario: Nuova password ai limiti
- **WHEN** viene inviata una nuova password di 8 oppure di 128 caratteri, con conferma coincidente e, per il cambio della propria, password attuale corretta
- **THEN** viene accettata sia nel cambio della propria password sia nell'impostazione da parte dell'admin

#### Scenario: Nuova password fuori limite
- **WHEN** viene inviata una nuova password di 7 oppure di 129 caratteri
- **THEN** la richiesta è rifiutata con errore sul campo "Nuova password" e nessuna richiesta raggiunge il provider

#### Scenario: Conferma non coincidente
- **WHEN** la conferma differisce dalla nuova password, anche invocando l'operazione direttamente
- **THEN** la richiesta è rifiutata con errore sul campo "Conferma nuova password" e nessuna richiesta raggiunge il provider

#### Scenario: Password con spazi alle estremità
- **WHEN** viene inviata una nuova password con spazi iniziali o finali, entro i limiti e con conferma identica
- **THEN** viene salvata esattamente come digitata, senza tagli

#### Scenario: Nuova password uguale a quella attuale
- **WHEN** un utente invia come nuova password la propria password attuale, corretta
- **THEN** la richiesta è rifiutata con errore sul campo "Nuova password" e nessuna richiesta raggiunge il provider

#### Scenario: Input mancanti o di tipo errato
- **WHEN** manca uno dei campi password oppure uno di essi non è una stringa
- **THEN** la richiesta è rifiutata con errore di validazione e nessuna richiesta raggiunge il provider

### Requirement: Cambio della propria password
Il sistema MUST consentire a un utente autenticato con profilo di cambiare la propria password solo presentando quella attuale corretta. Verifica della password attuale e aggiornamento MUST avvenire sul server, usando l'email dell'identità autenticata e mai un'email fornita dal client. Al termine la sessione del dispositivo corrente MUST restare valida.

#### Scenario: Cambio riuscito
- **WHEN** l'utente invia la password attuale corretta e una nuova password valida con conferma coincidente
- **THEN** vede la conferma "Password aggiornata." e da quel momento l'accesso riesce con la nuova password e fallisce con quella precedente

#### Scenario: Sessione corrente conservata
- **WHEN** il cambio della password riesce
- **THEN** sul dispositivo corrente l'utente resta autenticato e può continuare a usare l'app senza rifare l'accesso

#### Scenario: Password attuale errata
- **WHEN** la password attuale inviata non è corretta
- **THEN** la richiesta è rifiutata con errore sul campo "Password attuale", la password resta invariata e nessun aggiornamento viene tentato

#### Scenario: Altro errore del provider durante la verifica
- **WHEN** la verifica della password attuale fallisce per un errore del provider che non indica credenziali errate
- **THEN** l'utente vede un errore che invita a riprovare, non il messaggio di password errata, e la password resta invariata

#### Scenario: Nuova password rifiutata dal provider
- **WHEN** il provider rifiuta la nuova password perché non conforme alla policy del progetto
- **THEN** la richiesta fallisce con errore sul campo "Nuova password", nessuna conferma compare e la password resta invariata

#### Scenario: Tentativo su un altro account
- **WHEN** un utente invia l'operazione includendo l'email o l'id di un altro utente
- **THEN** quei dati vengono ignorati e la richiesta può agire soltanto sulla propria password, verificando quella attuale

#### Scenario: Invocazione non autorizzata
- **WHEN** un anonimo oppure un autenticato senza profilo invoca l'operazione direttamente
- **THEN** la richiesta è negata prima di qualsiasi verifica o aggiornamento della password

### Requirement: Impostazione della password di un utente da parte dell'admin
Un amministratore MUST poter impostare una nuova password per qualsiasi utente della community, compreso se stesso, identificato dal proprio id. L'operazione MUST verificare sul server una sessione autenticata e il ruolo `admin` riletto dal profilo persistente, MUST usare privilegi di servizio solo sul server, MUST NOT richiedere la password attuale e MUST NOT inviare email.

#### Scenario: Impostazione riuscita
- **WHEN** un admin invia per un utente esistente una nuova password valida con conferma coincidente
- **THEN** vede la conferma "Password aggiornata." e da quel momento l'accesso dell'utente riesce con la nuova password e fallisce con quella precedente

#### Scenario: Admin sulla propria password
- **WHEN** un admin usa la pagina di modifica del proprio utente
- **THEN** può impostare la propria nuova password allo stesso modo, senza indicare quella attuale

#### Scenario: Nuova password non valida o rifiutata dal provider
- **WHEN** la nuova password non rispetta le regole, oppure il provider la rifiuta perché non conforme alla policy del progetto
- **THEN** l'admin vede l'errore sul campo, nessuna conferma compare e la password dell'utente resta invariata

#### Scenario: Utente target inesistente
- **WHEN** l'id inviato non è valido, non corrisponde a un utente dell'app, oppure l'account di accesso di quell'utente non esiste più
- **THEN** l'operazione fallisce con un errore esplicito e nessuna password cambia

#### Scenario: Invocazione non autorizzata
- **WHEN** un anonimo oppure un utente `user` invoca l'operazione direttamente, anche dichiarandosi admin nei dati inviati
- **THEN** la richiesta è negata prima di leggere l'utente target o contattare il provider

#### Scenario: Ruolo revocato
- **WHEN** un admin con la pagina già aperta perde il ruolo prima dell'invio
- **THEN** la nuova verifica server nega l'operazione

### Requirement: Riservatezza delle password
Le password (attuale, nuova e conferma) MUST NOT comparire nei log server, nei messaggi d'errore né nei dati restituiti al form: le risposte MUST contenere solo esito, messaggi ed errori di campo e i log al più codice e stato dell'errore e identificativi. I campi MUST essere resi come input di tipo password.

#### Scenario: Log server
- **WHEN** una richiesta di cambio o di impostazione della password riesce oppure fallisce
- **THEN** i log server non contengono alcuna delle password inviate

#### Scenario: Risposta alle azioni
- **WHEN** una richiesta riesce oppure fallisce
- **THEN** il risultato restituito al form contiene soltanto esito, messaggi ed errori di campo

#### Scenario: Testo digitato non leggibile
- **WHEN** viene reso uno dei campi password
- **THEN** il testo digitato non compare in chiaro

### Requirement: Card "Password" nelle impostazioni profilo
Per un utente autenticato con profilo, `/settings/profile` SHALL mostrare una card "Password" tra la card del profilo e la sezione "Notifiche", con i campi "Password attuale", "Nuova password" e "Conferma nuova password" e il pulsante "Aggiorna password". MUST funzionare da tastiera e a 320 CSS pixel senza overflow, con esito accessibile.

#### Scenario: Card presente e ordinata
- **WHEN** un utente autenticato con profilo apre `/settings/profile`
- **THEN** vede la card "Password" dopo il form del profilo e prima della sezione "Notifiche", con i tre campi vuoti e il pulsante "Aggiorna password"

#### Scenario: Esito accessibile
- **WHEN** l'utente invia la card "Password"
- **THEN** a successo vede la conferma annunciata e i tre campi svuotati; in caso di errore vede il messaggio sul campo e quanto digitato resta nel form

#### Scenario: Richiesta in corso
- **WHEN** l'utente invia la card "Password"
- **THEN** fino alla risposta i campi e il pulsante restano disabilitati e non parte una seconda richiesta

#### Scenario: Tastiera e 320 CSS pixel
- **WHEN** la card è usata con la sola tastiera a 320 CSS pixel, in Light e in Dark mode
- **THEN** il focus è visibile e segue l'ordine dei tre campi e del pulsante, e nessun elemento esce dalla pagina

#### Scenario: Sessione assente o profilo mancante
- **WHEN** un anonimo oppure un autenticato senza profilo apre `/settings/profile`
- **THEN** il primo viene reindirizzato al login e il secondo vede l'errore con la possibilità di uscire; in nessuno dei due casi è presente un campo password

### Requirement: Card "Password" nella pagina di modifica utente
La pagina `/admin/users/[id]/edit`, riservata agli admin, SHALL mostrare sotto il form del profilo una card "Password" con i campi "Nuova password" e "Conferma nuova password" e il pulsante "Aggiorna password", con un invio indipendente dal salvataggio del profilo. MUST funzionare da tastiera e a 320 CSS pixel senza overflow, con esito accessibile.

#### Scenario: Card presente
- **WHEN** un admin apre `/admin/users/<id>/edit` di un utente esistente
- **THEN** sotto il form del profilo vede la card "Password" con i due campi vuoti e il pulsante "Aggiorna password"

#### Scenario: Invio indipendente dal profilo
- **WHEN** l'admin invia solo la card "Password"
- **THEN** cambia soltanto la password dell'utente e le modifiche non salvate del form del profilo non vengono inviate né perse

#### Scenario: Esito accessibile
- **WHEN** l'admin invia la card "Password"
- **THEN** a successo vede la conferma annunciata e i due campi svuotati; in caso di errore vede il messaggio sul campo e quanto digitato resta nel form

#### Scenario: Accesso negato o utente inesistente
- **WHEN** un utente `user`, un anonimo oppure un admin con un id inesistente apre la pagina
- **THEN** riceve rispettivamente il redirect e la pagina 404, senza alcun campo password

#### Scenario: Tastiera e 320 CSS pixel
- **WHEN** la card è usata con la sola tastiera a 320 CSS pixel, in Light e in Dark mode
- **THEN** il focus è visibile e segue l'ordine dei due campi e del pulsante, e nessun elemento esce dalla pagina
