# Spec Delta

## MODIFIED Requirements

### Requirement: Composer unico con switch
Il composer della home SHALL presentarsi in stato compatto sopra il feed e aprirsi su richiesta su "Post" oppure "Sondaggio", mostrando un solo composer alla volta. Il testo già inserito nell'altro composer MUST essere conservato quando il membro cambia scheda o richiude e riapre il composer.

#### Scenario: Feed visibile sopra la piega
- **WHEN** il membro apre la home `/`
- **THEN** vede il trigger compatto di creazione in cima al feed e i primi contenuti del feed risultano subito raggiungibili senza scorrere un form aperto

#### Scenario: Cambio di contenuto
- **WHEN** il membro espande il composer e passa da Post a Sondaggio
- **THEN** il composer del post viene nascosto e compare quello del sondaggio con domanda, opzioni, scelta multipla e scadenza

#### Scenario: Bozze conservate
- **WHEN** il membro scrive un testo nel composer del post, passa a Sondaggio e torna a Post
- **THEN** il testo scritto è ancora presente

#### Scenario: Pubblicazione con un filtro che la esclude
- **WHEN** il membro pubblica un contenuto mentre è attivo un filtro che non lo include
- **THEN** la pubblicazione riesce e un messaggio indica quale filtro mostra il contenuto

## ADDED Requirements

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
