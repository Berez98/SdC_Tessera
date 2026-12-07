# Spec Delta: admin-poll-management

## MODIFIED Requirements

### Requirement: Elenco dei sondaggi con filtro di stato
`/admin/polls` SHALL elencare tutti i sondaggi del gruppo dal più recente con autore, stato, badge "Scelta multipla" se attivo, eventuale badge "Evento" e stato di risoluzione (`In attesa`, `Evento creato`, `Pareggio da risolvere`, `Nessun voto`), numero di votanti unici e data di scadenza oppure di chiusura. I filtri "Tutti", "Aperti" e "Chiusi" MUST distinguere i sondaggi aperti da quelli scaduti o chiusi manualmente; lista vuota ed errore di lettura MUST restare distinti.

#### Scenario: Sondaggio evento in pareggio nell'elenco
- **WHEN** un sondaggio evento è terminato in pareggio (`tie_pending`)
- **THEN** appare nella vista con badge "Evento" e stato "Pareggio da risolvere"

#### Scenario: Filtro Aperti
- **WHEN** l'admin sceglie "Aperti"
- **THEN** l'elenco mostra soltanto i sondaggi non chiusi manualmente e non scaduti

#### Scenario: Filtro Chiusi
- **WHEN** l'admin sceglie "Chiusi"
- **THEN** l'elenco mostra i sondaggi chiusi manualmente e quelli scaduti, con la relativa data

#### Scenario: Stato vuoto
- **WHEN** non esiste alcun sondaggio per il filtro selezionato e la lettura riesce
- **THEN** compare un messaggio esplicito di assenza

#### Scenario: Errore di lettura
- **WHEN** la lettura dei sondaggi fallisce
- **THEN** compare un errore esplicito con possibilità di riprovare, non presentato come elenco vuoto

### Requirement: Azioni rapide sull'elenco
Per ogni sondaggio l'elenco MUST offrire "Modifica", "Chiudi sondaggio" o "Riapri sondaggio" (inibendo la riapertura se evento già `resolved`), ed "Elimina" con `ConfirmDialog`, usando le regole del feed. Per i sondaggi evento `tie_pending` MUST offrire anche la scelta inline della data vincente tra le opzioni a pari merito; ogni azione aggiorna subito lo stato della riga.

#### Scenario: Risoluzione pareggio dall'elenco admin
- **WHEN** l'admin sceglie la data vincente di un sondaggio evento `tie_pending` in `/admin/polls`
- **THEN** l'evento viene creato in calendario e la riga si aggiorna allo stato "Evento creato"

#### Scenario: Chiusura dall'elenco
- **WHEN** l'admin preme "Chiudi sondaggio" su una riga
- **THEN** la riga passa allo stato chiuso (finalizzando subito eventuali sondaggi evento) e mostra "Riapri sondaggio" quando riapribile

#### Scenario: Riapertura dall'elenco
- **WHEN** l'admin preme "Riapri sondaggio" su una riga chiusa riapribile
- **THEN** la riga torna allo stato aperto, senza scadenza se quella precedente era trascorsa nei sondaggi standard

#### Scenario: Modifica dall'elenco
- **WHEN** l'admin sceglie Modifica, cambia domanda o scadenza e salva
- **THEN** la riga mostra i nuovi valori e le opzioni restano invariate

#### Scenario: Eliminazione confermata
- **WHEN** l'admin conferma l'eliminazione di una riga nel dialogo modale
- **THEN** il sondaggio viene rimosso dall'elenco insieme alle sue opzioni e ai suoi voti

#### Scenario: Conferma annullata
- **WHEN** l'admin annulla la conferma di eliminazione nel dialogo modale
- **THEN** la riga resta e nessun dato cambia

#### Scenario: Azione fallita
- **WHEN** una delle azioni fallisce
- **THEN** l'errore viene mostrato in modo accessibile e la riga resta nello stato precedente
