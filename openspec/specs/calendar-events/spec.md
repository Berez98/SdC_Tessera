# calendar-events Specification

## Purpose

Consentire ai membri autenticati di consultare gli appuntamenti della community in una scheda Calendario dedicata, con evidenziazione visiva tramite cerchi colorati, dettaglio degli eventi (inclusi i votanti provenienti da sondaggi evento) e gestione completa riservata agli amministratori.

## Requirements

### Requirement: Dati degli eventi del calendario e votanti associati
Il sistema MUST persistere ogni evento in `public.calendar_events` con titolo (2-300 caratteri), descrizione facoltativa (max 2000), luogo facoltativo `location` (max 200 caratteri), data `event_date`, orario facoltativo `event_time`, colore ammesso (default `blue`), creatore `created_by` ed eventuali riferimenti univoci a sondaggio e opzione d'origine. I votanti dell'opzione vincente MUST essere salvati in `public.calendar_event_voters`.

#### Scenario: Evento creato manualmente con soli campi obbligatori
- **WHEN** un membro o amministratore salva un evento con titolo valido, data e colore senza descrizione, luogo né orario
- **THEN** l'evento viene persistito con descrizione, luogo e orario nulli e nessun votante associato

#### Scenario: Luogo valido o troppo lungo
- **WHEN** si tenta di salvare un evento con `location` di 201 caratteri, anche tramite API REST diretta
- **THEN** il database rifiuta la scrittura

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
La migration MUST abilitare la RLS su `public.calendar_events` e `public.calendar_event_voters`: tutti gli autenticati possono leggere eventi e votanti; l'inserimento di eventi è consentito agli autenticati con `created_by = auth.uid()`; aggiornamento ed eliminazione spettano al creatore (`created_by = auth.uid()`) o all'admin (`public.is_admin()`); nessuna scrittura diretta su `calendar_event_voters` è consentita e gli anonimi MUST NOT accedere ai dati.

#### Scenario: Lettura da parte di un membro
- **WHEN** un membro `user` autenticato apre il calendario o interroga `calendar_events` e `calendar_event_voters`
- **THEN** legge tutti gli eventi e i relativi votanti

#### Scenario: Scrittura diretta tentata da un non admin
- **WHEN** un utente `user` tenta di modificare o eliminare un evento creato da un altro utente oppure di inserire un evento con `created_by` diverso da `auth.uid()` tramite API REST diretta o Server Action
- **THEN** l'operazione viene negata prima di modificare alcun dato

#### Scenario: Creazione e gestione del proprio evento da parte di un membro
- **WHEN** un utente `user` inserisce un evento con `created_by = auth.uid()` e poi lo modifica o elimina
- **THEN** entrambe le operazioni vengono consentite

#### Scenario: Gestione globale da parte dell'admin
- **WHEN** un utente `admin` modifica o elimina un evento creato da un altro membro
- **THEN** l'operazione viene consentita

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
Ogni evento visibile in `/calendar` MUST mostrare nome, data, orario facoltativo (se presente), luogo facoltativo (se presente), descrizione facoltativa (se presente), colore, conteggio degli appunti collegati e collegamento alla pagina dettaglio `/calendar/[id]`. Se l'evento è nato da un sondaggio evento, il dettaglio MUST mostrare anche gli utenti che hanno selezionato quella data con avatar o iniziali e collegamento al profilo `/u/[username]`.

#### Scenario: Evento creato manualmente senza orario e descrizione
- **WHEN** un membro visualizza un evento creato manualmente senza orario, luogo né descrizione
- **THEN** vede nome, data, colore, conteggio appunti e collegamento a `/calendar/[id]` senza campi vuoti né sezione votanti

#### Scenario: Evento generato da un sondaggio
- **WHEN** un membro visualizza un evento creato da un sondaggio evento
- **THEN** vede nome, data, eventuale orario, eventuale luogo, eventuale descrizione, il riferimento al sondaggio d'origine, il conteggio appunti e l'elenco dei votanti collegati ai rispettivi profili

### Requirement: Gestione eventi da parte di autore o admin
Su `/calendar` e `/calendar/[id]` il pulsante "Nuovo evento" MUST essere disponibile a ogni utente autenticato, mentre modifica ed eliminazione (con `ConfirmDialog`) MUST essere visibili ed eseguibili solo dal creatore dell'evento o da un `admin`, con verifica lato server. I form MUST supportare nome, data, orario, luogo e descrizione facoltativi e colore; la risoluzione dei pareggi resta solo per `admin`.

#### Scenario: Visibilità dei controlli per membro vs admin
- **WHEN** un utente `user` e un utente `admin` aprono `/calendar` su un evento creato da un terzo membro
- **THEN** entrambi vedono il pulsante "Nuovo evento", mentre Modifica, Elimina e la risoluzione dei pareggi sono visibili all'admin e non al membro terzo (il creatore vede Modifica ed Elimina solo sui propri eventi)

#### Scenario: Creazione e modifica evento da parte dell'admin
- **WHEN** un membro o admin crea un evento scegliendo il colore `rose` e il luogo `Sala civica`, poi lo modifica cambiando orario e colore in `violet`
- **THEN** la data si aggiorna immediatamente con il cerchio `violet` e mostra i nuovi dettagli

#### Scenario: Eliminazione evento con conferma
- **WHEN** l'autore o un admin sceglie Elimina su un evento e conferma nel dialogo `ConfirmDialog`
- **THEN** l'evento viene rimosso dal calendario e gli eventuali appunti collegati restano salvati con `event_id = NULL`; annullando la conferma nessun dato cambia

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

### Requirement: Pagina dettaglio evento e appunti dell'incontro
La rotta `/calendar/[id]` MUST richiedere autenticazione, mostrare i dettagli dell'evento (data e orario nel fuso locale, eventuale luogo, descrizione, eventuali votanti e azioni per autore/admin) e la sezione `Appunti dell'incontro` ordinata dal più recente, con `Scrivi i tuoi appunti` verso `/notes/new?eventId=[id]` (o `Modifica i tuoi appunti` se l'utente ha già un appunto) e il link admin `Unisci appunti di questo incontro` se esistono almeno 2 appunti.

#### Scenario: Visitatore senza ancora un appunto sull'evento
- **WHEN** un membro autenticato apre `/calendar/[id]` di un evento su cui non ha ancora pubblicato appunti
- **THEN** vede l'elenco degli appunti eventualmente pubblicati dagli altri partecipanti e il pulsante `Scrivi i tuoi appunti` collegato a `/notes/new?eventId=[id]`

#### Scenario: Visitatore che ha già pubblicato un appunto sull'evento
- **WHEN** un membro autenticato apre `/calendar/[id]` di un evento per cui esiste già un suo appunto
- **THEN** il pulsante principale diventa `Modifica i tuoi appunti` e punta alla modifica o al dettaglio del proprio appunto

#### Scenario: Collegamento rapido admin al merge dell'incontro
- **WHEN** un amministratore apre `/calendar/[id]` di un evento che ha almeno 2 appunti collegati
- **THEN** vede il collegamento `Unisci appunti di questo incontro` con gli ID di quegli appunti già passati alla schermata `/admin/notes/merge`
