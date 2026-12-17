# Spec Delta

## MODIFIED Requirements

### Requirement: Scheda del sondaggio nel feed
Ogni sondaggio nella scheda `/polls` SHALL essere reso da una card con la testata uniforme ai post, la riga di stato (`Aperto · Scade <scadenza relativa>` oppure `Chiuso`), il numero di votanti unici in testa alla card, il badge di tipo (`Classico` oppure `Evento` con l'indicatore del colore scelto), il badge "Scelta multipla" se attivo, domanda, descrizione, date candidate con eventuale orario ed esito post-chiusura (link a `/calendar`, zero voti o spareggio admin).

#### Scenario: Sondaggio aperto con scadenza
- **WHEN** un membro visualizza un sondaggio classico aperto con scelta multipla e scadenza futura
- **THEN** la scheda mostra l'intestazione uniforme ai post, la riga di stato `Aperto · Scade <scadenza relativa>`, il badge `Classico` e il badge "Scelta multipla"

#### Scenario: Sondaggio chiuso
- **WHEN** un membro visualizza un sondaggio chiuso manualmente o scaduto
- **THEN** la scheda mostra la riga di stato `Chiuso`

#### Scenario: Sondaggio evento aperto
- **WHEN** un membro visualizza un sondaggio evento aperto
- **THEN** la scheda mostra il badge `Evento` con l'indicatore del colore scelto e le date candidate formattate con l'eventuale orario

#### Scenario: Conteggio dei votanti in testa alla card
- **WHEN** un membro visualizza un sondaggio a cui hanno votato 14 membri diversi
- **THEN** in testa alla card, accanto al badge di tipo, compare la scritta `14 votanti`

#### Scenario: Autore amministratore
- **WHEN** l'autore del sondaggio ha ruolo `admin`
- **THEN** la testata della card mostra il badge `Admin` accanto al suo nome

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
