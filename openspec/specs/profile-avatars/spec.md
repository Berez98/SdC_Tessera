# profile-avatars Specification

## Purpose

Consentire a ogni membro di avere un avatar leggero e privo di metadati, archiviato in uno Storage riservato agli autenticati e gestito in modo coerente tra il proprietario e l'admin che modifica un profilo altrui.

## Requirements

### Requirement: Compressione dell'avatar prima dell'upload
Il sistema MUST produrre l'avatar nel browser con ritaglio quadrato centrato (1:1), ridimensionamento a massimo 400x400 pixel senza ingrandimento e conversione in WebP con qualità circa 0.8 tramite Canvas API, in modo da rimuovere i metadati EXIF. Gli originali oltre 10 MB MUST essere rifiutati e un risultato compresso pari o superiore a 512 KB MUST impedire l'upload. File non decodificabili o encoder non disponibili MUST produrre un errore esplicito senza inviare l'originale.

#### Scenario: Foto non quadrata e grande
- **WHEN** l'utente seleziona una foto decodificabile di 1600x800 pixel entro 10 MB
- **THEN** il risultato è un WebP quadrato di 400x400 pixel ottenuto dal centro della foto e privo di EXIF

#### Scenario: Foto piccola
- **WHEN** la foto ha lato corto inferiore a 400 pixel
- **THEN** non viene ingrandita, resta quadrata e viene comunque ricodificata in WebP

#### Scenario: Orientamento EXIF rispettato
- **WHEN** la foto scattata in verticale contiene un orientamento EXIF da applicare
- **THEN** il ritaglio usa l'orientamento visivo della foto e l'avatar non appare ruotato

#### Scenario: Originale troppo grande
- **WHEN** il file selezionato supera 10 MB
- **THEN** non viene effettuato alcun upload e viene mostrato un errore con il limite

#### Scenario: Risultato compresso troppo grande
- **WHEN** il blob WebP è pari o superiore a 512 KB
- **THEN** non viene effettuato alcun upload e viene mostrato un errore con il limite

#### Scenario: Decodifica o encoder falliti
- **WHEN** il file non è un'immagine valida oppure il browser non genera un blob WebP
- **THEN** l'operazione fallisce esplicitamente senza inviare l'originale come ripiego

### Requirement: Storage privato `avatars` con permessi per cartella e admin
Il bucket `avatars` MUST essere privato, limitare i file a 512 KB e accettare solo `image/webp`, `image/jpeg`, `image/png`. La lettura MUST essere consentita a tutti gli utenti autenticati. Inserimento, aggiornamento ed eliminazione MUST essere consentiti solo nella cartella del proprio utente oppure, su qualsiasi percorso del bucket, a un admin. Le policy MUST essere limitate al bucket `avatars` e MUST NOT modificare i permessi degli altri bucket.

#### Scenario: Lettura tra membri
- **WHEN** un membro autenticato richiede l'avatar di un altro membro
- **THEN** può leggerlo tramite accesso autorizzato o URL firmato, ma non tramite un URL pubblico del bucket

#### Scenario: Upload nella cartella propria
- **WHEN** un membro carica un WebP valido nella propria cartella
- **THEN** l'upload viene accettato

#### Scenario: Upload nella cartella altrui da parte di un membro
- **WHEN** un utente `user` tenta di caricare, aggiornare o eliminare un oggetto nella cartella di un altro utente
- **THEN** Storage rifiuta l'operazione

#### Scenario: Operazioni dell'admin su qualsiasi percorso
- **WHEN** un admin carica, aggiorna o elimina un oggetto in una cartella di un altro utente
- **THEN** l'operazione è consentita, così l'admin può cambiare l'avatar di altri utenti

#### Scenario: Limiti del bucket
- **WHEN** viene caricato un file superiore a 512 KB o con un MIME diverso da quelli ammessi
- **THEN** Storage rifiuta l'upload

#### Scenario: Altri bucket invariati
- **WHEN** viene applicata la migration del bucket `avatars`
- **THEN** il bucket `post-images` conserva limiti e policy precedenti e resta senza policy UPDATE

#### Scenario: Accesso anonimo
- **WHEN** un client anonimo tenta di leggere o scrivere oggetti del bucket `avatars`
- **THEN** non ottiene dati e nessuna operazione viene autorizzata

### Requirement: Percorsi avatar controllati
Il sistema MUST usare percorsi relativi univoci nella cartella del proprietario, generati dal sistema e mai derivati dal nome originale del file, senza sovrascrittura di oggetti esistenti. Prima di associare un avatar a un profilo MUST verificare che il percorso inizi con la cartella del proprietario e che l'oggetto esista. Gli URL firmati MUST NOT essere salvati nel database.

#### Scenario: Associazione valida
- **WHEN** viene associato un percorso nella cartella del proprietario corrispondente a un upload riuscito
- **THEN** il profilo riferisce quel file senza salvare URL firmati

#### Scenario: Percorso inventato o non sicuro
- **WHEN** il percorso contiene segmenti `..`, è assoluto, punta a un oggetto inesistente oppure a un altro bucket
- **THEN** l'associazione viene rifiutata e il profilo non cambia

#### Scenario: Upload riuscito e aggiornamento fallito
- **WHEN** un nuovo avatar è stato caricato ma il profilo non può essere aggiornato
- **THEN** si tenta di rimuovere il solo file appena caricato; un fallimento della rimozione viene segnalato e registrato senza segreti

### Requirement: Sostituzione e rimozione dell'avatar
Quando un avatar viene sostituito o rimosso, dal proprietario o dall'admin, il sistema MUST aggiornare prima il profilo e poi rimuovere il vecchio file dal bucket `avatars`, lasciando intatto il file nuovo. Un fallimento della rimozione MUST restituire un esito parziale esplicito con il percorso da riconciliare; un file già assente MUST essere trattato come completato.

#### Scenario: Sostituzione completata
- **WHEN** il proprietario o un admin sostituisce l'avatar e sia il profilo sia lo Storage completano le operazioni
- **THEN** il profilo riferisce il nuovo file e il vecchio file non esiste più

#### Scenario: Rimozione completata
- **WHEN** viene richiesta la rimozione dell'avatar e le operazioni riescono
- **THEN** `avatar_path` diventa null, il file viene rimosso e il profilo mostra le iniziali

#### Scenario: Rimozione del vecchio file fallita
- **WHEN** il profilo viene aggiornato ma Storage non riesce a rimuovere il vecchio file
- **THEN** l'operazione non viene dichiarata completamente riuscita e il percorso da riconciliare viene riportato

#### Scenario: Vecchio file già assente
- **WHEN** il file precedente è già stato rimosso da un'operazione precedente
- **THEN** l'operazione si completa senza essere trattata come un errore

### Requirement: URL firmati per gli avatar
Il sistema SHALL generare URL firmati a scadenza limitata in un'unica richiesta per gli avatar distinti di una pagina, sia nel feed, nel profilo sia negli elenchi amministrativi. Assenza di avatar o firma fallita MUST far mostrare le iniziali senza nascondere il resto del contenuto.

#### Scenario: Pagina con più avatar
- **WHEN** una pagina contiene più card o righe con avatar, anche ripetuti
- **THEN** gli URL vengono richiesti insieme per i soli percorsi distinti, non con una richiesta per card o per riga

#### Scenario: Nessun avatar
- **WHEN** la pagina non contiene alcun avatar
- **THEN** non viene effettuata alcuna richiesta di firma per gli avatar

#### Scenario: Firma fallita
- **WHEN** la firma di un avatar fallisce
- **THEN** quell'avatar mostra le iniziali e il resto della pagina resta disponibile

### Requirement: Componente visivo dell'avatar
Il sistema SHALL fornire un componente riutilizzabile che mostra l'immagine circolare con bordo nel colore del tema quando l'URL firmato è disponibile, altrimenti iniziali stilizzate derivate dal nome visualizzato. Un fallimento del caricamento dell'immagine MUST degradare sulle iniziali e l'immagine MUST avere un testo alternativo appropriato.

#### Scenario: Avatar disponibile
- **WHEN** il profilo ha un avatar con URL firmato valido
- **THEN** viene mostrata l'immagine circolare con il bordo del tema dell'utente

#### Scenario: Avatar assente
- **WHEN** il profilo non ha un avatar
- **THEN** vengono mostrate le iniziali del nome visualizzato in un cerchio con il colore del tema

#### Scenario: Caricamento fallito
- **WHEN** il browser non riesce a caricare l'immagine dell'avatar
- **THEN** il componente mostra le iniziali senza interrompere la pagina

#### Scenario: Nome senza lettere
- **WHEN** il nome visualizzato non contiene lettere o cifre da cui ricavare iniziali
- **THEN** viene mostrato un simbolo di riserva senza errori
