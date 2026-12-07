# Spec Delta

## MODIFIED Requirements

### Requirement: Scheda del sondaggio nel feed
Ogni sondaggio nel feed SHALL essere reso da una scheda con la stessa struttura visiva di testata dei post (avatar e nome dell'autore collegati al profilo, `@username`, data relativa di creazione e menu azioni in alto a destra se autorizzato), badge di stato ("Aperto" con scadenza relativa oppure "Chiuso"), badge "Scelta multipla" se attivo, domanda e descrizione.

#### Scenario: Sondaggio aperto con scadenza
- **WHEN** un membro visualizza un sondaggio aperto con scelta multipla e scadenza futura
- **THEN** la scheda mostra l'intestazione uniforme ai post, i badge "Aperto" con la scadenza relativa e "Scelta multipla"

#### Scenario: Sondaggio chiuso
- **WHEN** un membro visualizza un sondaggio chiuso manualmente o scaduto
- **THEN** la scheda mostra il badge "Chiuso"

#### Scenario: Autore senza avatar
- **WHEN** l'autore non ha un avatar oppure la firma del suo URL fallisce
- **THEN** la scheda mostra le iniziali e nome e domanda restano leggibili

#### Scenario: Contenuti lunghi
- **WHEN** domanda, descrizione o etichette delle opzioni contengono righe lunghe o a capo
- **THEN** il testo viene reso come testo, gli a capo delle descrizioni restano visibili e non c'è overflow orizzontale a 320 CSS pixel

### Requirement: Votazione dalla scheda
Su un sondaggio aperto le opzioni MUST essere selezionabili con chiara distinzione visiva dello stato selezionato (bordo/sfondo evidenziato e indicatore grafico oltre ad `aria-pressed`): a scelta singola la selezione registra subito il voto e permette di cambiarlo oppure di deselezionarlo ritirandolo; a scelta multipla la selezione è temporanea fino al pulsante "Salva voto". Su un sondaggio chiuso le opzioni MUST essere solo visualizzate.

#### Scenario: Scelta singola immediata
- **WHEN** il membro seleziona un'opzione di un sondaggio aperto a scelta singola
- **THEN** il voto viene registrato subito e la scheda evidenzia visivamente l'opzione selezionata e aggiorna i risultati

#### Scenario: Cambio e ritiro nella scelta singola
- **WHEN** il membro seleziona un'altra opzione oppure l'opzione già votata
- **THEN** il voto viene sostituito oppure ritirato

#### Scenario: Scelta multipla
- **WHEN** il membro seleziona due opzioni di un sondaggio a scelta multipla e preme "Salva voto"
- **THEN** i due voti vengono registrati; senza "Salva voto" nessun voto cambia

#### Scenario: Scadenza trascorsa con la pagina aperta
- **WHEN** la scadenza di un sondaggio trascorre mentre la pagina è aperta e il membro tenta di votare
- **THEN** la scheda mostra l'errore leggibile e passa allo stato chiuso

#### Scenario: Voto fallito
- **WHEN** la richiesta di voto fallisce per un errore di rete o del database
- **THEN** la scheda mostra un errore accessibile e i risultati precedenti restano visibili

#### Scenario: Uso con tastiera
- **WHEN** il membro usa la scheda con la tastiera
- **THEN** le opzioni sono raggiungibili, lo stato di selezione è esposto alle tecnologie assistive e non c'è overflow orizzontale a 320 CSS pixel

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
