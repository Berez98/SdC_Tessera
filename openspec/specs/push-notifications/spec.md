# push-notifications Specification

## Purpose

Avvisare i membri sul telefono quando viene pubblicato un nuovo post o un nuovo sondaggio, con notifiche Web Push native inviate dai server dell'app tramite chiavi VAPID, subscription conservate per dispositivo e preferenze per tipo di evento.

## Requirements

### Requirement: Dati delle subscription push
`public.push_subscriptions` MUST conservare per ogni dispositivo `id` (uuid, chiave primaria), `user_id` (riferimento a `public.profiles` con eliminazione a cascata), `endpoint` (testo univoco), `p256dh` e `auth` (testo obbligatorio), `user_agent` (testo facoltativo di al massimo 300 caratteri), `created_at` e `updated_at` (timestamp con default corrente). Lo schema MUST essere versionato in una migration, indicizzato per `user_id` e rappresentato da tipi TypeScript coerenti.

#### Scenario: Profilo eliminato
- **WHEN** un profilo viene eliminato
- **THEN** tutte le sue subscription vengono eliminate a cascata

#### Scenario: User agent troppo lungo
- **WHEN** si tenta di salvare uno `user_agent` di 301 caratteri, anche tramite API REST diretta
- **THEN** il database rifiuta l'intera scrittura

#### Scenario: Endpoint duplicato
- **WHEN** si tenta di inserire due subscription con lo stesso `endpoint`
- **THEN** la seconda viene rifiutata dal database

### Requirement: Immutabilità del proprietario della subscription
Un trigger `BEFORE UPDATE` su `public.push_subscriptions` MUST impedire a qualsiasi chiamante di cambiare `user_id`, `id` e `created_at` di una subscription e MUST impostare `updated_at` alla data corrente a ogni aggiornamento riuscito, ignorando il valore inviato dal client.

#### Scenario: Cambio di proprietario
- **WHEN** si tenta di aggiornare una subscription assegnandola a un altro utente
- **THEN** l'intero aggiornamento viene rifiutato e i dati restano invariati

#### Scenario: Timestamp di aggiornamento controllato dal server
- **WHEN** viene aggiornata una subscription inviando un `updated_at` arbitrario
- **THEN** il valore salvato è quello corrente del server e avanza rispetto al precedente

### Requirement: Accesso alle subscription con RLS
La migration MUST abilitare la RLS su `public.push_subscriptions`: selezione, inserimento, aggiornamento ed eliminazione MUST essere consentiti esclusivamente al proprietario (`user_id = auth.uid()`). I client anonimi MUST NOT leggere o scrivere subscription; la lettura delle subscription degli altri membri e la pulizia di quelle scadute MUST avvenire soltanto lato server, con il client `service_role`.

#### Scenario: Proprietario gestisce le proprie subscription
- **WHEN** un membro autenticato inserisce, legge, aggiorna o elimina una propria subscription
- **THEN** l'operazione viene accettata

#### Scenario: Subscription di un altro membro
- **WHEN** un membro tenta di leggere, aggiornare o eliminare la subscription di un altro utente
- **THEN** non ottiene dati e nessuna modifica viene persistita

#### Scenario: Subscription per conto di un altro utente
- **WHEN** un membro tenta di inserire una subscription indicando un altro `user_id`
- **THEN** l'operazione viene rifiutata

#### Scenario: Accesso anonimo
- **WHEN** un client anonimo tenta di leggere o scrivere subscription
- **THEN** non ottiene dati e nessuna scrittura viene autorizzata

### Requirement: Preferenze di notifica del profilo
`public.profiles` MUST avere `notify_new_posts`, `notify_new_polls` e `notify_new_notes` booleani obbligatori con default `true`. Un membro MUST poter modificare soltanto le proprie preferenze, con tutti e tre i valori booleani; ogni altro campo del profilo MUST restare invariato.

#### Scenario: Preferenze predefinite
- **WHEN** la migration viene applicata oppure viene creato un nuovo profilo senza preferenze esplicite
- **THEN** tutte e tre le preferenze (`notify_new_posts`, `notify_new_polls`, `notify_new_notes`) valgono `true`

#### Scenario: Salvataggio delle preferenze
- **WHEN** il membro disattiva `Avvisami per nuovi appunti` e lascia attivi gli avvisi per post e sondaggi
- **THEN** tutte e tre le preferenze vengono salvate sul proprio profilo e nessun altro campo cambia

#### Scenario: Preferenze di un altro utente
- **WHEN** un membro tenta di aggiornare le preferenze di notifica di un altro profilo
- **THEN** nessuna modifica viene persistita

#### Scenario: Valore non booleano
- **WHEN** arriva una preferenza diversa da `true` o `false`
- **THEN** la richiesta viene rifiutata con errore di validazione e nessuna scrittura

### Requirement: Registrazione del dispositivo
Un membro autenticato MUST poter registrare la subscription del dispositivo corrente. L'endpoint MUST essere un URL `https://`; una nuova registrazione sullo stesso endpoint MUST aggiornare le chiavi senza duplicare il record; se l'endpoint appartiene a un altro account, la subscription MUST essere riassegnata al membro corrente.

#### Scenario: Registrazione riuscita
- **WHEN** il membro attiva le notifiche su un dispositivo non ancora registrato
- **THEN** la subscription viene salvata a suo nome e il dispositivo risulta collegato

#### Scenario: Riattivazione sullo stesso dispositivo
- **WHEN** il membro riattiva le notifiche su un dispositivo la cui subscription è già sua
- **THEN** il record viene aggiornato e il conteggio dei dispositivi non aumenta

#### Scenario: Stesso browser, altro account
- **WHEN** un secondo membro accede e attiva le notifiche sullo stesso browser del primo
- **THEN** l'endpoint viene riassegnato al secondo e il primo smette di ricevere su quel dispositivo

#### Scenario: Endpoint non sicuro
- **WHEN** arriva un endpoint che non è un URL `https://`
- **THEN** la richiesta viene rifiutata con errore di validazione e nessuna scrittura

#### Scenario: Invocazione non autorizzata
- **WHEN** un anonimo oppure un autenticato senza profilo invoca la registrazione direttamente
- **THEN** la richiesta viene negata prima di qualsiasi lettura o scrittura

### Requirement: Rimozione della subscription del dispositivo
Un membro autenticato MUST poter eliminare la subscription del dispositivo corrente in base all'endpoint; una subscription di un altro utente MUST NOT essere rimovibile da lui.

#### Scenario: Disattivazione riuscita
- **WHEN** il membro disattiva le notifiche sul dispositivo corrente
- **THEN** la subscription viene eliminata e il conteggio dei dispositivi diminuisce

#### Scenario: Endpoint di un altro utente
- **WHEN** un membro invoca la rimozione con l'endpoint di una subscription non sua
- **THEN** nessuna riga viene eliminata

### Requirement: Avviso di nuovo post
Alla creazione riuscita di un post il sistema MUST inviare una notifica a ogni dispositivo degli altri membri che hanno `notify_new_posts` attiva, con titolo "`<Nome>` ha pubblicato un nuovo post", corpo con un'anteprima del testo compattata e troncata a 100 caratteri oppure la descrizione del contenuto condiviso, e destinazione `/`.

#### Scenario: Post con testo lungo
- **WHEN** un membro pubblica un post di soli testo più lungo di 100 caratteri
- **THEN** gli altri membri ricevono un'anteprima troncata a 100 caratteri seguita da puntini

#### Scenario: Post senza testo
- **WHEN** viene pubblicato un post con la sola foto, il solo articolo oppure entrambi senza testo
- **THEN** il corpo è rispettivamente "Ha condiviso una foto.", "Ha condiviso un articolo." oppure "Ha condiviso una foto e un articolo."

#### Scenario: Autore escluso
- **WHEN** l'autore del post ha a sua volta le notifiche attive su un dispositivo
- **THEN** quel dispositivo non riceve la notifica del proprio post

#### Scenario: Preferenza disattivata
- **WHEN** un membro ha `notify_new_posts = false` e viene pubblicato un nuovo post
- **THEN** nessuno dei suoi dispositivi riceve la notifica

#### Scenario: Invio fallito
- **WHEN** l'invio delle notifiche fallisce per errore di rete o del servizio push
- **THEN** il post risulta comunque pubblicato e l'azione di creazione restituisce successo

#### Scenario: Creazione non riuscita
- **WHEN** la creazione del post fallisce per validazione o errore del database
- **THEN** nessuna notifica viene inviata

### Requirement: Avviso di nuovo sondaggio
Alla creazione riuscita di un sondaggio il sistema MUST inviare una notifica a ogni dispositivo degli altri membri che hanno `notify_new_polls` attiva, con titolo "Nuovo sondaggio da `<Nome>`", corpo con il testo della domanda troncato a 100 caratteri e destinazione `/`.

#### Scenario: Sondaggio pubblicato
- **WHEN** un membro crea un sondaggio con una domanda di 60 caratteri
- **THEN** gli altri membri con la preferenza attiva ricevono "Nuovo sondaggio da `<Nome>`" con la domanda intera

#### Scenario: Domanda lunga
- **WHEN** la domanda del sondaggio supera i 100 caratteri
- **THEN** il corpo della notifica riporta i primi 100 caratteri seguiti da puntini

#### Scenario: Preferenza disattivata
- **WHEN** un membro ha `notify_new_polls = false` e viene creato un nuovo sondaggio
- **THEN** nessuno dei suoi dispositivi riceve la notifica

#### Scenario: Invio fallito
- **WHEN** l'invio delle notifiche fallisce per errore di rete o del servizio push
- **THEN** il sondaggio risulta comunque creato e l'azione restituisce successo

#### Scenario: Creazione non riuscita
- **WHEN** la creazione del sondaggio fallisce per validazione o errore del database
- **THEN** nessuna notifica viene inviata

### Requirement: Invio senza chiavi configurate
Se le variabili VAPID mancano o sono incomplete, il sistema MUST astenersi dall'inviare, registrare un avviso e restituire un esito "non configurato" senza lanciare errori, così post, sondaggi e build funzionano anche in ambiente locale.

#### Scenario: Pubblicazione senza chiavi
- **WHEN** viene pubblicato un post in un ambiente senza chiavi VAPID
- **THEN** nel log compare un avviso e la pubblicazione riesce senza errori

#### Scenario: Notifica di prova senza chiavi
- **WHEN** il membro invia la notifica di prova in un ambiente senza chiavi
- **THEN** riceve un messaggio che dichiara le notifiche non configurate

#### Scenario: Ambiente con chiavi
- **WHEN** le tre variabili VAPID sono presenti e valide
- **THEN** l'invio usa quelle chiavi e non registra l'avviso

#### Scenario: Chiavi parziali
- **WHEN** manca una sola delle tre variabili
- **THEN** nessun invio avviene e l'avviso viene registrato

### Requirement: Affidabilità dell'invio e pulizia delle subscription scadute
Gli invii verso i dispositivi MUST avvenire in parallelo e in modo indipendente: l'errore su un endpoint MUST NOT impedire gli altri né propagarsi al chiamante. Ogni notifica MUST avere una durata di conservazione breve, al massimo 12 ore; gli endpoint che rispondono `404` o `410` MUST essere eliminati dalla tabella delle subscription.

#### Scenario: Un endpoint non raggiungibile
- **WHEN** uno dei dispositivi destinatari non risponde
- **THEN** gli altri dispositivi ricevono comunque la notifica

#### Scenario: Endpoint scaduto
- **WHEN** il servizio push risponde `404` o `410` per un endpoint
- **THEN** quella subscription viene eliminata e non viene più usata negli invii successivi

#### Scenario: Più dispositivi dello stesso membro
- **WHEN** un membro ha due dispositivi collegati con la preferenza attiva
- **THEN** entrambi ricevono la notifica

#### Scenario: Nessun destinatario
- **WHEN** nessun altro membro ha la preferenza attiva o un dispositivo collegato
- **THEN** nessuna richiesta di invio viene effettuata

### Requirement: Notifica di prova
Un membro autenticato MUST poter inviare una notifica di prova con titolo `"Riprendiamoci"` che raggiunge esclusivamente i suoi dispositivi registrati, con un esito che riporta quanti invii sono riusciti e quanti falliti.

#### Scenario: Prova riuscita
- **WHEN** il membro con due dispositivi collegati invia la notifica di prova
- **THEN** entrambi i dispositivi la ricevono con titolo `"Riprendiamoci"` e l'esito riporta due invii riusciti

#### Scenario: Nessun dispositivo
- **WHEN** il membro invia la notifica di prova senza dispositivi collegati
- **THEN** nessun invio avviene e l'esito riporta zero invii

#### Scenario: Invocazione non autorizzata
- **WHEN** un anonimo oppure un autenticato senza profilo invoca la notifica di prova
- **THEN** la richiesta viene negata prima di qualsiasi lettura o invio

### Requirement: Attivazione delle notifiche dal dispositivo
La sezione notifiche MUST offrire un pulsante primario per attivare le notifiche sul dispositivo corrente, che richiede il permesso del browser e registra la subscription a nome del membro. Se il membro nega il permesso, lo stato MUST dichiarare che il permesso è bloccato nelle impostazioni del browser.

#### Scenario: Attivazione riuscita
- **WHEN** il membro concede il permesso e la registrazione riesce
- **THEN** lo stato diventa "Attive su questo dispositivo" e il contatore dei dispositivi aumenta

#### Scenario: Permesso negato
- **WHEN** il membro nega il permesso del browser
- **THEN** lo stato dichiara "Permesso bloccato nelle impostazioni del browser" e nessuna subscription viene salvata

#### Scenario: Salvataggio fallito
- **WHEN** la subscription viene creata nel browser ma il salvataggio sul server fallisce
- **THEN** la subscription browser viene annullata e lo stato resta disattivato con un errore visibile

### Requirement: Disattivazione delle notifiche dal dispositivo
La sezione notifiche MUST permettere di disattivare le notifiche sul dispositivo corrente, annullando la subscription del browser ed eliminando il record corrispondente.

#### Scenario: Disattivazione dal dispositivo
- **WHEN** il membro con notifiche attive preme il pulsante per disattivarle
- **THEN** lo stato diventa "Disattivate" e il contatore dei dispositivi diminuisce

### Requirement: Stato delle notifiche sul dispositivo
La sezione notifiche MUST mostrare uno e un solo stato del dispositivo corrente tra: "Attive su questo dispositivo", "Disattivate", "Permesso bloccato nelle impostazioni del browser", "Installa l'app su Home su iOS per attivarle", "Browser non supportato" e "Notifiche non configurate". Gli stati relativi al browser MUST essere valutati solo dopo il caricamento nella pagina.

#### Scenario: Dispositivo iscritto
- **WHEN** il dispositivo corrente ha una subscription attiva
- **THEN** compare "Attive su questo dispositivo"

#### Scenario: Supporto assente
- **WHEN** il browser non espone il Service Worker o il Push Manager
- **THEN** compare "Browser non supportato" e il pulsante di attivazione è disabilitato

#### Scenario: iOS senza installazione
- **WHEN** la pagina è aperta in Safari su iOS fuori dall'app installata
- **THEN** compare "Installa l'app su Home su iOS per attivarle" e il pulsante di attivazione è disabilitato

#### Scenario: Chiave pubblica assente
- **WHEN** l'ambiente non espone la chiave pubblica VAPID
- **THEN** compare "Notifiche non configurate" e il pulsante di attivazione è disabilitato

### Requirement: Conteggio dei dispositivi collegati
La sezione notifiche MUST mostrare il numero totale dei dispositivi collegati dell'utente, letto dal server; se la lettura fallisce, il conteggio MUST essere mostrato come non disponibile invece di zero.

#### Scenario: Più dispositivi
- **WHEN** l'utente ha due dispositivi collegati
- **THEN** la sezione riporta "2 dispositivi collegati"

#### Scenario: Lettura fallita
- **WHEN** la lettura del conteggio fallisce per errore del database
- **THEN** la sezione non mostra un numero e segnala il conteggio non disponibile

### Requirement: Notifica visualizzata dal Service Worker
Il Service Worker MUST visualizzare una notifica per ogni evento push ricevuto, con titolo, corpo, icona e destinazione ricavati dal payload. Un payload assente o non leggibile MUST produrre una notifica con titolo e testo predefiniti; una destinazione esterna all'origine dell'app MUST essere sostituita da `/`.

#### Scenario: Payload valido
- **WHEN** arriva un evento push con titolo, corpo e destinazione `/`
- **THEN** compare una notifica con quel titolo e quel corpo, e il tocco porta al feed

#### Scenario: Payload non valido
- **WHEN** arriva un evento push con payload non JSON o senza titolo
- **THEN** compare una notifica con titolo `"Riprendiamoci"` e testo `"Hai una nuova notifica."`

#### Scenario: Destinazione esterna
- **WHEN** la destinazione del payload punta a un'origine diversa da quella dell'app
- **THEN** la notifica apre `/`

### Requirement: Click sulla notifica
Al click su una notifica il sistema MUST chiudere la notifica, portare in primo piano una finestra già aperta sulla stessa origine navigandola alla destinazione, oppure aprire una nuova finestra sulla destinazione.

#### Scenario: Finestra già aperta
- **WHEN** il membro tocca la notifica con l'app già aperta in una scheda
- **THEN** quella scheda viene portata in primo piano e mostra la destinazione

#### Scenario: Nessuna finestra aperta
- **WHEN** il membro tocca la notifica senza schede dell'app aperte
- **THEN** viene aperta una nuova finestra sulla destinazione

### Requirement: Segretezza delle chiavi di invio
La chiave privata VAPID e le credenziali con privilegi elevati MUST restare esclusive dei moduli server; al browser MUST arrivare soltanto la chiave pubblica. I log MUST NOT contenere chiavi private, segreti o chiavi di cifratura delle subscription.

#### Scenario: Bundle client
- **WHEN** viene prodotto il build del client
- **THEN** il bundle contiene solo la chiave pubblica VAPID e nessuna chiave privata né segreto Supabase

#### Scenario: Log di invio
- **WHEN** un invio fallisce
- **THEN** il log riporta il codice di stato e il numero di endpoint coinvolti, mai le chiavi `p256dh`, `auth` o private

### Requirement: Avviso agli admin per pareggio di un sondaggio evento
Alla rilevazione di un pareggio su un sondaggio evento, il sistema MUST inviare una notifica Web Push a tutti i dispositivi degli utenti con `role = 'admin'`, con nome evento e link a `/polls` o `/admin/polls`, garantendo un solo invio per pareggio tramite `tie_notified_at`. L'assenza di chiavi VAPID o errori di consegna MUST NOT bloccare `tie_pending`.

#### Scenario: Invio ai soli dispositivi admin
- **WHEN** un sondaggio evento termina in pareggio mentre sono collegati dispositivi sia di membri `user` sia di utenti `admin`
- **THEN** ricevono la notifica esclusivamente i dispositivi degli utenti `admin`

#### Scenario: Invio singolo anche con più esecuzioni concorrenti
- **WHEN** la finalizzazione incontra lo stesso sondaggio in pareggio due volte prima della risoluzione
- **THEN** la notifica di pareggio viene inviata soltanto la prima volta

#### Scenario: Chiavi VAPID non configurate al pareggio
- **WHEN** un sondaggio evento termina in pareggio in un ambiente privo di chiavi VAPID
- **THEN** il sondaggio passa comunque a `tie_pending` e gli admin possono risolvere il pareggio in-app

### Requirement: Avviso di nuovo appunto
Alla creazione riuscita di un appunto con opzione `sendNotification = true`, il sistema MUST inviare una notifica Web Push tramite `sendPushToGroup` a ogni dispositivo degli altri membri che hanno `notify_new_notes = true`, con titolo "`<Nome>` ha condiviso nuovi appunti", corpo con il titolo dell'appunto troncato a 100 caratteri e destinazione `/notes/[id]`, senza bloccare il salvataggio in caso di chiavi VAPID assenti o errori di invio.

#### Scenario: Nuovo appunto con invio notifica attivo
- **WHEN** un membro pubblica un nuovo appunto lasciando attiva la checkbox `Invia notifica al gruppo`
- **THEN** gli altri membri con `notify_new_notes = true` ricevono la notifica con destinazione `/notes/[id]` mentre i dispositivi dell'autore non la ricevono

#### Scenario: Nuovo appunto con notifica disattivata dall'autore o dal destinatario
- **WHEN** l'autore deseleziona `Invia notifica al gruppo` oppure un destinatario ha `notify_new_notes = false`
- **THEN** nessuna notifica viene inviata per quel caso e l'appunto viene comunque salvato
