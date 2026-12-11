# Spec Delta: calendar-events

## ADDED Requirements

### Requirement: Lettura del mese allineata alla finalizzazione
Nel caricamento di `/calendar` il sistema MUST leggere il mese e i relativi dettagli in parallelo alla finalizzazione dei sondaggi evento e, se la finalizzazione ha modificato qualcosa, MUST rileggere prima di rispondere, così che eventi, votanti e sondaggi in pareggio mostrati corrispondano sempre allo stato successivo alla finalizzazione.

#### Scenario: Nessuna finalizzazione da eseguire
- **WHEN** un membro oppure un admin apre `/calendar` e non esistono sondaggi evento scaduti da finalizzare
- **THEN** il mese viene letto una sola volta e gli eventi mostrati sono quelli correnti

#### Scenario: Evento creato dalla finalizzazione
- **WHEN** un membro apre `/calendar` nel mese in cui un sondaggio evento appena scaduto ha una data vincente
- **THEN** l'evento con i relativi votanti compare nel calendario già al primo caricamento della pagina

#### Scenario: Pareggio visibile agli admin
- **WHEN** un admin apre `/calendar` mentre un sondaggio evento appena scaduto è in pareggio
- **THEN** il riquadro dei sondaggi evento in pareggio da decidere include subito quel sondaggio

#### Scenario: Mese richiesto nell'indirizzo
- **WHEN** un membro apre `/calendar?mese=...` oppure `/calendar?giorno=...`
- **THEN** la pagina mostra il mese e il giorno richiesti anche quando la finalizzazione ha imposto una seconda lettura
