# installable-pwa Specification

## Purpose

Rendere la web app installabile sulla schermata Home di iOS (16.4+) e Android come applicazione autonoma, con manifest, icone, metadati Apple e un Service Worker minimalista che non interferisca con le rotte autenticate.

## Requirements

### Requirement: Manifest dell'applicazione web
L'app MUST esporre un manifest al percorso `/manifest.webmanifest` con nome `"Riprendiamoci"`, nome breve `"Riprendiamoci"`, descrizione `"La community Riprendiamoci"`, `start_url` e `scope` pari a `/`, visualizzazione `standalone`, orientamento `portrait`, colore di sfondo e colore del tema, e MUST dichiarare le icone 192x192, 512x512 e una 512x512 con scopo `maskable`.

#### Scenario: Lettura del manifest
- **WHEN** il browser richiede `/manifest.webmanifest`
- **THEN** riceve un manifest con `name` e `short_name` pari a `"Riprendiamoci"`, i campi richiesti e avvia l'app da `/` in modalità autonoma e orientamento portrait

#### Scenario: Icone dichiarate
- **WHEN** il browser richiede le icone dichiarate nel manifest
- **THEN** ottiene immagini PNG esistenti alle dimensioni dichiarate

### Requirement: Metadati di installazione Apple
Le pagine dell'app MUST includere il titolo del documento `"Riprendiamoci"` e i metadati per iOS: app capace di funzionare standalone, titolo Apple `"Riprendiamoci"`, stile della barra di stato predefinito e un'icona Apple da 180x180 pixel raggiungibile senza autenticazione.

#### Scenario: Titolo nella tab del browser
- **WHEN** un utente apre qualsiasi pagina dell'app in un browser
- **THEN** la tab del browser mostra `"Riprendiamoci"`

#### Scenario: Aggiunta alla schermata Home su iOS
- **WHEN** un utente su iOS usa "Aggiungi alla schermata Home"
- **THEN** l'app suggerisce il nome `"Riprendiamoci"`, si apre senza barra del browser e mostra l'icona Apple dedicata

### Requirement: Service Worker senza caching
Il Service Worker MUST registrarsi con scope `/`, attivarsi subito dopo l'installazione e prendere controllo delle pagine già aperte. Non MUST intercettare né mettere in cache le richieste di pagine, API o risorse autenticate, che MUST passare normalmente alla rete.

#### Scenario: Nuova versione del Service Worker
- **WHEN** viene pubblicata una nuova versione del Service Worker
- **THEN** quella versione si attiva al caricamento successivo senza attendere la chiusura delle schede

#### Scenario: Pagina autenticata
- **WHEN** il Service Worker è attivo e il membro apre una pagina o invoca una Action
- **THEN** la richiesta raggiunge il server e la risposta non viene salvata in cache

### Requirement: Aggiornamento immediato del Service Worker
`/sw.js` MUST essere servito con `Content-Type: application/javascript; charset=utf-8`, `Cache-Control: no-cache, no-store, must-revalidate` e `X-Content-Type-Options: nosniff`.

#### Scenario: Intestazioni della risposta
- **WHEN** il browser richiede `/sw.js`
- **THEN** la risposta contiene le tre intestazioni richieste

#### Scenario: Nessuna cache intermedia
- **WHEN** il file del Service Worker viene modificato e ridistribuito
- **THEN** alla richiesta successiva arriva la nuova versione, non una copia in cache

### Requirement: Risorse PWA pubbliche
Manifest, Service Worker, icone e icona Apple MUST essere serviti a qualsiasi visitatore, anche senza sessione, senza redirect al login; le rotte applicative MUST continuare a richiedere l'autenticazione.

#### Scenario: Service Worker senza sessione
- **WHEN** un browser senza sessione richiede `/sw.js` per aggiornare il Service Worker
- **THEN** riceve il file e non un redirect a `/login`

#### Scenario: Manifest e icone senza sessione
- **WHEN** un browser senza sessione richiede `/manifest.webmanifest`, `/icons/icon-192.png` o `/apple-touch-icon.png`
- **THEN** riceve la risorsa senza redirect

#### Scenario: Rotta applicativa
- **WHEN** un browser senza sessione richiede `/settings/profile`
- **THEN** viene reindirizzato a `/login` come prima

### Requirement: Banner di installazione in Home
In cima alla home MUST comparire un banner di installazione intitolato `"Installa Riprendiamoci"` solo quando l'app non è in modalità autonoma e il banner non è stato chiuso in precedenza; la chiusura MUST essere ricordata nel browser.

#### Scenario: App già installata
- **WHEN** l'app è aperta in modalità autonoma
- **THEN** il banner non compare

#### Scenario: Banner chiuso
- **WHEN** il membro chiude il banner e ricarica la pagina
- **THEN** il banner non compare di nuovo

#### Scenario: Browser non installato
- **WHEN** un membro apre la home dal browser senza installare l'app e non ha chiuso il banner
- **THEN** il banner `"Installa Riprendiamoci"` compare in cima alla pagina

### Requirement: Installazione diretta su Android
Quando il browser espone la richiesta di installazione, il banner MUST mostrare un pulsante "Installa app" che avvia la procedura di installazione nativa; dopo l'installazione il banner MUST scomparire.

#### Scenario: Pulsante di installazione
- **WHEN** il membro su Chrome Android preme "Installa app"
- **THEN** si apre la finestra di installazione nativa del browser

#### Scenario: Installazione completata
- **WHEN** il membro completa l'installazione
- **THEN** il banner non compare più

### Requirement: Istruzioni di installazione su iOS
Su iOS Safari il banner MUST mostrare istruzioni in due passi: toccare l'icona Condividi in basso, poi scegliere "Aggiungi alla schermata Home" per attivare le notifiche.

#### Scenario: Safari su iOS
- **WHEN** un membro apre la home da Safari su iOS senza installare l'app
- **THEN** il banner riporta i due passi e nessun pulsante "Installa app"

### Requirement: Banner accessibile
Il banner MUST essere utilizzabile con la tastiera e a 320 CSS pixel senza overflow orizzontale, e il pulsante di chiusura MUST avere un nome accessibile.

#### Scenario: Layout a 320 pixel
- **WHEN** il banner è visualizzato in una finestra di 320 CSS pixel
- **THEN** testo, pulsante di chiusura ed eventuali pulsanti restano all'interno della larghezza senza scorrimento orizzontale

#### Scenario: Uso con la tastiera
- **WHEN** il membro naviga il banner con la tastiera
- **THEN** pulsante di chiusura e pulsanti presenti sono raggiungibili e attivabili
