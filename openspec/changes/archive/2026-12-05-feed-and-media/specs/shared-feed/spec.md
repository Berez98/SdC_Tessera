# Spec Delta

## Purpose

Consentire ai membri autenticati di condividere post in un unico feed cronologico, con gestione dei contenuti coerente con i ruoli della community.

## ADDED Requirements

### Requirement: Post validi e persistenti
Il sistema MUST assegnare a ogni post un UUID, un autore esistente e timestamp di creazione/aggiornamento. MUST accettare testo fino a 2000 caratteri, link HTTP/HTTPS e una sola foto opzionale; almeno uno tra testo non vuoto dopo trim, link o percorso foto MUST essere presente.

#### Scenario: Combinazioni ammesse
- **WHEN** un membro pubblica testo, solo un link, solo una foto o una combinazione di questi
- **THEN** il post viene persistito con l'autore corrente e timestamp inizializzati

#### Scenario: Post vuoto o testo eccessivo
- **WHEN** il contenuto contiene soltanto spazi senza link/foto oppure supera 2000 caratteri
- **THEN** la pubblicazione viene rifiutata con un errore di validazione anche tramite accesso diretto al database

#### Scenario: Collegamento non valido
- **WHEN** il link usa uno schema diverso da HTTP/HTTPS o non e un URL valido
- **THEN** la pubblicazione viene rifiutata senza inserire il post

#### Scenario: Autore rimosso
- **WHEN** un profilo viene eliminato
- **THEN** i suoi post vengono eliminati a cascata dal database

### Requirement: Autorizzazione dei post
Il sistema MUST consentire lettura a tutti gli autenticati, inserimento solo con autore uguale all'identita corrente, aggiornamento solo all'autore ed eliminazione solo all'autore o a un admin. Queste regole MUST essere applicate anche dal database; l'autore di un post MUST essere immutabile.

#### Scenario: Accesso anonimo
- **WHEN** un visitatore senza sessione tenta lettura o mutazione di post
- **THEN** non riceve dati e nessuna mutazione viene autorizzata

#### Scenario: Falsificazione autore
- **WHEN** un membro tenta di inserire un post di un altro autore o cambiare l'autore di uno esistente
- **THEN** l'operazione viene rifiutata

#### Scenario: Matrice modifica ed eliminazione
- **WHEN** autore, altro membro e admin operano sullo stesso post
- **THEN** soltanto l'autore puo modificarlo, autore e admin possono eliminarlo, un altro membro non puo fare nessuna delle due operazioni

### Requirement: Creazione e modifica verificate sul server
Il sistema MUST validare identita e input sul server, verificare che una foto allegata provenga dalla cartella dell'utente e impedire modifiche alla foto nell'operazione di modifica testuale. Ogni aggiornamento MUST aggiornare il timestamp e mantenere autore e data di creazione.

#### Scenario: Percorso di un altro membro
- **WHEN** un utente pubblica indicando una foto nella cartella di un altro membro
- **THEN** la creazione viene negata e il file altrui non viene alterato

#### Scenario: Modifica legittima
- **WHEN** l'autore cambia testo o link mantenendo valido il contenuto complessivo
- **THEN** testo/link e metadati pertinenti vengono aggiornati, la foto resta invariata e il timestamp di aggiornamento avanza

#### Scenario: Modifica rende il post vuoto
- **WHEN** l'autore rimuove testo e link da un post senza foto
- **THEN** la modifica viene rifiutata e il post originale rimane invariato

### Requirement: Feed cronologico con cursore stabile
Il sistema SHALL restituire pagine di massimo 20 post, ordinate per data di creazione decrescente e UUID decrescente a parita di data. Il cursore MUST includere entrambi i valori e la risposta MUST contenere nome visualizzato e username dell'autore, post e indicazione della pagina successiva.

#### Scenario: Timestamp uguali e pagine successive
- **WHEN** piu post condividono lo stesso timestamp e l'utente carica la pagina successiva
- **THEN** i post non vengono saltati o duplicati e ogni pagina contiene al massimo 20 elementi

#### Scenario: Nuovi post durante la paginazione
- **WHEN** viene inserito un post piu recente dopo il caricamento della prima pagina
- **THEN** il caricamento tramite cursore prosegue dai post piu vecchi senza spostamenti dovuti a offset

#### Scenario: Fine feed ed errori
- **WHEN** non esistono altri post oppure la query fallisce
- **THEN** la fine feed viene distinta da un errore, e un errore non viene rappresentato come lista vuota

### Requirement: Feed mobile-first e gestione accessibile
La home SHALL preservare identita, ruolo, logout e navigazione admin, aggiungendo composer compatto, card cronologiche e pulsante "Carica altri". Le card MUST preservare gli a capo e mostrare autore, username e data relativa; modifica solo all'autore ed eliminazione con conferma solo ad autore/admin. La UI MUST funzionare con tastiera e a 320 CSS pixel.

#### Scenario: Pubblicazione dalla home
- **WHEN** il membro compila testo, link opzionale e una foto opzionale
- **THEN** vede anteprima locale e stati di compressione/upload/invio, non puo inviare due volte durante l'operazione e il post riuscito compare nel feed

#### Scenario: Menu secondo i ruoli
- **WHEN** autore, altro membro e admin visualizzano una card
- **THEN** l'autore vede "Modifica" e "Elimina", l'admin non autore vede solo "Elimina", l'altro membro non vede azioni di mutazione

#### Scenario: Conferma annullata o errore operativo
- **WHEN** l'utente annulla l'eliminazione oppure salvataggio/caricamento/eliminazione fallisce
- **THEN** l'annullamento non modifica dati e gli errori vengono mostrati senza perdere il testo del composer o dichiarare successo

#### Scenario: Uso mobile e contenuti non fidati
- **WHEN** le card contengono righe lunghe, a capo o testo simile a HTML e sono usate su mobile o con tastiera
- **THEN** il testo viene reso come testo, gli a capo restano visibili e controlli/dialoghi hanno etichette e focus accessibili senza overflow orizzontale
