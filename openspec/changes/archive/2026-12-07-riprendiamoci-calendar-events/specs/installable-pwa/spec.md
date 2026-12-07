# Spec Delta: installable-pwa

## MODIFIED Requirements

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
