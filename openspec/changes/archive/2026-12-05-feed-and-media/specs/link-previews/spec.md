# Spec Delta

## Purpose

Arricchire i link condivisi con anteprime recuperate sul server, senza consentire accessi alla rete privata e senza bloccare la pubblicazione quando il sito non collabora.

## ADDED Requirements

### Requirement: Metadati del link e fallback
Il sistema SHALL recuperare titolo, descrizione e immagine OpenGraph sul server quando un post include un link. Il titolo HTML MUST essere usato come fallback se manca il titolo OpenGraph. Metadati assenti o non utilizzabili MUST rimanere nulli.

#### Scenario: OpenGraph completo
- **WHEN** una pagina pubblica risponde con `og:title`, `og:description` e `og:image`
- **THEN** i tre valori vengono associati al post e l'eventuale immagine relativa viene risolta rispetto all'URL finale sicuro

#### Scenario: Titolo alternativo e HTML variabile
- **WHEN** la pagina non ha `og:title` ma ha `<title>`, con attributi in ordine variabile ed entita HTML
- **THEN** viene salvato il titolo decodificato senza interpretarlo come markup

### Requirement: Destinazioni pubbliche e protezione anti-SSRF
Il recupero MUST accettare solo HTTP/HTTPS e rifiutare localhost, indirizzi non pubblici, privati e link-local IPv4/IPv6, anche tramite DNS, redirect, IP codificati o IPv4 mappati in IPv6. La destinazione effettiva di ogni connessione MUST essere un indirizzo pubblico gia verificato; il controllo MUST impedire DNS rebinding.

#### Scenario: Destinazione interna diretta o tramite DNS
- **WHEN** il link punta a localhost, loopback, rete privata, link-local o un hostname che risolve anche a un indirizzo non pubblico
- **THEN** non viene aperta alcuna connessione a tali indirizzi e il post puo essere creato con il solo link HTTP/HTTPS valido

#### Scenario: Redirect verso rete interna
- **WHEN** una pagina pubblica reindirizza a un endpoint privato o link-local
- **THEN** il redirect viene rifiutato prima della connessione e nessun metadato viene salvato

#### Scenario: DNS rebinding
- **WHEN** la risoluzione DNS cambia dopo la verifica iniziale
- **THEN** la connessione usa solo l'indirizzo pubblico verificato oppure viene rifiutata

#### Scenario: Protocollo non consentito
- **WHEN** il link o un redirect usa `file:`, `data:`, `javascript:` o un altro schema non HTTP/HTTPS
- **THEN** il recupero viene rifiutato senza accedere alla risorsa

### Requirement: Fetch limitato e non bloccante
Il recupero MUST terminare entro 4 secondi complessivi, includendo DNS, redirect e lettura, e MUST interrompersi oltre 512 KB di HTML decodificato. Errori di rete, blocchi del sito, risposte non HTML, timeout o superamento dei limiti MUST consentire comunque la pubblicazione del link senza metadati, con diagnostica non sensibile.

#### Scenario: Sito bloccante o lento
- **WHEN** il sito restituisce errore HTTP oppure non termina entro 4 secondi
- **THEN** il recupero viene interrotto e il post viene creato con `link_url` e metadati nulli

#### Scenario: Risposta troppo grande
- **WHEN** la risposta supera 512 KB anche senza `Content-Length` o dopo decompressione
- **THEN** la lettura viene interrotta senza caricare l'intero documento e la pubblicazione prosegue senza anteprima

#### Scenario: Contenuto non HTML
- **WHEN** il sito restituisce un documento non HTML
- **THEN** non viene interpretato come HTML e il post conserva solo il link

### Requirement: Aggiornamento coerente dei metadati
Il sistema MUST ricalcolare l'anteprima quando cambia il link, conservarla quando il link non cambia e cancellare tutti i metadati quando viene rimosso il link. Un nuovo recupero fallito MUST NOT lasciare l'anteprima del vecchio URL.

#### Scenario: Link cambiato e recupero fallito
- **WHEN** l'autore sostituisce il link con uno valido il cui sito non risponde
- **THEN** il nuovo URL viene salvato e titolo, descrizione e immagine precedenti vengono azzerati

#### Scenario: Link invariato o rimosso
- **WHEN** l'autore modifica solo testo oppure rimuove il link
- **THEN** nel primo caso non si ripete il fetch e nel secondo tutti i campi dell'anteprima diventano nulli

### Requirement: Visualizzazione sicura delle anteprime
La card SHALL mostrare un'anteprima cliccabile oppure il solo link se i metadati mancano. I link MUST aprirsi in una nuova scheda con `target="_blank"` e `rel="noopener noreferrer"`; testo e metadati MUST essere resi senza HTML eseguibile e URL immagine non HTTP/HTTPS MUST essere scartati.

#### Scenario: Anteprima disponibile o assente
- **WHEN** il membro apre una card con titolo/descrizione/immagine disponibili oppure con il solo URL
- **THEN** puo aprire il sito in entrambi i casi con gli attributi di sicurezza previsti

#### Scenario: Metadati ostili o immagine non caricabile
- **WHEN** i metadati contengono markup, URL immagine non sicuri o una foto remota non caricabile
- **THEN** non viene eseguito markup, gli URL non sicuri non vengono usati e il link resta utilizzabile
