# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Avviso di nuovo appunto
Alla creazione riuscita di un appunto con opzione `sendNotification = true`, il sistema MUST inviare una notifica Web Push tramite `sendPushToGroup` a ogni dispositivo degli altri membri che hanno `notify_new_notes = true`, con titolo "`<Nome>` ha condiviso nuovi appunti", corpo con il titolo dell'appunto troncato a 100 caratteri e destinazione `/notes/[id]`, senza bloccare il salvataggio in caso di chiavi VAPID assenti o errori di invio.

#### Scenario: Nuovo appunto con invio notifica attivo
- **WHEN** un membro pubblica un nuovo appunto lasciando attiva la checkbox `Invia notifica al gruppo`
- **THEN** gli altri membri con `notify_new_notes = true` ricevono la notifica con destinazione `/notes/[id]` mentre i dispositivi dell'autore non la ricevono

#### Scenario: Nuovo appunto con notifica disattivata dall'autore o dal destinatario
- **WHEN** l'autore deseleziona `Invia notifica al gruppo` oppure un destinatario ha `notify_new_notes = false`
- **THEN** nessuna notifica viene inviata per quel caso e l'appunto viene comunque salvato
