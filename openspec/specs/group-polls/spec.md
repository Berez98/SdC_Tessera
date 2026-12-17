# group-polls Specification

## Purpose

Consentire ai membri autenticati di creare sondaggi e proposte condivise con opzioni fisse, di votarli a scelta singola o multipla entro una scadenza opzionale e di gestirli nel tempo, con dati, integrità e autorizzazioni garantite dal database e risultati visibili a tutto il gruppo.

## Requirements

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

### Requirement: Voti legati all'opzione del proprio sondaggio
Ogni voto in `public.poll_votes` MUST riferire un'opzione che appartiene davvero al sondaggio indicato, tramite una chiave esterna composita sull'opzione, e un utente esistente. La chiave primaria su sondaggio, opzione e utente MUST impedire due voti identici della stessa persona sulla stessa opzione.

#### Scenario: Opzione di un altro sondaggio
- **WHEN** si tenta di registrare un voto il cui sondaggio non è quello dell'opzione indicata
- **THEN** il database rifiuta il voto

#### Scenario: Voto duplicato sulla stessa opzione
- **WHEN** lo stesso utente tenta di registrare due volte il voto per la stessa opzione
- **THEN** il secondo voto viene rifiutato e resta il primo

#### Scenario: Votante rimosso
- **WHEN** un profilo viene eliminato
- **THEN** i suoi voti vengono eliminati a cascata e i conteggi degli altri utenti restano invariati

#### Scenario: Opzione rimossa con il sondaggio
- **WHEN** viene eliminato un sondaggio
- **THEN** i voti delle sue opzioni vengono eliminati a cascata

### Requirement: Creazione atomica di sondaggio e opzioni
Il sistema MUST esporre la funzione database `create_poll_with_options`, eseguita con i privilegi del chiamante: inserisce sondaggio e opzioni in un'unica transazione, usa come autore l'identità corrente e restituisce l'id del sondaggio. Un numero di opzioni diverso da 2-10, opzioni vuote o duplicate e una scadenza già trascorsa MUST far fallire l'intera creazione.

#### Scenario: Creazione riuscita
- **WHEN** un membro autenticato crea un sondaggio con 2 opzioni, scelta singola e nessuna scadenza
- **THEN** la funzione restituisce l'id di un sondaggio suo, aperto, con le opzioni in posizione 0 e 1

#### Scenario: Numero di opzioni non ammesso
- **WHEN** si inviano 1 oppure 11 opzioni
- **THEN** nessun sondaggio e nessuna opzione vengono creati

#### Scenario: Opzione vuota o duplicata
- **WHEN** una delle opzioni è vuota dopo trim oppure due opzioni sono identiche dopo trim
- **THEN** nessun sondaggio e nessuna opzione vengono creati

#### Scenario: Scadenza già trascorsa
- **WHEN** la scadenza inviata non è nel futuro
- **THEN** nessun sondaggio e nessuna opzione vengono creati

#### Scenario: Client senza sessione
- **WHEN** un client anonimo invoca la funzione
- **THEN** la chiamata viene negata senza alcuna scrittura

### Requirement: Sostituzione atomica della scheda di voto
Il sistema MUST esporre la funzione database `set_poll_votes`, eseguita con i privilegi del chiamante: su un sondaggio aperto elimina i voti precedenti dell'utente corrente e registra i nuovi in un'unica transazione, accettando al massimo un'opzione nella scelta singola e un elenco vuoto per ritirare il voto. Sondaggio chiuso o opzioni estranee MUST lasciare i voti invariati.

#### Scenario: Primo voto a scelta singola
- **WHEN** un membro invoca la funzione con una sola opzione di un sondaggio aperto a scelta singola
- **THEN** resta registrato un solo suo voto su quell'opzione

#### Scenario: Cambio di voto
- **WHEN** un membro che ha già votato invoca la funzione con un'altra opzione dello stesso sondaggio
- **THEN** il voto precedente viene sostituito dal nuovo

#### Scenario: Scelta multipla
- **WHEN** un membro invoca la funzione con tre opzioni di un sondaggio aperto a scelta multipla
- **THEN** restano registrati esattamente i suoi tre voti

#### Scenario: Ritiro del voto
- **WHEN** un membro che ha votato invoca la funzione con un elenco vuoto
- **THEN** i suoi voti sul sondaggio vengono rimossi e nessun voto viene aggiunto

#### Scenario: Sondaggio chiuso o scaduto
- **WHEN** si invoca la funzione su un sondaggio chiuso manualmente oppure con scadenza trascorsa
- **THEN** la chiamata fallisce e i voti esistenti restano invariati

#### Scenario: Opzione non appartenente al sondaggio
- **WHEN** l'elenco contiene un'opzione di un altro sondaggio
- **THEN** la chiamata fallisce e i voti dell'utente restano invariati

#### Scenario: Più opzioni nella scelta singola
- **WHEN** si inviano due opzioni di un sondaggio a scelta singola
- **THEN** la chiamata fallisce e i voti dell'utente restano invariati

### Requirement: Un solo voto per utente nella scelta singola
Nei sondaggi a scelta singola un trigger MUST rifiutare, anche con scritture dirette al database, il voto di un utente che ne ha già un altro su un'opzione diversa dello stesso sondaggio. Nei sondaggi a scelta multipla più opzioni votate dallo stesso utente MUST essere accettate.

#### Scenario: Secondo voto su un'altra opzione
- **WHEN** un utente tenta di inserire direttamente un voto su una seconda opzione di un sondaggio a scelta singola in cui ha già votato
- **THEN** il database rifiuta il voto e resta il primo

#### Scenario: Scelta multipla con più voti
- **WHEN** un utente inserisce direttamente un voto su due opzioni diverse di un sondaggio a scelta multipla
- **THEN** entrambi i voti vengono accettati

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

### Requirement: Stato aperto o chiuso
Un sondaggio MUST considerarsi aperto solo se non è stato chiuso manualmente e la sua eventuale scadenza non è ancora trascorsa. Chiusura manuale anticipata e scadenza automatica MUST rendere il sondaggio non più votabile, lasciando visibili domanda, opzioni e risultati.

#### Scenario: Senza scadenza
- **WHEN** un sondaggio non ha scadenza né chiusura manuale
- **THEN** resta aperto e votabile

#### Scenario: Scadenza trascorsa
- **WHEN** l'istante corrente supera la scadenza di un sondaggio non chiuso manualmente
- **THEN** il sondaggio risulta chiuso e un nuovo voto viene rifiutato

#### Scenario: Chiusura manuale anticipata
- **WHEN** l'autore o un admin chiude un sondaggio la cui scadenza è ancora futura
- **THEN** il sondaggio risulta chiuso e un nuovo voto viene rifiutato

### Requirement: Accesso ai sondaggi con RLS
La migration MUST abilitare la RLS su `public.polls`: tutti gli autenticati possono leggere i sondaggi, un utente può inserirli solo con se stesso come autore e possono aggiornarli o eliminarli soltanto l'autore oppure un amministratore. I client anonimi MUST NOT leggere o scrivere sondaggi.

#### Scenario: Lettura tra membri
- **WHEN** un membro autenticato legge l'elenco dei sondaggi
- **THEN** ottiene i sondaggi di tutti gli autori

#### Scenario: Autore falsificato
- **WHEN** un membro tenta di inserire un sondaggio indicando un altro autore
- **THEN** l'operazione viene rifiutata

#### Scenario: Sondaggio di un altro membro
- **WHEN** un membro tenta di aggiornare o eliminare il sondaggio di un altro utente
- **THEN** nessuna modifica viene persistita

#### Scenario: Sondaggio altrui da parte dell'admin
- **WHEN** un amministratore aggiorna o elimina il sondaggio di un altro utente
- **THEN** l'operazione viene accettata

#### Scenario: Accesso anonimo
- **WHEN** un client anonimo tenta di leggere o scrivere sondaggi
- **THEN** non ottiene dati e nessuna scrittura viene autorizzata

### Requirement: Accesso a opzioni e voti con RLS
La migration MUST abilitare la RLS su `public.poll_options` e `public.poll_votes`: tutti gli autenticati possono leggerle; le opzioni possono essere inserite solo dall'autore del sondaggio o da un amministratore; i voti possono essere inseriti o eliminati solo dal loro proprietario e solo se il sondaggio è aperto.

#### Scenario: Lettura di opzioni e voti
- **WHEN** un membro autenticato legge opzioni e voti
- **THEN** ottiene quelli di tutti i sondaggi, compresa l'identità dei votanti

#### Scenario: Opzione aggiunta da un non autore
- **WHEN** un membro tenta di aggiungere un'opzione al sondaggio di un altro utente
- **THEN** l'operazione viene rifiutata

#### Scenario: Opzione aggiunta dall'admin
- **WHEN** un amministratore aggiunge un'opzione a un sondaggio di un altro utente
- **THEN** l'operazione viene accettata

#### Scenario: Voto per conto di un altro utente
- **WHEN** un membro tenta di registrare un voto indicando un altro utente
- **THEN** l'operazione viene rifiutata

#### Scenario: Voto su sondaggio chiuso tramite API diretta
- **WHEN** un membro tenta di inserire direttamente un voto su un sondaggio chiuso o scaduto
- **THEN** l'operazione viene rifiutata

#### Scenario: Ritiro su sondaggio chiuso
- **WHEN** il proprietario di un voto tenta di eliminarlo da un sondaggio chiuso o scaduto
- **THEN** nessun voto viene rimosso

#### Scenario: Accesso anonimo
- **WHEN** un client anonimo tenta di leggere o scrivere opzioni e voti
- **THEN** non ottiene dati e nessuna scrittura viene autorizzata

### Requirement: Creazione di un sondaggio dall'app
L'azione server di creazione MUST verificare sessione e profilo, validare domanda (3-300 caratteri dopo trim), descrizione (al massimo 1000), da 2 a 10 opzioni non vuote e distinte e scadenza opzionale strettamente futura, quindi creare sondaggio e opzioni in un'unica transazione restituendo l'id.

#### Scenario: Creazione riuscita
- **WHEN** un membro invia domanda, due opzioni distinte e nessuna scadenza
- **THEN** il sondaggio viene creato a suo nome e compare nel feed

#### Scenario: Opzioni non valide
- **WHEN** arriva una richiesta con meno di 2 o più di 10 opzioni, un'opzione vuota oppure due opzioni identiche
- **THEN** riceve un errore sul campo e nessuna scrittura avviene

#### Scenario: Scadenza non valida
- **WHEN** arriva una scadenza già trascorsa oppure non interpretabile come data
- **THEN** riceve un errore sul campo e nessuna scrittura avviene

#### Scenario: Invocazione non autorizzata
- **WHEN** un anonimo oppure un autenticato senza profilo invoca l'azione direttamente
- **THEN** la richiesta viene negata prima di qualsiasi scrittura

### Requirement: Votazione dall'app
L'azione server di voto MUST verificare la sessione, accettare l'id di un sondaggio e un elenco di opzioni e restituire lo stato aggiornato del sondaggio con opzioni, conteggi e votanti. Sondaggio scaduto o chiuso, oppure opzioni non appartenenti, MUST produrre un errore leggibile senza modificare i voti.

#### Scenario: Voto registrato
- **WHEN** un membro invia il proprio voto per un sondaggio aperto
- **THEN** l'azione restituisce il sondaggio aggiornato con il nuovo voto, i conteggi e i votanti

#### Scenario: Cambio o ritiro
- **WHEN** un membro che ha già votato invia un'opzione diversa oppure un elenco vuoto
- **THEN** l'azione restituisce il sondaggio aggiornato con il voto sostituito oppure rimosso

#### Scenario: Sondaggio scaduto o chiuso
- **WHEN** arriva un voto per un sondaggio chiuso manualmente o con scadenza trascorsa
- **THEN** l'azione restituisce un errore leggibile e i voti restano invariati

#### Scenario: Più opzioni nella scelta singola
- **WHEN** arrivano due opzioni per un sondaggio a scelta singola
- **THEN** l'azione restituisce un errore leggibile e i voti restano invariati

#### Scenario: Opzione non appartenente al sondaggio
- **WHEN** l'elenco contiene un'opzione di un altro sondaggio
- **THEN** l'azione restituisce un errore leggibile e i voti restano invariati

#### Scenario: Invocazione non autorizzata
- **WHEN** un anonimo invoca l'azione direttamente
- **THEN** la richiesta viene negata prima di qualsiasi lettura o scrittura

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

### Requirement: Eliminazione di un sondaggio
L'eliminazione MUST essere consentita solo all'autore oppure a un amministratore, con sessione e ruolo verificati sul server, ed eliminare a cascata opzioni e voti. L'interfaccia MUST richiedere una conferma esplicita.

#### Scenario: Eliminazione da parte dell'autore
- **WHEN** l'autore conferma l'eliminazione del proprio sondaggio
- **THEN** sondaggio, opzioni e voti vengono rimossi e la scheda sparisce dal feed

#### Scenario: Eliminazione da parte dell'admin
- **WHEN** un amministratore conferma l'eliminazione del sondaggio di un altro utente
- **THEN** sondaggio, opzioni e voti vengono rimossi

#### Scenario: Eliminazione di un altro membro
- **WHEN** un utente `user` invoca l'eliminazione su un sondaggio non suo
- **THEN** la richiesta viene negata e il sondaggio resta

#### Scenario: Conferma annullata
- **WHEN** l'utente annulla la conferma di eliminazione
- **THEN** nessun dato viene modificato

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

### Requirement: Votazione dalla scheda
Su sondaggio aperto le opzioni MUST essere selezionabili (`aria-pressed` e distinzione visiva): a scelta singola la selezione vota o ritira subito; a scelta multipla resta temporanea fino a "Salva voto" o "Ritira voto". Durante l'invio i controlli MUST disabilitarsi con caricamento discreto. Su sondaggio chiuso sono solo visualizzate.

#### Scenario: Scelta singola immediata
- **WHEN** il membro seleziona un'opzione di un sondaggio aperto a scelta singola
- **THEN** il voto viene registrato subito e la scheda evidenzia visivamente l'opzione selezionata e aggiorna i risultati

#### Scenario: Stato di caricamento nella scelta singola
- **WHEN** il membro seleziona o deseleziona un'opzione in un sondaggio a scelta singola e la richiesta al server è in corso
- **THEN** l'opzione premuta mostra un indicatore di caricamento discreto senza alterare il nome accessibile dell'opzione, compare uno stato live di caricamento ("Registrazione voto..." o "Rimozione voto..."), tutti i pulsanti di voto e azioni della scheda sono disabilitati e tornano utilizzabili al completamento o in caso di errore

#### Scenario: Cambio e ritiro nella scelta singola
- **WHEN** il membro seleziona un'altra opzione oppure l'opzione già votata
- **THEN** il voto viene sostituito oppure ritirato

#### Scenario: Scelta multipla
- **WHEN** il membro seleziona due opzioni di un sondaggio a scelta multipla e preme "Salva voto"
- **THEN** i due voti vengono registrati; senza "Salva voto" nessun voto cambia

#### Scenario: Stato di caricamento nella scelta multipla
- **WHEN** il membro preme "Salva voto" o "Ritira voto" in un sondaggio a scelta multipla e la richiesta al server è in corso
- **THEN** il pulsante di invio mostra un indicatore di caricamento con testo "Salvataggio..." o "Rimozione...", tutte le opzioni e le azioni della scheda sono disabilitate fino alla risposta del server e tornano attive al termine

#### Scenario: Scadenza trascorsa con la pagina aperta
- **WHEN** la scadenza di un sondaggio trascorre mentre la pagina è aperta e il membro tenta di votare
- **THEN** la scheda mostra l'errore leggibile e passa allo stato chiuso

#### Scenario: Voto fallito
- **WHEN** la richiesta di voto fallisce per un errore di rete o del database
- **THEN** la scheda mostra un errore accessibile, sblocca i controlli e i risultati precedenti restano visibili

#### Scenario: Uso con tastiera
- **WHEN** il membro usa la scheda con la tastiera
- **THEN** le opzioni sono raggiungibili, lo stato di selezione è esposto alle tecnologie assistive e non c'è overflow orizzontale a 320 CSS pixel

### Requirement: Risultati e votanti nella scheda
Per ogni opzione la scheda MUST mostrare barra percentuale e numero di voti, con il totale dei votanti unici del sondaggio; la percentuale è calcolata sul totale dei voti espressi. Un dettaglio espandibile per opzione ("Vedi votanti") MUST elencare chi ha votato quell'opzione con avatar o iniziali e nome collegati al profilo.

#### Scenario: Risultati aggiornati
- **WHEN** un voto viene registrato, cambiato o ritirato
- **THEN** barre, conteggi per opzione e totale dei votanti unici si aggiornano

#### Scenario: Percentuale nella scelta multipla
- **WHEN** due votanti di un sondaggio a scelta multipla esprimono in tutto quattro voti, di cui tre su un'opzione
- **THEN** quell'opzione mostra il 75% e il totale riporta due votanti

#### Scenario: Dettaglio dei votanti
- **WHEN** il membro espande "Vedi votanti" di un'opzione
- **THEN** vede l'elenco di chi ha votato quell'opzione, con nome collegato al profilo

#### Scenario: Votante senza avatar
- **WHEN** un votante non ha un avatar oppure la firma del suo URL fallisce
- **THEN** l'elenco mostra le sue iniziali e gli altri votanti restano visibili

#### Scenario: Sondaggio senza voti
- **WHEN** un sondaggio non ha voti
- **THEN** ogni opzione mostra zero voti e nessun dettaglio votanti espandibile

### Requirement: Azioni sulla scheda
La scheda MUST mostrare il menu azioni in testata solo ad autore e amministratore, con Modifica (form inline per domanda, descrizione e scadenza), "Chiudi sondaggio" oppure "Riapri sondaggio" secondo lo stato ed Elimina in stile distruttivo con conferma tramite dialogo accessibile `ConfirmDialog`. Un altro membro MUST NOT vedere azioni di mutazione.

#### Scenario: Menu secondo i ruoli
- **WHEN** autore, altro membro e admin visualizzano la stessa scheda
- **THEN** autore e admin vedono il menu azioni, l'altro membro no

#### Scenario: Modifica inline
- **WHEN** l'autore sceglie Modifica, cambia la domanda e salva
- **THEN** la scheda mostra i nuovi valori e la conferma; annullando, nulla cambia

#### Scenario: Chiusura e riapertura dalla scheda
- **WHEN** l'autore sceglie "Chiudi sondaggio" e poi "Riapri sondaggio"
- **THEN** il badge e le opzioni seguono il nuovo stato e i voti restano

#### Scenario: Eliminazione con conferma
- **WHEN** l'autore sceglie Elimina e conferma nel dialogo modale
- **THEN** la scheda sparisce dal feed con un messaggio di conferma

#### Scenario: Errore operativo
- **WHEN** modifica, chiusura, riapertura o eliminazione fallisce
- **THEN** l'errore viene mostrato senza dichiarare successo e la scheda resta utilizzabile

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
