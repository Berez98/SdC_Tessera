# admin-notes-management Specification

## Purpose

Fornire agli amministratori una console dedicata per filtrare, moderare ed eseguire il merge manuale controllato e atomico di più appunti indipendenti in un unico documento riepilogativo.

## Requirements

### Requirement: Console amministrativa di gestione appunti
La rotta `/admin/notes` MUST essere accessibile esclusivamente agli utenti con `role = 'admin'` verificati lato middleware/proxy e lato server, mostrando l'elenco completo degli appunti filtrabile per evento, autore o testo, con azioni rapide `Modifica` ed `Elimina` (con `ConfirmDialog`), checkbox di selezione multipla e barra contestuale `Unisci selezionati (N)` attiva quando sono selezionati almeno 2 appunti.

#### Scenario: Accesso negato ai membri non admin
- **WHEN** un membro autenticato con `role = 'user'` visita `/admin/notes` o `/admin/notes/merge`
- **THEN** viene reindirizzato alla home e non accede ai dati né alle azioni amministrative

#### Scenario: Selezione multipla per il merge
- **WHEN** un admin seleziona 2 o più appunti nella tabella o lista di `/admin/notes` e attiva `Unisci selezionati (N)`
- **THEN** viene navigato a `/admin/notes/merge?ids=id1,id2,...` con gli ID selezionati

### Requirement: Schermata di preparazione e anteprima del merge
La pagina `/admin/notes/merge?ids=...` MUST verificare `role = 'admin'` lato server, caricare almeno 2 appunti validi tramite `getNotesByIds`, pre-compilare l'editor concatenando ogni documento con intestazione `## Appunti di [DisplayName] (@[username])` separata da `---`, proporre titolo, evento condiviso (se unico tra le sorgenti) e unione dei tag (max 5), e mostrare deselezionata per default la checkbox `Elimina gli appunti originali dopo il merge`.

#### Scenario: Pre-compilazione sicura senza eliminazione predefinita
- **WHEN** un admin apre `/admin/notes/merge?ids=id1,id2` con due appunti sullo stesso evento
- **THEN** l'editor è pre-compilato con entrambe le sezioni autore separate da `---`, l'evento condiviso è pre-selezionato e la checkbox di eliminazione delle sorgenti è deselezionata

#### Scenario: Selezione insufficiente di appunti
- **WHEN** un admin apre `/admin/notes/merge` con meno di 2 ID validi o con ID inesistenti
- **THEN** la pagina mostra un messaggio esplicito di errore e impedisce l'invio del merge

### Requirement: Funzione atomica e azione server per il merge degli appunti
Il merge MUST essere eseguito dalla funzione SQL `SECURITY INVOKER` (`SET search_path = public`) `public.merge_notes_as_admin`, invocata da `mergeNotesAsAdmin`. Entrambe MUST verificare `role = 'admin'`, richiedere almeno 2 sorgenti valide, raccogliere i `display_name` distinti in `merged_from_authors` (inclusi eventuali autori pregressi), creare la nuova nota con `author_id = auth.uid()` ed eliminare le sorgenti nella stessa transazione solo se `p_delete_sources = true`.

#### Scenario: Merge con conservazione degli appunti originali
- **WHEN** un admin modifica il testo proposto e conferma il merge lasciando deselezionata l'eliminazione delle sorgenti
- **THEN** viene creato il nuovo appunto con `merged_from_authors` popolato, gli appunti originali restano intatti e l'admin viene reindirizzato al nuovo `/notes/[id]`

#### Scenario: Merge atomico con eliminazione delle sorgenti
- **WHEN** un admin conferma il merge spuntando `Elimina gli appunti originali dopo il merge`
- **THEN** nella stessa transazione il nuovo appunto viene inserito con gli autori originali e tutte le note sorgenti vengono eliminate

#### Scenario: Invocazione non autorizzata della RPC di merge
- **WHEN** un utente `user` tenta di chiamare `public.merge_notes_as_admin` o `mergeNotesAsAdmin` direttamente
- **THEN** l'operazione fallisce con errore di autorizzazione e nessuna nota viene creata o eliminata
