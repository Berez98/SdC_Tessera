# Spec Delta: group-polls

## MODIFIED Requirements

### Requirement: Dati del sondaggio e delle opzioni
`public.polls` MUST salvare autore, domanda (3-300 caratteri), descrizione opzionale (max 1000), scelta multipla, `poll_type` (`standard` o `event`), `event_color`, `resolution_status` (`none`, `pending`, `resolved`, `tie_pending`, `no_votes`) e `tie_notified_at`. `public.poll_options` MUST salvare etichetta (1-120 caratteri), posizione univoca (0-9) e, nei sondaggi evento, `event_date`, `event_time` facoltativo e unicità `(poll_id, event_date, event_time)`.

#### Scenario: Domanda e opzioni valide
- **WHEN** viene creato un sondaggio standard con domanda di 3 caratteri dopo trim e opzioni di 1 e 120 caratteri
- **THEN** sondaggio e opzioni vengono salvati con `poll_type = 'standard'`, `resolution_status = 'none'` e i timestamp inizializzati

#### Scenario: Sondaggio evento con campi coerenti
- **WHEN** si tenta di salvare un sondaggio `event` senza scadenza oppure senza colore evento valido, o un'opzione con `event_date` mancante
- **THEN** il database rifiuta l'intera scrittura

#### Scenario: Date candidate duplicate nello stesso sondaggio evento
- **WHEN** due opzioni dello stesso sondaggio evento hanno la stessa coppia `(event_date, event_time)`
- **THEN** il database rifiuta la seconda opzione

#### Scenario: Domanda non valida
- **WHEN** si tenta di salvare una domanda che dopo trim ha meno di 3 o più di 300 caratteri, anche tramite API REST diretta
- **THEN** il database rifiuta l'intera scrittura

#### Scenario: Descrizione oltre il limite
- **WHEN** si tenta di salvare una descrizione di 1001 caratteri
- **THEN** il database rifiuta l'intera scrittura

#### Scenario: Posizione duplicata
- **WHEN** due opzioni dello stesso sondaggio hanno la stessa posizione
- **THEN** la seconda viene rifiutata dal database

#### Scenario: Autore rimosso
- **WHEN** un profilo viene eliminato
- **THEN** i suoi sondaggi vengono eliminati a cascata insieme alle opzioni e ai voti

### Requirement: Campi strutturali immutabili
Il sistema MUST aggiornare `updated_at` dal server a ogni modifica di un sondaggio, fissare `created_at` all'inserimento, rendere immutabili id, `created_at`, `author_id`, `allow_multiple` e `poll_type`, impedire ai client di alterare arbitrariamente `resolution_status` e `tie_notified_at`, e impedire aggiornamento o eliminazione diretta delle opzioni.

#### Scenario: Cambio di autore
- **WHEN** si tenta di aggiornare un sondaggio cambiandone l'autore o `poll_type`
- **THEN** l'intero aggiornamento viene rifiutato

#### Scenario: Alterazione diretta dello stato di risoluzione
- **WHEN** un client autenticato tenta di modificare direttamente `resolution_status` o `tie_notified_at` via API REST
- **THEN** l'aggiornamento viene rifiutato

#### Scenario: Cambio della modalità di scelta
- **WHEN** si tenta di trasformare un sondaggio a scelta singola in scelta multipla
- **THEN** l'intero aggiornamento viene rifiutato

#### Scenario: Timestamp controllato dal server
- **WHEN** un utente aggiorna un sondaggio inviando un `updated_at` arbitrario
- **THEN** il valore salvato è quello corrente del server

#### Scenario: Sondaggio retrodatato
- **WHEN** si tenta di creare un sondaggio indicando una data di creazione già trascorsa
- **THEN** la data salvata è quella corrente del server e la posizione del sondaggio nel feed non cambia

#### Scenario: Identità e data di creazione immutabili
- **WHEN** si tenta di aggiornare un sondaggio cambiandone l'id oppure la data di creazione
- **THEN** l'intero aggiornamento viene rifiutato

#### Scenario: Opzioni non modificabili direttamente
- **WHEN** un ruolo client tenta di aggiornare o eliminare direttamente un'opzione, autore e admin compresi
- **THEN** nessuna opzione viene modificata o rimossa

### Requirement: Modifica di un sondaggio
Solo autore o amministratore (verificati sul server) MUST poter modificare domanda, descrizione, scadenza e, per i sondaggi evento, colore evento, lasciando invariati opzioni, scelta multipla, `poll_type`, autore e voti. Nei sondaggi standard una scadenza nulla la rimuove; nei sondaggi evento la scadenza MUST restare obbligatoria, i sondaggi `resolved` non cambiano scadenza e una proroga futura su `tie_pending`/`no_votes` li riapre a `pending`.

#### Scenario: Modifica dell'autore
- **WHEN** l'autore cambia domanda e descrizione del proprio sondaggio
- **THEN** la modifica viene accettata, le opzioni e i voti restano invariati

#### Scenario: Modifica dell'admin
- **WHEN** un amministratore modifica il sondaggio di un altro utente
- **THEN** la modifica viene accettata

#### Scenario: Modifica di un altro membro
- **WHEN** un utente `user` invoca la modifica su un sondaggio non suo
- **THEN** la richiesta viene negata e nessun dato cambia

#### Scenario: Scadenza rimossa
- **WHEN** l'autore salva il sondaggio con scadenza nulla
- **THEN** nei sondaggi standard la scadenza viene rimossa, mentre nei sondaggi evento la richiesta viene rifiutata con errore sul campo

#### Scenario: Proroga di un sondaggio scaduto
- **WHEN** l'autore imposta una nuova scadenza futura su un sondaggio standard scaduto oppure su un sondaggio evento non risolto (`tie_pending` o `no_votes`)
- **THEN** il sondaggio torna aperto, i voti già espressi restano e lo stato di risoluzione del sondaggio evento torna a `pending`

#### Scenario: Scadenza invariata su un sondaggio scaduto
- **WHEN** l'autore corregge la domanda lasciando invariata la scadenza già trascorsa
- **THEN** la modifica viene accettata e il sondaggio resta chiuso

#### Scenario: Input non validi
- **WHEN** arrivano una domanda vuota o oltre 300 caratteri, una descrizione oltre 1000 caratteri oppure una nuova scadenza nel passato
- **THEN** la richiesta viene rifiutata con errori sui campi e nessuna scrittura avviene

### Requirement: Chiusura e riapertura di un sondaggio
Chiusura e riapertura MUST essere consentite solo ad autore o amministratore (verificati sul server). La chiusura registra `closed_at` e, per i sondaggi evento, avvia subito la finalizzazione. La riapertura azzera `closed_at` (e scadenze passate nei sondaggi standard); i sondaggi evento `resolved` non sono riapribili e i `tie_pending`/`no_votes` si riaprono solo con scadenza futura.

#### Scenario: Chiusura
- **WHEN** l'autore chiude il proprio sondaggio aperto
- **THEN** il sondaggio risulta chiuso, non accetta più voti e, se di tipo evento, viene subito finalizzato

#### Scenario: Riapertura di un sondaggio chiuso manualmente
- **WHEN** l'autore riapre un sondaggio chiuso manualmente con scadenza futura
- **THEN** il sondaggio torna votabile, la scadenza è conservata, i voti precedenti restano e l'eventuale sondaggio evento torna a `pending`

#### Scenario: Riapertura di un sondaggio scaduto
- **WHEN** l'autore riapre un sondaggio standard la cui scadenza è trascorsa
- **THEN** la scadenza viene rimossa e il sondaggio torna votabile

#### Scenario: Riapertura di un sondaggio evento già risolto
- **WHEN** l'autore o un admin tenta di riaprire un sondaggio evento già risolto (`resolved`)
- **THEN** la richiesta viene rifiutata e il sondaggio resta chiuso

#### Scenario: Chiusura o riapertura di un altro membro
- **WHEN** un utente `user` invoca l'azione su un sondaggio non suo
- **THEN** la richiesta viene negata e lo stato del sondaggio non cambia

#### Scenario: Stato già richiesto
- **WHEN** si chiede di chiudere un sondaggio già chiuso manualmente oppure di riaprire un sondaggio aperto senza scadenza trascorsa
- **THEN** nessuna scrittura avviene e l'istante di chiusura originale non cambia

### Requirement: Composer del sondaggio
Il composer del sondaggio SHALL consentire a qualsiasi membro autenticato di scegliere tra `Sondaggio classico` e `Sondaggio evento`. In modalità classica raccoglie domanda, descrizione, 2-10 opzioni testuali, scelta multipla e scadenza opzionale; in modalità evento raccoglie nome evento, descrizione, colore cerchio calendario, 2-10 date con orario facoltativo indipendente, scelta multipla predefinita attiva e scadenza futura obbligatoria.

#### Scenario: Pubblicazione valida
- **WHEN** il membro in modalità `Sondaggio classico` compila domanda e due opzioni e invia
- **THEN** il sondaggio pubblicato compare nel feed e il composer viene svuotato

#### Scenario: Pubblicazione valida di un sondaggio evento da parte di un membro
- **WHEN** un membro `user` seleziona `Sondaggio evento`, inserisce nome evento, colore, almeno due date candidate (con orario facoltativo su ciascuna) e una scadenza futura, e invia
- **THEN** il sondaggio evento viene pubblicato e compare nella scheda Sondaggi

#### Scenario: Scadenza mancante nel sondaggio evento
- **WHEN** il membro prova a inviare un sondaggio evento senza indicare una data e ora di scadenza
- **THEN** la validazione segnala l'errore sul campo scadenza e nessuna scrittura avviene

#### Scenario: Limiti del numero di opzioni
- **WHEN** sono presenti due opzioni oppure dieci opzioni
- **THEN** il pulsante di rimozione è disabilitato con due opzioni e quello di aggiunta è disabilitato con dieci

#### Scenario: Scadenza nel fuso locale
- **WHEN** il membro sceglie una data e un'ora locali come scadenza
- **THEN** all'azione viene inviato l'istante equivalente in ISO UTC

#### Scenario: Errori senza perdere l'input
- **WHEN** l'invio fallisce per validazione, rete o database
- **THEN** l'errore compare in modo accessibile e quanto scritto resta nel composer

#### Scenario: Doppio invio bloccato
- **WHEN** il membro preme due volte il pulsante di pubblicazione durante l'operazione
- **THEN** viene inviata una sola richiesta

### Requirement: Scheda del sondaggio nel feed
Ogni sondaggio nel feed SHALL essere reso da una scheda con la testata uniforme, badge di stato ("Aperto" con scadenza relativa oppure "Chiuso"), badge "Scelta multipla" se attivo, domanda, descrizione e, se sondaggio evento, badge "Sondaggio evento" con indicatore del colore scelto, date candidate formattate con eventuale orario ed esito post-chiusura (link a `/calendar`, zero voti o spareggio admin).

#### Scenario: Sondaggio aperto con scadenza
- **WHEN** un membro visualizza un sondaggio aperto con scelta multipla e scadenza futura
- **THEN** la scheda mostra l'intestazione uniforme ai post, i badge "Aperto" con la scadenza relativa e "Scelta multipla"

#### Scenario: Sondaggio chiuso
- **WHEN** un membro visualizza un sondaggio chiuso manualmente o scaduto
- **THEN** la scheda mostra il badge "Chiuso"

#### Scenario: Esito di sondaggio evento risolto
- **WHEN** un sondaggio evento si è concluso con l'inserimento dell'evento a calendario
- **THEN** la scheda mostra la data scelta e un collegamento a `/calendar`

#### Scenario: Esito di pareggio visibile agli admin vs membri
- **WHEN** un sondaggio evento è in stato `tie_pending`
- **THEN** gli utenti `admin` vedono il pannello per scegliere la data vincente tra quelle a pari merito, mentre i membri `user` vedono solo lo stato di pareggio in attesa di decisione admin

#### Scenario: Autore senza avatar
- **WHEN** l'autore non ha un avatar oppure la firma del suo URL fallisce
- **THEN** la scheda mostra le iniziali e nome e domanda restano leggibili

#### Scenario: Contenuti lunghi
- **WHEN** domanda, descrizione o etichette delle opzioni contengono righe lunghe o a capo
- **THEN** il testo viene reso come testo, gli a capo delle descrizioni restano visibili e non c'è overflow orizzontale a 320 CSS pixel

## ADDED Requirements

### Requirement: Creazione atomica di sondaggio evento
Il sistema MUST esporre una funzione atomica di creazione sondaggio evento accessibile ai membri autenticati, che validi titolo (3-300 caratteri), descrizione facoltativa, colore calendario ammesso, scadenza futura obbligatoria e 2-10 opzioni con `event_date` non precedente alla data odierna nel fuso `Europe/Rome`, `event_time` facoltativo e nessuna coppia `(event_date, event_time)` duplicata.

#### Scenario: Creazione sondaggio evento valida
- **WHEN** un membro autenticato invoca la creazione di un sondaggio evento con due date candidate distinte (una con orario e una senza), colore `emerald` e scadenza futura
- **THEN** sondaggio e opzioni vengono creati atomicamente con le etichette formattate e `resolution_status = 'pending'`

#### Scenario: Date passate o duplicate
- **WHEN** una delle opzioni indica una data precedente a oggi oppure due opzioni condividono la stessa data e lo stesso orario (o entrambe senza orario)
- **THEN** la creazione fallisce con errore sul campo e nessun record viene creato

### Requirement: Finalizzazione automatica e idempotente del sondaggio evento
Alla scadenza o chiusura manuale di un sondaggio evento `pending`, il sistema MUST eseguire una finalizzazione atomica e idempotente (tramite chiusura manuale, letture server ed endpoint cron `CRON_SECRET`): un vincitore unico crea l'evento con i votanti (`resolved`); un pareggio in testa imposta `tie_pending` notificando una sola volta gli admin; 0 voti imposta `no_votes`.

#### Scenario: Vincitore unico alla scadenza
- **WHEN** un sondaggio evento scade con una data che ha ricevuto più voti di tutte le altre
- **THEN** viene creato un unico evento in `calendar_events` con colore, nome, descrizione, data e orario dell'opzione vincente, `calendar_event_voters` registra chi ha votato quella data e il sondaggio passa a `resolved`

#### Scenario: Pareggio tra due o più date in testa
- **WHEN** un sondaggio evento scade con due date a pari merito al primo posto con almeno 1 voto
- **THEN** nessun evento viene creato, il sondaggio passa a `tie_pending` e viene inviata una sola notifica agli amministratori

#### Scenario: Scadenza con zero voti
- **WHEN** un sondaggio evento scade senza alcun voto espresso
- **THEN** nessun evento viene creato, nessuna notifica di pareggio viene inviata e il sondaggio passa a `no_votes`

#### Scenario: Esecuzioni concorrenti o ripetute della finalizzazione
- **WHEN** la finalizzazione viene invocata più volte in parallelo sullo stesso sondaggio evento scaduto
- **THEN** al più un evento viene creato e la notifica di pareggio viene emessa al massimo una volta

### Requirement: Risoluzione del pareggio da parte degli admin
In presenza di un sondaggio evento in stato `tie_pending`, qualsiasi amministratore (`profiles.role === 'admin'`) MUST poter scegliere una delle sole opzioni a pari merito in testa tramite azione dedicata verificata sul server. La conferma MUST creare l'evento a calendario con i votanti di quell'opzione e aggiornare il sondaggio a `resolved`; i membri non admin e le opzioni non a pari merito MUST essere rifiutati.

#### Scenario: Admin sceglie una delle date a pari merito
- **WHEN** un amministratore seleziona una delle opzioni in testa di un sondaggio `tie_pending`
- **THEN** l'evento viene inserito in calendario con i votanti di quell'opzione e il sondaggio passa a `resolved`

#### Scenario: Tentativo di scelta su opzione non a pari merito o da utente non admin
- **WHEN** un utente `user` tenta di risolvere un pareggio oppure un admin invia un'opzione con meno voti rispetto a quelle in testa
- **THEN** la richiesta viene negata e nessun evento viene creato
