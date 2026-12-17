# membership-card Specification

## Purpose

Presentare il profilo di ogni membro come la tessera del gruppo: riconoscibile dal simbolo e dal nome del gruppo, con i dati anagrafici, la descrizione e un QR code leggibile dagli scanner.

## Requirements

### Requirement: Tessera in cima alla pagina profilo
La pagina `/u/[username]` MUST mostrare in cima una tessera fedeltà con fascia tema sottile, simbolo del gruppo, nome «Riprendiamoci», etichetta «Tessera», badge `Admin` per gli admin, avatar o iniziali, nome, `@username`, bio, QR code in zona dedicata (affiancata su `sm+`, centrata su mobile, assente senza QR), data di iscrizione, numero di post e azione contestuale.

#### Scenario: Tessera di un membro con dati completi
- **WHEN** un membro autenticato apre `/u/<username>` di un profilo con avatar, nome e cognome valorizzati e bio
- **THEN** vede la tessera fedeltà compatta con fascia tema sottile, logo, «Riprendiamoci» e «Tessera», avatar, nome e cognome, `@username`, bio, data di iscrizione e numero di post, senza badge `Admin`

#### Scenario: Tessera con QR code su desktop e mobile
- **WHEN** un membro autenticato apre `/u/<username>` di un profilo che ha anche un contenuto QR
- **THEN** vede il QR code su sfondo bianco nella sua zona dedicata accanto a identità e bio su `sm+` (o centrato sotto un divisore tratteggiato su 320 CSS pixel), sopra la fascia inferiore compatta con data di iscrizione, numero di post e azione contestuale, senza spazio vuoto accanto al QR

#### Scenario: Profilo senza QR code
- **WHEN** un membro autenticato apre il profilo di un membro privo di contenuto QR
- **THEN** la tessera non mostra alcuna zona QR, divisore dedicato o segnaposto vuoto, mantenendo il corpo dell'identità a piena larghezza e la fascia inferiore con data di iscrizione e numero di post

#### Scenario: Profilo minimale
- **WHEN** un membro autenticato apre il profilo di un membro senza avatar e senza bio
- **THEN** la tessera mostra le iniziali al posto dell'avatar e nessun blocco vuoto per la bio; nome, `@username`, data di iscrizione e numero di post restano presenti

#### Scenario: Amministratore
- **WHEN** un membro autenticato apre il profilo di un membro con ruolo `admin`
- **THEN** la tessera mostra il badge `Admin` nell'intestazione

#### Scenario: Contenuto della pagina preservato
- **WHEN** la pagina profilo viene resa con la tessera
- **THEN** pulsante contestuale, elenco paginato dei post, pagina 404 per username inesistente e distinzione tra errore di lettura e profilo inesistente restano quelli definiti da `user-profiles` e `mixed-feed`

### Requirement: Tessera nei temi colore e nella larghezza minima
La tessera MUST usare il tema colore del profilo per fascia, bordo avatar, badge e pulsante contestuale. Testi e controlli della tessera MUST mantenere contrasto leggibile in Light e Dark mode e la tessera MUST restare a 320 CSS pixel senza overflow orizzontale, anche con bio lunga e nomi lunghi.

#### Scenario: Tema del profilo
- **WHEN** la tessera viene resa per un profilo con tema `emerald`, in Light e in Dark mode
- **THEN** fascia, bordo avatar, badge e pulsante usano il colore del tema `emerald` e i testi restano leggibili

#### Scenario: Larghezza minima
- **WHEN** la tessera viene resa a 320 CSS pixel con una bio di 300 caratteri e nomi di 60 caratteri
- **THEN** nessun elemento esce dalla tessera e la pagina non ha scorrimento orizzontale

### Requirement: Nome e cognome sulla tessera
Quando `first_name` e `last_name` del profilo sono entrambi valorizzati la tessera MUST mostrarli con le etichette «Nome» e «Cognome»; in ogni altro caso MUST mostrare il nome visualizzato come nome unico, senza etichette. Il nome della tessera MUST essere il titolo principale della pagina.

#### Scenario: Nome e cognome valorizzati
- **WHEN** un profilo ha `first_name` e `last_name` valorizzati
- **THEN** la tessera mostra le etichette «Nome» e «Cognome» con i rispettivi valori e il titolo principale è «<nome> <cognome>»

#### Scenario: Campi non compilati
- **WHEN** un profilo ha `first_name` e `last_name` nulli
- **THEN** la tessera mostra il nome visualizzato come titolo principale, senza le etichette «Nome» e «Cognome»

#### Scenario: Solo uno dei due campi
- **WHEN** un profilo ha valorizzato solo uno tra `first_name` e `last_name`
- **THEN** la tessera mostra il nome visualizzato come titolo principale, senza etichette né mescolanze con il campo valorizzato

### Requirement: QR code della tessera
Se il profilo ha un contenuto QR, la tessera MUST mostrare un QR code che codifica esattamente quel contenuto come immagine non interattiva, nitida a qualunque zoom, con moduli scuri su sfondo bianco e zona di quiete di quattro moduli, identica in Light e Dark mode e per qualunque tema colore. Il contenuto MUST essere trattato come testo: MUST NOT diventare un link né essere interpretato come HTML.

#### Scenario: Contenuto impostato
- **WHEN** un admin ha impostato il contenuto QR di un membro e un autenticato apre la sua tessera
- **THEN** la tessera mostra il QR code e uno scanner ottiene esattamente il contenuto impostato

#### Scenario: Contenuto assente
- **WHEN** il profilo non ha un contenuto QR
- **THEN** la tessera non mostra alcun QR code né un segnaposto

#### Scenario: Contenuto con caratteri non ASCII
- **WHEN** il contenuto QR contiene lettere accentate o altri caratteri non ASCII
- **THEN** lo scanner ottiene gli stessi caratteri, non una versione troncata o sostituita

#### Scenario: Tema scuro o colore chiaro
- **WHEN** la tessera viene resa in Dark mode oppure con un tema colore chiaro, per esempio `amber`
- **THEN** il QR code resta con moduli scuri su sfondo bianco e la zona di quiete resta bianca

#### Scenario: Contenuto che somiglia a un link o a markup
- **WHEN** il contenuto QR è un testo che somiglia a un URL oppure contiene markup
- **THEN** la tessera non crea alcun collegamento cliccabile né interpreta il markup

#### Scenario: Inquadratura dallo schermo di un telefono
- **WHEN** la tessera viene resa a 320 CSS pixel su uno schermo ad alta densità di pixel con un contenuto di 100 caratteri
- **THEN** il QR code inquadrato dallo schermo viene decodificato correttamente

### Requirement: QR code accessibile
Il QR code MUST avere un nome accessibile che lo identifichi e MUST rendere il proprio contenuto disponibile come testo agli assistenti tecnologici, così che chi non può scansionarlo possa comunque leggerlo.

#### Scenario: Lettura con assistente vocale
- **WHEN** un assistente vocale raggiunge il QR code della tessera
- **THEN** lo annuncia come immagine «QR code della tessera» e rende disponibile il testo del contenuto
