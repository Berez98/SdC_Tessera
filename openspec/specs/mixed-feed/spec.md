# mixed-feed Specification

## Purpose

Unico feed cronologico del gruppo che alterna post e sondaggi, con paginazione a cursore stabile, filtro per tipo, composer unico e caricamento in batch dei dettagli dei sondaggi e degli avatar della pagina.

## Requirements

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

### Requirement: Lightbox foto safe-area e chiusura da sfondo
Il lightbox a schermo intero per le foto dei post MUST posizionare il pulsante di chiusura rispettando `env(safe-area-inset-top)` e consentire la chiusura tramite tasto `Escape`, pulsante "Chiudi" oppure clic/tocco sullo sfondo esterno all'immagine.

#### Scenario: Chiusura toccando lo sfondo
- **WHEN** il membro apre una foto nel lightbox e tocca l'area esterna all'immagine
- **THEN** il lightbox si chiude e il focus torna al pulsante della foto

#### Scenario: Conferma eliminazione post tramite dialogo in-app
- **WHEN** autore o amministratore sceglie "Elimina" su un post
- **THEN** compare il dialogo accessibile `ConfirmDialog` e il post viene eliminato solo dopo conferma esplicita

### Requirement: Banner installazione PWA e filtri feed rifiniti
La barra filtri del feed MUST adottare uno stile a controllo segmentato con stato attivo chiaramente leggibile in Light e Dark mode. Il banner `InstallPwaBanner` MUST fornire indicazioni visive chiare per l'installazione su iOS (icona Condividi) e il pulsante diretto su Android/desktop.

#### Scenario: Guida installazione su iOS Safari
- **WHEN** un utente iOS non in modalità standalone vede il banner di installazione
- **THEN** visualizza i passaggi illustrati con l'icona Condividi e può chiudere il banner

### Requirement: Pagina profilo limitata ai post
La pagina `/u/[username]` MUST continuare a elencare soltanto i post dell'utente, senza sondaggi e senza barra filtri; il numero di post nell'intestazione MUST contare solo i post.

#### Scenario: Profilo con post e sondaggi
- **WHEN** un membro apre il profilo di un utente che ha pubblicato sia post sia sondaggi
- **THEN** vede soltanto i post e un conteggio pari ai soli post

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
