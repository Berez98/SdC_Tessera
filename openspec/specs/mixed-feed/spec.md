# mixed-feed Specification

## Purpose

Unico feed cronologico del gruppo che alterna post e sondaggi, con paginazione a cursore stabile, filtro per tipo, composer unico e caricamento in batch dei dettagli dei sondaggi e degli avatar della pagina.

## Requirements

### Requirement: Feed misto ordinato e paginato
Il feed principale SHALL restituire pagine di massimo 20 elementi tra post e sondaggi, ordinate per data di creazione decrescente e id decrescente a parità di data. Il cursore MUST includere entrambi i valori; un filtro opzionale per tipo MUST limitare la pagina ai soli post, ai soli sondaggi oppure a entrambi.

#### Scenario: Timestamp uguali e pagine successive
- **WHEN** più elementi condividono lo stesso timestamp e l'utente carica la pagina successiva
- **THEN** nessun elemento viene saltato o duplicato e ogni pagina contiene al massimo 20 elementi

#### Scenario: Filtro per tipo
- **WHEN** l'utente applica il filtro Post oppure Sondaggi
- **THEN** la pagina restituisce soltanto elementi di quel tipo e "Carica altri" prosegue solo su quel tipo

#### Scenario: Elemento eliminato tra le letture
- **WHEN** un elemento della pagina viene eliminato tra la lettura degli id e quella dei dettagli
- **THEN** viene omesso dalla pagina e il cursore resta calcolato sugli id letti, senza salti nella pagina successiva

#### Scenario: Fine feed ed errori
- **WHEN** non esistono altri elementi oppure una lettura fallisce
- **THEN** la fine del feed viene distinta da un errore, e un errore non viene rappresentato come lista vuota

### Requirement: Dettagli dei sondaggi caricati in batch
Per i sondaggi presenti nella pagina il sistema MUST caricare opzioni, voti con nome, username e avatar dei votanti e conteggi, e MUST richiedere in un'unica chiamata gli URL firmati di tutti gli avatar della pagina, compresi autori di post e sondaggi e votanti.

#### Scenario: Pagina con più sondaggi
- **WHEN** una pagina contiene più sondaggi con più votanti
- **THEN** ogni scheda riceve le proprie opzioni nell'ordine di posizione, i propri votanti e i propri conteggi

#### Scenario: Firma unica degli avatar
- **WHEN** la pagina contiene più avatar distinti, tra autori di post, autori di sondaggi e votanti
- **THEN** gli URL vengono richiesti insieme per i soli percorsi distinti, con una sola chiamata per il bucket `avatars`

#### Scenario: Nessun avatar
- **WHEN** la pagina non contiene alcun avatar
- **THEN** non viene effettuata alcuna richiesta di firma per gli avatar

#### Scenario: Firma fallita
- **WHEN** la firma di un avatar fallisce
- **THEN** quell'avatar mostra le iniziali e il resto della pagina resta disponibile

### Requirement: Barra filtri del feed
Sopra l'elenco del feed SHALL comparire una barra compatta con le opzioni "Tutti", "Post" e "Sondaggi". Il filtro MUST restare nell'indirizzo della pagina, così da essere conservato al ricaricamento e nei collegamenti; un valore non ammesso MUST equivalere a "Tutti".

#### Scenario: Selezione del filtro
- **WHEN** il membro sceglie "Sondaggi"
- **THEN** l'elenco viene ricaricato con i soli sondaggi e l'indirizzo della pagina conserva il filtro

#### Scenario: Ricaricamento con filtro nell'indirizzo
- **WHEN** il membro ricarica la pagina con un filtro valido nell'indirizzo
- **THEN** la barra mostra il filtro attivo e l'elenco è già filtrato al primo rendering

#### Scenario: Valore non ammesso
- **WHEN** l'indirizzo contiene un filtro diverso da `all`, `post` e `poll`
- **THEN** la pagina si comporta come "Tutti"

#### Scenario: Paginazione con filtro
- **WHEN** il membro preme "Carica altri" con un filtro attivo
- **THEN** vengono aggiunti solo elementi di quel tipo più vecchi del cursore

### Requirement: Composer unico con switch
Il composer della home SHALL mostrare in cima uno switch compatto tra "Post" e "Sondaggio" che mostra un solo composer alla volta. Il testo già inserito nell'altro composer MUST essere conservato quando il membro torna indietro.

#### Scenario: Cambio di contenuto
- **WHEN** il membro passa da Post a Sondaggio
- **THEN** il composer del post viene nascosto e compare quello del sondaggio con domanda, opzioni, scelta multipla e scadenza

#### Scenario: Bozze conservate
- **WHEN** il membro scrive un testo nel composer del post, passa a Sondaggio e torna a Post
- **THEN** il testo scritto è ancora presente

#### Scenario: Pubblicazione con un filtro che la esclude
- **WHEN** il membro pubblica un contenuto mentre è attivo un filtro che non lo include
- **THEN** la pubblicazione riesce e un messaggio indica quale filtro mostra il contenuto

### Requirement: Pagina profilo limitata ai post
La pagina `/u/[username]` MUST continuare a elencare soltanto i post dell'utente, senza sondaggi e senza barra filtri; il numero di post nell'intestazione MUST contare solo i post.

#### Scenario: Profilo con post e sondaggi
- **WHEN** un membro apre il profilo di un utente che ha pubblicato sia post sia sondaggi
- **THEN** vede soltanto i post e un conteggio pari ai soli post
