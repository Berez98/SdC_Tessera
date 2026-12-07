# Spec Delta: push-notifications

## MODIFIED Requirements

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

## ADDED Requirements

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
