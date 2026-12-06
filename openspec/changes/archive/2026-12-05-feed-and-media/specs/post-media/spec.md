# Spec Delta

## Purpose

Permettere la condivisione di una foto per post con dimensioni contenute, rimozione dei metadati sensibili e accesso riservato ai membri autenticati.

## ADDED Requirements

### Requirement: Compressione prima dell'upload
Il sistema MUST rifiutare originali oltre 10 MB, ridimensionare senza ingrandire a massimo 1600 pixel sul lato lungo e produrre WebP con qualita circa 0.8 prima dell'upload. Il risultato MUST essere inferiore a 1 MB e privo di metadati EXIF/GPS. File non decodificabili o compressione non disponibile MUST causare un errore esplicito.

#### Scenario: Foto grande valida
- **WHEN** un membro seleziona una foto decodificabile entro 10 MB con lato lungo superiore a 1600 pixel
- **THEN** il risultato mantiene le proporzioni, non supera 1600 pixel sul lato lungo, e WebP e non conserva EXIF/GPS

#### Scenario: Foto piccola
- **WHEN** la foto ha gia lato lungo inferiore a 1600 pixel
- **THEN** non viene ingrandita e viene comunque ricodificata in WebP

#### Scenario: Limiti misurabili
- **WHEN** l'originale supera 10 MB oppure il blob WebP raggiunge o supera 1 MB
- **THEN** non viene effettuato l'upload e viene mostrato un errore con il limite pertinente

#### Scenario: Decodifica o encoder falliti
- **WHEN** il file non e una foto valida o il browser non genera un blob WebP
- **THEN** l'operazione fallisce esplicitamente senza inviare l'originale come ripiego

### Requirement: Storage privato con permessi per cartella
Il bucket `post-images` MUST essere privato, limitare i file a 1 MB e accettare solo `image/webp`, `image/jpeg`, `image/png`. La lettura MUST essere consentita agli autenticati; l'inserimento solo nella propria cartella; l'eliminazione solo al proprietario della cartella o a un admin. Nessun aggiornamento di oggetti MUST essere concesso da queste policy.

#### Scenario: Accesso ai file del gruppo
- **WHEN** un membro autenticato richiede un'immagine di un altro membro
- **THEN** puo leggerla tramite accesso autorizzato o URL firmato, ma non tramite un URL pubblico del bucket

#### Scenario: Upload fuori cartella o non conforme
- **WHEN** un membro carica nella cartella altrui, supera 1 MB o usa un MIME non ammesso
- **THEN** Storage rifiuta l'upload

#### Scenario: Eliminazione file secondo ruolo
- **WHEN** proprietario, altro membro e admin tentano di eliminare un oggetto
- **THEN** solo proprietario e admin sono autorizzati

### Requirement: Percorsi immagine controllati
Il sistema MUST usare percorsi relativi univoci nella cartella dell'utente, impedire traversal e riferimenti a bucket diversi e verificare l'esistenza della foto prima di associarla a un post. Un nuovo upload MUST NOT sovrascrivere una foto esistente; un fallimento di creazione dopo l'upload MUST avviare la rimozione del solo file appena caricato.

#### Scenario: Associazione valida
- **WHEN** l'utente pubblica con un percorso relativo nella propria cartella corrispondente a un upload riuscito
- **THEN** il post riferisce quel file senza salvare URL firmati nel database

#### Scenario: Riferimento inventato o traversal
- **WHEN** il percorso contiene segmenti `..`, e assoluto o punta a un oggetto inesistente
- **THEN** la creazione viene rifiutata

#### Scenario: Upload riuscito e inserimento fallito
- **WHEN** il file viene caricato ma il post non viene inserito
- **THEN** si tenta di rimuovere il solo upload appena creato; un errore di rimozione viene segnalato e registra il percorso da riconciliare senza segreti

### Requirement: URL firmati e visualizzazione foto
Il sistema SHALL generare URL firmati a scadenza limitata in batch per le foto della pagina del feed. MUST rendere l'immagine cliccabile in una vista ingrandita accessibile e distinguere una foto assente da una firma/caricamento falliti senza nascondere il restante post.

#### Scenario: Pagina con piu foto
- **WHEN** una pagina contiene piu post con foto
- **THEN** gli URL vengono richiesti insieme per i percorsi distinti, non con una richiesta di firma per ogni card

#### Scenario: Nessuna foto o firma parzialmente fallita
- **WHEN** la pagina non contiene foto oppure una firma fallisce
- **THEN** non si effettua una firma vuota; il fallimento viene segnalato e testo/link rimangono disponibili

#### Scenario: Lightbox e firma scaduta
- **WHEN** l'utente apre una foto con tastiera oppure l'URL e scaduto
- **THEN** la vista ingrandita gestisce chiusura, Escape e ritorno del focus; un URL scaduto mostra un errore e permette di ricaricare un URL autorizzato

### Requirement: Eliminazione coordinata di post e foto
L'eliminazione autorizzata di un post MUST rimuovere anche il suo file da `post-images`. Il sistema MUST distinguere successo completo, fallimento e risultato parziale tra Database e Storage, mantenendo riferimenti sufficienti per riprovare o riconciliare un file non rimosso.

#### Scenario: Eliminazione completa
- **WHEN** autore o admin elimina un post con foto ed entrambe le operazioni riescono
- **THEN** non rimangono ne il record ne il file

#### Scenario: Errore Storage o Database
- **WHEN** una delle operazioni di eliminazione fallisce
- **THEN** non viene dichiarato successo completo, vengono riportati gli esiti effettivi e i riferimenti coinvolti restano riconciliabili

#### Scenario: Post senza foto o file gia assente
- **WHEN** viene eliminato un post senza foto o il file e gia assente per una precedente eliminazione parziale verificata
- **THEN** l'eliminazione del record puo completarsi senza trattare un errore operativo Storage come prova di assenza
