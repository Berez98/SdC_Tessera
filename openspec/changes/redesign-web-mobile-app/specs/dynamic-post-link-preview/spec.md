# Spec Delta

## MODIFIED Requirements

### Requirement: Riconoscimento automatico di link nel testo del post
Il composer del post e il form di modifica inline MUST offrire un unico campo di testo senza un input URL separato. Quando l'utente incolla o digita un URL `http://` o `https://` valido nel testo, l'applicazione MUST rilevare automaticamente il primo collegamento valido, senza la punteggiatura finale estranea: pubblico per le altre origini, interno all'app quando ha la stessa origine dell'applicazione. Il server MUST classificare i link interni come appunto, evento o altra pagina.

#### Scenario: Incolla di un link nel testo
- **WHEN** l'utente incolla o digita un URL HTTP/HTTPS valido nel testo del post (anche seguito da punteggiatura finale)
- **THEN** l'applicazione estrae automaticamente il link pulito senza richiedere l'inserimento in un campo separato

#### Scenario: Nessun URL valido presente
- **WHEN** il testo contiene soltanto parole comuni oppure schemi non ammessi (ad esempio `javascript:` o `ftp:`)
- **THEN** nessun link viene rilevato e non viene avviata alcuna richiesta di anteprima

#### Scenario: Link a un appunto dell'app
- **WHEN** il testo contiene l'indirizzo assoluto di un appunto dell'app (`/notes/<id>`) con la stessa origine dell'applicazione
- **THEN** il link viene rilevato e classificato come link interno a un appunto

#### Scenario: Link a un evento dell'app
- **WHEN** il testo contiene l'indirizzo assoluto di un evento del calendario dell'app (`/calendar/<id>`) con la stessa origine dell'applicazione
- **THEN** il link viene rilevato e classificato come link interno a un evento

#### Scenario: Link a un'altra pagina dell'app
- **WHEN** il testo contiene un indirizzo con la stessa origine dell'applicazione che non punta a un appunto né a un evento
- **THEN** il link viene classificato come interno all'app senza oggetto collegato

#### Scenario: URL di altre origini su host non pubblici
- **WHEN** il testo contiene un URL di un'altra origine su un host locale o privato
- **THEN** non viene considerato un link interno e non viene avviata alcuna anteprima

### Requirement: Anteprima dinamica OpenGraph durante la composizione
Al rilevamento di un URL valido nel composer o nella modifica, l'applicazione MUST richiedere tramite azione autenticata l'anteprima del link e mostrarla inline in una card cliccabile: OpenGraph con recupero protetto da SSRF per i link esterni, titolo e contesto dell'oggetto collegato per i link interni a un appunto o a un evento, letti con i permessi dell'utente. L'anteprima MUST poter essere rimossa senza cancellare il testo e le risposte fuori ordine MUST essere ignorate.

#### Scenario: Anteprima OpenGraph disponibile
- **WHEN** l'URL rilevato è esterno e restituisce metadati OpenGraph validi
- **THEN** il composer mostra inline la card anteprima con titolo, descrizione, eventuale immagine e collegamento esterno verso l'URL

#### Scenario: Metadati non disponibili con fallback
- **WHEN** l'URL rilevato è esterno e valido ma la pagina remota non espone metadati OpenGraph oppure il recupero fallisce
- **THEN** il composer mostra una card anteprima essenziale con dominio e URL cliccabile anziché bloccare la scrittura

#### Scenario: Anteprima di un link a un appunto
- **WHEN** il link rilevato punta a un appunto esistente e leggibile dall'utente
- **THEN** il composer mostra la card di riferimento con il titolo dell'appunto, la dicitura «Appunti», l'autore e l'evento collegato se presente

#### Scenario: Anteprima di un link a un evento
- **WHEN** il link rilevato punta a un evento del calendario esistente
- **THEN** il composer mostra la card di riferimento con il titolo dell'evento, la data e l'eventuale orario

#### Scenario: Oggetto interno non disponibile
- **WHEN** il link è interno ma l'appunto o l'evento collegato non esiste più oppure non è leggibile dall'utente
- **THEN** il composer mostra la card essenziale con l'indirizzo del link e la scrittura non viene bloccata

#### Scenario: Rimozione dell'anteprima durante la composizione
- **WHEN** l'utente preme "Rimuovi anteprima" sulla card generata nel composer
- **THEN** l'anteprima scompare mantenendo intatto il testo scritto e non riappare per lo stesso URL finché non viene inserito un nuovo collegamento

#### Scenario: Risposte fuori ordine al cambio rapido del link
- **WHEN** l'utente sostituisce un URL con un altro prima che termini il recupero della prima anteprima
- **THEN** la risposta obsoleta viene scartata e viene mostrata esclusivamente l'anteprima dell'ultimo URL presente nel testo

### Requirement: Salvataggio autorevole e resa dell'anteprima nel post pubblicato
Alla pubblicazione o modifica di un post il server MUST validare l'eventuale link e classificarlo in base all'origine della richiesta: per i link esterni recupera in modo autorevole i metadati OpenGraph senza fidarsi del client, per i link interni salva il solo indirizzo senza richieste OpenGraph; senza anteprima il post MUST essere salvato senza link. Nella card pubblicata i link esterni aprono una nuova scheda, i link interni navigano nell'app e il testo uguale all'URL non è duplicato.

#### Scenario: Pubblicazione con link rilevato
- **WHEN** l'utente pubblica un post contenente un link esterno con anteprima attiva
- **THEN** il post salvato espone la card anteprima cliccabile che rimanda al link esterno

#### Scenario: Pubblicazione dopo rimozione dell'anteprima
- **WHEN** l'utente rimuove l'anteprima e pubblica il post
- **THEN** il post viene salvato senza collegamento allegato e senza card anteprima

#### Scenario: Nessuna richiesta OpenGraph per i link interni
- **WHEN** viene pubblicato o modificato un post il cui link è interno all'app
- **THEN** il server non effettua richieste di rete verso l'app per l'anteprima e salva il post con il solo indirizzo del link

#### Scenario: Post con link a un appunto
- **WHEN** un membro visualizza un post che collega un appunto esistente e leggibile
- **THEN** la card del post mostra il titolo dell'appunto con la dicitura «Appunti» e il collegamento apre l'appunto dentro l'app

#### Scenario: Post con link a un evento
- **WHEN** un membro visualizza un post che collega un evento del calendario esistente
- **THEN** la card del post mostra titolo, data ed eventuale orario dell'evento e il collegamento apre il dettaglio dell'evento dentro l'app

#### Scenario: Oggetto collegato non più disponibile
- **WHEN** l'appunto o l'evento collegato viene eliminato dopo la pubblicazione del post
- **THEN** la card del post mostra la versione essenziale con l'indirizzo del link e il resto del post resta invariato

#### Scenario: Link a un'altra pagina dell'app
- **WHEN** il post collega un'altra pagina dell'app senza oggetto collegato
- **THEN** la card mostra la versione essenziale con l'indirizzo del link e il collegamento apre la pagina dentro l'app

#### Scenario: Modifica di un post esistente con solo link
- **WHEN** l'autore apre la modifica di un post precedente che ha un link allegato e nessun testo
- **THEN** il campo testo viene precompilato con il link esistente così da preservarne la visibilità e il rilevamento dinamico
