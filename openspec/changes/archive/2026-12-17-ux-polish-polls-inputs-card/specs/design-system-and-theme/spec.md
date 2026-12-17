## ADDED Requirements

### Requirement: Campi descrittivi auto-espandibili
I campi testuali descrittivi dell'interfaccia (Bio, contenuto QR della tessera, domanda/nome evento e descrizione dei sondaggi, descrizione degli eventi del calendario e testo dei post in creazione e modifica) MUST adattare dinamicamente la propria altezza al contenuto su tutti i browser supportati, espandendosi e contraendosi senza superare un tetto massimo generoso oltre il quale scorre internamente. L'editor Markdown degli appunti MUST restare ad altezza fissa con scorrimento interno.

#### Scenario: Espansione e contrazione durante la digitazione
- **WHEN** un utente digita, incolla o cancella più righe in Bio, contenuto QR della tessera, domanda o descrizione di un sondaggio, descrizione di un evento o testo di un post
- **THEN** il campo cresce verticalmente per mostrare il testo senza scrollbar interna fino al limite massimo di altezza e si riduce nuovamente quando il testo viene cancellato

#### Scenario: Adattamento su contenuti precompilati, rivelati o al ridimensionamento
- **WHEN** un form viene aperto con testo già presente (modifica profilo, utente, post, sondaggio o evento), un composer espandibile viene aperto da stato compresso oppure la larghezza del viewport cambia fino a 320 CSS pixel
- **THEN** l'altezza del campo si adegua immediatamente al testo avvolto alla nuova larghezza senza overflow orizzontale

#### Scenario: Esclusione dell'editor degli appunti
- **WHEN** un utente scrive o modifica un appunto lungo nell'editor Markdown (`/notes/new`, `/notes/[id]/edit`, `/admin/notes/merge`)
- **THEN** la textarea dell'editor mantiene la propria altezza fissa/ridimensionabile con scorrimento interno e non si espande automaticamente al crescere del documento
