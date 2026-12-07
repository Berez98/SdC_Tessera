# dynamic-post-link-preview Specification

## Purpose

Definisce il riconoscimento automatico degli URL nel testo durante la composizione o modifica di un post, il caricamento dinamico dell'anteprima OpenGraph e il salvataggio autorevole dell'anteprima cliccabile nel post pubblicato.

## Requirements

### Requirement: Riconoscimento automatico di link nel testo del post
Il composer del post e il form di modifica inline MUST offrire un unico campo di testo senza un input URL separato. Quando l'utente incolla o digita un URL `http://` o `https://` valido nel testo, l'applicazione MUST rilevare automaticamente il primo collegamento pubblico valido escludendo eventuale punteggiatura finale estranea al link.

#### Scenario: Incolla di un link nel testo
- **WHEN** l'utente incolla o digita un URL HTTP/HTTPS valido nel testo del post (anche seguito da punteggiatura finale)
- **THEN** l'applicazione estrae automaticamente il link pulito senza richiedere l'inserimento in un campo separato

#### Scenario: Nessun URL valido presente
- **WHEN** il testo contiene soltanto parole comuni oppure schemi non ammessi (ad esempio `javascript:` o `ftp:`)
- **THEN** nessun link viene rilevato e non viene avviata alcuna richiesta di anteprima

### Requirement: Anteprima dinamica OpenGraph durante la composizione
Al rilevamento di un URL valido nel composer o nella modifica, l'applicazione MUST richiedere tramite azione autenticata protetta da SSRF l'anteprima OpenGraph e mostrare inline una card cliccabile verso il link. L'utente MUST poter rimuovere l'anteprima per quell'URL senza cancellare il testo, e le risposte fuori ordine di richieste precedenti MUST essere ignorate.

#### Scenario: Anteprima OpenGraph disponibile
- **WHEN** l'URL rilevato restituisce metadati OpenGraph validi
- **THEN** il composer mostra inline la card anteprima con titolo, descrizione, eventuale immagine e collegamento esterno verso l'URL

#### Scenario: Metadati non disponibili con fallback
- **WHEN** l'URL rilevato è valido ma la pagina remota non espone metadati OpenGraph o il recupero fallisce
- **THEN** il composer mostra una card anteprima essenziale con dominio e URL cliccabile anziché bloccare la scrittura

#### Scenario: Rimozione dell'anteprima durante la composizione
- **WHEN** l'utente preme "Rimuovi anteprima" sulla card generata nel composer
- **THEN** l'anteprima scompare mantenendo intatto il testo scritto e non riappare per lo stesso URL finché non viene inserito un nuovo collegamento

#### Scenario: Risposte fuori ordine al cambio rapido del link
- **WHEN** l'utente sostituisce un URL con un altro prima che termini il recupero della prima anteprima
- **THEN** la risposta obsoleta viene scartata e viene mostrata esclusivamente l'anteprima dell'ultimo URL presente nel testo

### Requirement: Salvataggio autorevole e resa dell'anteprima nel post pubblicato
Alla pubblicazione o modifica di un post, il server MUST validare l'eventuale link e recuperare in modo autorevole i metadati OpenGraph senza fidarsi di dati provenienti dal client; se l'anteprima è stata rimossa il post MUST essere salvato senza link. Nella card pubblicata il link rimanda all'indirizzo esterno, evitando di duplicare il testo grezzo quando coincide esattamente con l'URL del link.

#### Scenario: Pubblicazione con link rilevato
- **WHEN** l'utente pubblica un post contenente un link con anteprima attiva
- **THEN** il post salvato espone la card anteprima cliccabile che rimanda al link esterno

#### Scenario: Pubblicazione dopo rimozione dell'anteprima
- **WHEN** l'utente rimuove l'anteprima e pubblica il post
- **THEN** il post viene salvato senza collegamento allegato e senza card anteprima

#### Scenario: Modifica di un post esistente con solo link
- **WHEN** l'autore apre la modifica di un post precedente che ha un link allegato e nessun testo
- **THEN** il campo testo viene precompilato con il link esistente così da preservarne la visibilità e il rilevamento dinamico
