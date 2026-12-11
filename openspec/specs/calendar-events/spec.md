# calendar-events Specification

## Purpose

Consentire ai membri autenticati di consultare gli appuntamenti della community in una scheda Calendario dedicata, con evidenziazione visiva tramite cerchi colorati, dettaglio degli eventi (inclusi i votanti provenienti da sondaggi evento) e gestione completa riservata agli amministratori.

## Requirements

### Requirement: Dati degli eventi del calendario e votanti associati
Il sistema MUST persistere ogni evento in `public.calendar_events` con titolo (2-300 caratteri), descrizione facoltativa (max 2000), data `event_date`, orario facoltativo `event_time`, colore ammesso (default `blue`), creatore ed eventuali riferimenti univoci a sondaggio e opzione d'origine. I votanti dell'opzione vincente MUST essere salvati in `public.calendar_event_voters`.

#### Scenario: Evento creato manualmente con soli campi obbligatori
- **WHEN** un amministratore salva un evento con titolo valido, data e colore senza descrizione né orario
- **THEN** l'evento viene persistito con descrizione e orario nulli e nessun votante associato

#### Scenario: Titolo o colore non validi
- **WHEN** si tenta di salvare un evento con titolo inferiore a 2 caratteri dopo trim, superiore a 300 caratteri oppure con colore fuori palette, anche tramite API REST diretta
- **THEN** il database rifiuta la scrittura

#### Scenario: Evento generato da sondaggio con votanti
- **WHEN** un sondaggio evento crea un evento a calendario per un'opzione votata da più membri
- **THEN** l'evento salva il riferimento univoco al sondaggio d'origine e `public.calendar_event_voters` conserva i profili che hanno votato quell'opzione

#### Scenario: Eliminazione a cascata dell'evento
- **WHEN** un evento del calendario viene eliminato
- **THEN** tutti i record collegati in `public.calendar_event_voters` vengono rimossi a cascata

### Requirement: Immutabilità dei campi strutturali degli eventi
Un trigger su `public.calendar_events` MUST impostare `created_at` e `updated_at` dal server, impedire a qualsiasi chiamante di modificare `id`, `created_at`, `created_by`, `source_poll_id` e `source_option_id`, e aggiornare `updated_at` a ogni modifica riuscita ignorando il valore inviato dal client.

#### Scenario: Modifica di campi immutabili
- **WHEN** un client tenta di aggiornare `created_by` oppure `source_poll_id` di un evento esistente
- **THEN** il database rifiuta l'aggiornamento

#### Scenario: Aggiornamento di titolo e orario
- **WHEN** un amministratore aggiorna titolo o orario di un evento inviando un `updated_at` arbitrario
- **THEN** il database aggiorna `updated_at` al timestamp corrente del server

### Requirement: Accesso agli eventi con RLS
La migration MUST abilitare la RLS su `public.calendar_events` e `public.calendar_event_voters`: tutti gli autenticati possono leggere eventi e votanti; inserimento, aggiornamento ed eliminazione di eventi sono riservati a `role = 'admin'`; nessuna scrittura diretta su `calendar_event_voters` è consentita ai client e i client anonimi MUST NOT leggere o scrivere dati.

#### Scenario: Lettura da parte di un membro
- **WHEN** un membro `user` autenticato apre il calendario o interroga `calendar_events` e `calendar_event_voters`
- **THEN** legge tutti gli eventi e i relativi votanti

#### Scenario: Scrittura diretta tentata da un non admin
- **WHEN** un utente `user` tenta di inserire, modificare o eliminare un evento tramite API REST diretta o Server Action
- **THEN** l'operazione viene negata prima di modificare alcun dato

#### Scenario: Accesso anonimo
- **WHEN** un client anonimo tenta di leggere o scrivere `calendar_events` o `calendar_event_voters`
- **THEN** non riceve dati e nessuna scrittura viene autorizzata

### Requirement: Scheda calendario mensile
La rotta `/calendar` MUST richiedere autenticazione, mostrare una griglia mensile navigabile (settimana lunedì-domenica) ed evidenziare le date con eventi tramite un cerchio del colore selezionato (usando il primo evento e segnalando gli altri in caso di più eventi nello stesso giorno), restando leggibile e senza overflow orizzontale a 320 CSS pixel.

#### Scenario: Data con singolo evento
- **WHEN** un membro apre `/calendar` su un mese che contiene un evento con colore `emerald`
- **THEN** la cella della data mostra un cerchio con lo stile `emerald` e selezionandola mostra il dettaglio dell'evento

#### Scenario: Data con più eventi
- **WHEN** nella stessa data cadono due eventi di colori diversi
- **THEN** la cella mostra il cerchio del primo evento con indicatore multiplo e l'elenco del giorno mostra entrambi gli eventi in ordine cronologico

#### Scenario: Navigazione tra mesi e stato vuoto
- **WHEN** il membro cambia mese con i controlli di navigazione in un mese privo di eventi
- **THEN** la griglia aggiorna il mese e segnala in modo esplicito l'assenza di eventi nel giorno o mese selezionato

#### Scenario: Visualizzazione su schermo da 320 CSS pixel
- **WHEN** un membro apre `/calendar` su una finestra larga 320 CSS pixel in Light o Dark mode
- **THEN** la griglia mensile, i controlli di navigazione e l'elenco eventi restano interamente contenuti senza scorrimento orizzontale

### Requirement: Dettaglio dell'evento
Ogni evento visibile in `/calendar` MUST mostrare nome, data, orario facoltativo (se presente), descrizione facoltativa (se presente) e colore. Se l'evento è nato da un sondaggio evento, il dettaglio MUST mostrare anche gli utenti che hanno selezionato quella data con avatar o iniziali e collegamento al profilo `/u/[username]`.

#### Scenario: Evento creato manualmente senza orario e descrizione
- **WHEN** un membro visualizza un evento creato dal pulsante admin senza orario né descrizione
- **THEN** vede nome, data e colore senza campi vuoti né sezione votanti

#### Scenario: Evento generato da un sondaggio
- **WHEN** un membro visualizza un evento creato da un sondaggio evento
- **THEN** vede nome, data, eventuale orario, eventuale descrizione, il riferimento al sondaggio d'origine e l'elenco dei votanti di quella data collegati ai rispettivi profili

### Requirement: Gestione eventi riservata agli admin
Su `/calendar` il pulsante "Nuovo evento" e le azioni di modifica ed eliminazione sugli eventi MUST essere visibili ed eseguibili solo agli utenti con `role = 'admin'`, con verifica del ruolo sul server. Creazione e modifica MUST impostare nome, data, orario facoltativo, descrizione facoltativa e colore del cerchio; l'eliminazione MUST richiedere conferma tramite `ConfirmDialog`.

#### Scenario: Visibilità dei controlli per membro vs admin
- **WHEN** un utente `user` e un utente `admin` aprono `/calendar`
- **THEN** solo l'admin vede il pulsante "Nuovo evento" e i controlli Modifica ed Elimina

#### Scenario: Creazione e modifica evento da parte dell'admin
- **WHEN** un admin crea un evento scegliendo il colore `rose` e poi lo modifica cambiando orario e colore in `violet`
- **THEN** la data si aggiorna immediatamente con il cerchio `violet` e mostra i nuovi dettagli

#### Scenario: Eliminazione evento con conferma
- **WHEN** un admin sceglie Elimina su un evento e conferma nel dialogo `ConfirmDialog`
- **THEN** l'evento viene rimosso dal calendario; annullando la conferma nessun dato cambia

### Requirement: Lettura del mese allineata alla finalizzazione
Nel caricamento di `/calendar` il sistema MUST leggere il mese e i relativi dettagli in parallelo alla finalizzazione dei sondaggi evento e, se la finalizzazione ha modificato qualcosa, MUST rileggere prima di rispondere, così che eventi, votanti e sondaggi in pareggio mostrati corrispondano sempre allo stato successivo alla finalizzazione.

#### Scenario: Nessuna finalizzazione da eseguire
- **WHEN** un membro oppure un admin apre `/calendar` e non esistono sondaggi evento scaduti da finalizzare
- **THEN** il mese viene letto una sola volta e gli eventi mostrati sono quelli correnti

#### Scenario: Evento creato dalla finalizzazione
- **WHEN** un membro apre `/calendar` nel mese in cui un sondaggio evento appena scaduto ha una data vincente
- **THEN** l'evento con i relativi votanti compare nel calendario già al primo caricamento della pagina

#### Scenario: Pareggio visibile agli admin
- **WHEN** un admin apre `/calendar` mentre un sondaggio evento appena scaduto è in pareggio
- **THEN** il riquadro dei sondaggi evento in pareggio da decidere include subito quel sondaggio

#### Scenario: Mese richiesto nell'indirizzo
- **WHEN** un membro apre `/calendar?mese=...` oppure `/calendar?giorno=...`
- **THEN** la pagina mostra il mese e il giorno richiesti anche quando la finalizzazione ha imposto una seconda lettura
