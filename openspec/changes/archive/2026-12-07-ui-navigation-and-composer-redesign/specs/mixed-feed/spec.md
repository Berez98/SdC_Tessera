# Spec Delta

## ADDED Requirements

### Requirement: Schede separate per Post e Sondaggi
L'applicazione MUST separare post e sondaggi in due schede distinte: `/` per i soli post con il relativo composer dedicato e `/polls` per i soli sondaggi con il relativo composer dedicato. Entrambe le schede MUST essere raggiungibili direttamente dalla navigazione principale web e mobile; gli indirizzi legacy `/?filter=poll` e `/?compose=poll` MUST reindirizzare verso `/polls` (conservando `compose=poll` se presente) e le notifiche push per nuovi sondaggi MUST puntare a `/polls`.

#### Scenario: Apertura della scheda Post
- **WHEN** un membro autenticato apre `/`
- **THEN** vede l'elenco dei soli post con il trigger del solo composer post (`Nuovo post`) e nessuna barra filtri né sondaggi

#### Scenario: Apertura della scheda Sondaggi
- **WHEN** un membro autenticato apre `/polls`
- **THEN** vede l'elenco dei soli sondaggi con il trigger del solo composer sondaggi (`Nuovo sondaggio`) e nessun post

#### Scenario: Reindirizzamento retrocompatibile verso Sondaggi
- **WHEN** un membro apre `/?filter=poll` oppure `/?compose=poll`
- **THEN** viene reindirizzato automaticamente a `/polls` (o `/polls?compose=poll` quando è richiesto il composer)

#### Scenario: Notifica push per nuovo sondaggio
- **WHEN** viene inviata una notifica push per la creazione di un nuovo sondaggio
- **THEN** il collegamento associato alla notifica punta a `/polls`

## MODIFIED Requirements

### Requirement: Feed misto ordinato e paginato
I feed delle schede `/` (solo post) e `/polls` (solo sondaggi) SHALL restituire pagine di massimo 20 elementi ordinate per data di creazione decrescente e id decrescente a parità di data. Il cursore MUST includere entrambi i valori e la paginazione successiva MUST restare limitata al tipo della scheda corrente.

#### Scenario: Timestamp uguali e pagine successive
- **WHEN** più elementi nella stessa scheda condividono lo stesso timestamp e l'utente carica la pagina successiva
- **THEN** nessun elemento viene saltato o duplicato e ogni pagina contiene al massimo 20 elementi

#### Scenario: Filtro per tipo
- **WHEN** il membro apre la scheda Post (`/`) oppure la scheda Sondaggi (`/polls`)
- **THEN** la pagina restituisce soltanto elementi di quel tipo e "Carica altri" prosegue solo su quel tipo

#### Scenario: Elemento eliminato tra le letture
- **WHEN** un elemento della pagina viene eliminato tra la lettura degli id e quella dei dettagli
- **THEN** viene omesso dalla pagina e il cursore resta calcolato sugli id letti, senza salti nella pagina successiva

#### Scenario: Fine feed ed errori
- **WHEN** non esistono altri elementi oppure una lettura fallisce
- **THEN** la fine dell'elenco viene distinta da un errore, e un errore non viene rappresentato come lista vuota

## REMOVED Requirements

### Requirement: Barra filtri del feed
**Reason**: Post e sondaggi hanno ora due schede e rotte separate (`/` e `/polls`), rendendo superflua la barra filtri `Tutti / Post / Sondaggi`.
**Migration**: Usare i collegamenti diretti di navigazione verso `/` ("Post") e `/polls` ("Sondaggi"); `/?filter=poll` reindirizza automaticamente a `/polls`.

### Requirement: Composer unico con switch
**Reason**: Ogni scheda espone il proprio composer dedicato (solo post in `/`, solo sondaggio in `/polls`), eliminando lo switch duale nella home.
**Migration**: Aprire `/` per creare un nuovo post oppure `/polls` per creare un nuovo sondaggio.
