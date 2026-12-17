## MODIFIED Requirements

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
