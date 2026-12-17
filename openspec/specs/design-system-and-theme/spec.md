# design-system-and-theme Specification

## Purpose

Definisce l'identità visiva di SdC Tessera con tipografia dedicata, icone vettoriali, token semantici per temi Light e Dark senza flash al caricamento, gerarchia coerente dei controlli e dialoghi di conferma in-app accessibili.

## Requirements

### Requirement: Tema Light e Dark configurabile senza flash al caricamento
L'applicazione MUST supportare i modi di visualizzazione `Sistema`, `Chiaro` e `Scuro`, usando `Sistema` come valore predefinito tramite `prefers-color-scheme`. Una scelta esplicita MUST persistere localmente ed essere applicata prima del primo paint per evitare sfarfallii di tema.

#### Scenario: Prima visita con preferenza di sistema scura
- **WHEN** un utente senza preferenza salvata apre l'app con sistema operativo in modalità scura
- **THEN** l'interfaccia viene resa immediatamente in modalità scura senza mostrare prima superfici chiare

#### Scenario: Cambio manuale di tema
- **WHEN** l'utente seleziona `Scuro` oppure `Chiaro` dal selettore del tema
- **THEN** l'intera interfaccia e il colore della barra di sistema si aggiornano subito e la scelta resta attiva al ricaricamento

#### Scenario: Ripristino su Sistema
- **WHEN** l'utente seleziona `Sistema`
- **THEN** l'app torna a seguire automaticamente le impostazioni di aspetto del dispositivo

### Requirement: Token semantici e gerarchia visiva dei controlli
L'interfaccia MUST adottare token semantici per superfici, bordi, testi primari e secondari, accenti e azioni distruttive, con tipografia dedicata, icone vettoriali e varianti distinte per pulsanti primari, secondari, ghost e distruttivi. Tutti i testi e i controlli interattivi MUST mantenere contrasto accessibile in entrambi i temi.

#### Scenario: Distinzione tra azione primaria e distruttiva
- **WHEN** un pannello o una card mostra insieme un'azione di conferma e un'azione di eliminazione
- **THEN** l'azione di eliminazione usa lo stile semantico distruttivo distinto dal pulsante primario

#### Scenario: Leggibilità in Light e Dark mode
- **WHEN** l'utente visualizza feed, form, badge e stati di errore in tema chiaro o scuro
- **THEN** superfici, bordi, testi secondari e anelli di focus restano chiaramente leggibili

### Requirement: Dialogo di conferma in-app accessibile
Ogni operazione distruttiva attivata dall'utente MUST richiedere conferma tramite un dialogo modale in-app accessibile (`role="alertdialog"`) al posto di `window.confirm()`. Il dialogo MUST gestire il focus, chiudersi con `Escape` o clic sullo sfondo e consentire di annullare senza effetti collaterali.

#### Scenario: Conferma dell'eliminazione dal dialogo
- **WHEN** l'utente attiva un'azione distruttiva e conferma nel dialogo modale
- **THEN** l'operazione viene eseguita e il dialogo si chiude

#### Scenario: Annullamento tramite pulsante, Escape o sfondo
- **WHEN** l'utente preme "Annulla", il tasto `Escape` oppure tocca lo sfondo esterno al dialogo
- **THEN** il dialogo si chiude, il focus torna al controllo di origine e nessun dato viene modificato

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
