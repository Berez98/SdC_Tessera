# Spec Delta: mixed-feed

## ADDED Requirements

### Requirement: Lettura della scheda Sondaggi allineata alla finalizzazione
Nel caricamento della prima pagina della scheda `/polls` il sistema MUST eseguire in parallelo alla finalizzazione dei sondaggi evento le letture che la finalizzazione non modifica (identificatori della pagina e post) e MUST leggere i dettagli dei sondaggi soltanto dopo la fine della finalizzazione, così che lo stato mostrato sia sempre quello successivo alla finalizzazione.

#### Scenario: Nessun sondaggio da finalizzare
- **WHEN** un membro apre `/polls` e non esistono sondaggi evento scaduti da finalizzare
- **THEN** l'elenco dei sondaggi viene mostrato con lo stato corrente e ciascuna lettura viene eseguita una sola volta

#### Scenario: Sondaggio finalizzato durante il caricamento
- **WHEN** un membro apre `/polls` mentre un sondaggio evento è appena scaduto
- **THEN** quel sondaggio compare già nello stato risultante dalla finalizzazione (`resolved`, `tie_pending` oppure `no_votes`) con l'eventuale evento collegato

#### Scenario: Letture indipendenti in parallelo
- **WHEN** viene caricata la prima pagina di `/polls`
- **THEN** la lettura degli identificatori della pagina e quella dei post non attendono la fine della finalizzazione, mentre la lettura dei dettagli dei sondaggi viene eseguita soltanto dopo

#### Scenario: Pagina successiva della scheda
- **WHEN** un membro attiva "Carica altri" sulla scheda `/polls`
- **THEN** la pagina restituisce soltanto sondaggi successivi al cursore e le schede già mostrate non cambiano
