# Spec Delta

## Purpose

Consentire agli amministratori di recuperare spazio eliminando manualmente i vecchi post e le loro foto, con anteprima verificabile e conferma consapevole.

## ADDED Requirements

### Requirement: Accesso cleanup esclusivamente amministrativo
Pagina, anteprima ed esecuzione MUST verificare sul server una sessione valida e il ruolo corrente `admin` nel profilo. Il link a `/admin/cleanup` SHALL comparire solo nella navigazione admin; ruolo assente, non valido o non verificabile MUST negare l'operazione.

#### Scenario: Invocazione diretta non autorizzata
- **WHEN** un anonimo o un membro non admin invoca direttamente anteprima o pulizia
- **THEN** l'operazione viene negata prima di leggere i candidati o eliminare dati/file

#### Scenario: Ruolo revocato dopo anteprima
- **WHEN** un admin perde il ruolo prima della conferma
- **THEN** l'esecuzione viene rifiutata anche se l'anteprima precedente era autorizzata

### Requirement: Soglia temporale validata
Il sistema SHALL offrire 30, 90, 180 giorni e giorni personalizzati. La soglia MUST essere un intero positivo finito rappresentabile senza overflow del cutoff. I candidati MUST avere data di creazione strettamente precedente al cutoff UTC calcolato all'anteprima; la soglia MUST NOT basarsi sulla data di ultima modifica.

#### Scenario: Confine temporale
- **WHEN** un post e creato prima, esattamente al cutoff o dopo il cutoff
- **THEN** solo quello strettamente precedente e candidato alla pulizia

#### Scenario: Giorni non validi
- **WHEN** vengono inviati zero, valori negativi, frazioni, valori non numerici o troppo grandi
- **THEN** anteprima e pulizia restituiscono un errore di validazione senza mutazioni

### Requirement: Anteprima esatta e senza mutazioni
L'anteprima MUST riportare cutoff, soglia, numero esatto di post e numero esatto di file immagine distinti presenti da rimuovere, senza cancellare nulla. MUST coprire tutti i candidati, anche oltre i limiti di pagina delle API. Un errore di conteggio o verifica Storage MUST NOT produrre una conferma utilizzabile.

#### Scenario: Anteprima con testo e foto
- **WHEN** i candidati includono post senza foto, con foto presenti e con file gia assenti
- **THEN** vengono contati tutti i post, ma solo i file distinti effettivamente presenti, e nessun record/file viene modificato

#### Scenario: Insieme oltre una pagina
- **WHEN** i candidati superano il limite di una risposta Database o Storage
- **THEN** l'anteprima include l'intero insieme senza troncamento

#### Scenario: Anteprima vuota o fallita
- **WHEN** non ci sono candidati oppure una dipendenza non risponde
- **THEN** vengono mostrati rispettivamente conteggi zero o un errore esplicito, mai conteggi zero come ripiego di un errore

### Requirement: Conferma vincolata all'anteprima
L'esecuzione MUST richiedere una conferma esplicita e autenticata dell'anteprima, legata all'admin, alla soglia, al cutoff e all'insieme/versione dei post e file. MUST eliminare solo tale insieme. Una conferma scaduta, manomessa o un insieme cambiato prima dell'esecuzione MUST richiedere una nuova anteprima, senza avviare la pulizia.

#### Scenario: Anteprima invariata
- **WHEN** l'admin conferma un'anteprima valida e i candidati e file non sono cambiati
- **THEN** vengono processati solo i post e file inclusi nell'anteprima, usando lo stesso cutoff

#### Scenario: Post modificati o eliminati prima della conferma
- **WHEN** un candidato viene modificato, eliminato o cambia lo stato del file dopo l'anteprima
- **THEN** la conferma viene invalidata e viene richiesta una nuova anteprima senza avviare eliminazioni

#### Scenario: Nuovi candidati o soglia cambiata
- **WHEN** cambia la soglia, compare un nuovo candidato prima del cutoff o la conferma e scaduta/manomessa
- **THEN** il piano non viene ampliato automaticamente e serve una nuova anteprima

### Requirement: Esecuzione in batch con risultato verificabile
La pulizia MUST eliminare record e relativi file con batch limitati e restituire conteggi effettivi di post/file eliminati, errori e riferimenti da riconciliare. MUST distinguere completamento da esito parziale e preservare riferimenti recuperabili ai file non eliminati. Cambiamenti concorrenti durante l'esecuzione MUST NOT ampliare l'insieme confermato.

#### Scenario: Pulizia completa
- **WHEN** la pulizia dei candidati confermati termina senza errori
- **THEN** i record e i file coinvolti non esistono piu e i conteggi del risultato corrispondono alle rimozioni effettive

#### Scenario: Fallimento parziale o modifica concorrente
- **WHEN** un batch fallisce o un candidato cambia mentre la pulizia e in corso
- **THEN** il sistema interrompe le operazioni non sicure, segnala l'esito parziale e fornisce conteggi e riferimenti utili senza dichiarare successo completo

#### Scenario: Annullamento della conferma
- **WHEN** l'admin annulla il dialogo
- **THEN** nessun record o file viene eliminato

### Requirement: Interfaccia cleanup mobile-first
La pagina SHALL mostrare soglia, pulsante di anteprima, conteggi esatti, cutoff e conferma distruttiva esplicita prima dell'esecuzione. MUST disabilitare invii duplicati, invalidare l'anteprima quando cambia la soglia e presentare risultati/errori accessibili con tastiera e a 320 CSS pixel.

#### Scenario: Percorso amministrativo completo
- **WHEN** l'admin apre la pagina dalla navigazione, seleziona una soglia e richiede l'anteprima
- **THEN** vede entrambi i conteggi e puo eseguire la pulizia soltanto dopo una conferma distinta dall'anteprima

#### Scenario: Soglia modificata o operazione pendente
- **WHEN** l'admin cambia i giorni oppure una richiesta e in corso
- **THEN** la vecchia conferma non e utilizzabile e l'interfaccia impedisce invii duplicati senza affidare a questo controllo l'autorizzazione server
