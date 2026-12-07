# Spec Delta

## MODIFIED Requirements

### Requirement: Azioni rapide sull'elenco
Per ogni sondaggio l'elenco MUST offrire "Modifica", "Chiudi sondaggio" oppure "Riapri sondaggio" secondo lo stato ed "Elimina" in stile distruttivo con conferma tramite dialogo accessibile `ConfirmDialog`, usando le stesse regole di autorizzazione e gli stessi esiti della scheda nel feed. Dopo un'azione riuscita la riga MUST riflettere il nuovo stato.

#### Scenario: Chiusura dall'elenco
- **WHEN** l'admin preme "Chiudi sondaggio" su una riga
- **THEN** la riga passa allo stato chiuso e mostra "Riapri sondaggio"

#### Scenario: Riapertura dall'elenco
- **WHEN** l'admin preme "Riapri sondaggio" su una riga chiusa
- **THEN** la riga torna allo stato aperto, senza scadenza se quella precedente era trascorsa

#### Scenario: Modifica dall'elenco
- **WHEN** l'admin sceglie Modifica, cambia domanda o scadenza e salva
- **THEN** la riga mostra i nuovi valori e le opzioni restano invariate

#### Scenario: Eliminazione confermata
- **WHEN** l'admin conferma l'eliminazione di una riga nel dialogo modale
- **THEN** il sondaggio viene rimosso dall'elenco insieme alle sue opzioni e ai suoi voti

#### Scenario: Conferma annullata
- **WHEN** l'admin annulla la conferma di eliminazione nel dialogo modale
- **THEN** la riga resta e nessun dato cambia

#### Scenario: Azione fallita
- **WHEN** una delle azioni fallisce
- **THEN** l'errore viene mostrato in modo accessibile e la riga resta nello stato precedente

### Requirement: Collegamento nella navigazione admin
La shell di navigazione SHALL rendere accessibili agli amministratori "Gestione utenti" (`/admin/users`), "Gestione sondaggi" (`/admin/polls`) e "Pulizia post" (`/admin/cleanup`) sia dal menu desktop sia dalla sezione Admin su mobile, mantenendo la navigazione presente anche dentro le pagine `/admin/*`. Gli utenti `user` MUST NOT vederli.

#### Scenario: Navigazione dell'admin
- **WHEN** un amministratore apre la home oppure una pagina admin
- **THEN** può accedere a "Gestione sondaggi", "Gestione utenti" e "Pulizia post" dalla navigazione principale

#### Scenario: Navigazione di un membro
- **WHEN** un utente `user` apre una qualsiasi pagina autenticata
- **THEN** nessun collegamento alle rotte `/admin/*` è presente

## ADDED Requirements

### Requirement: Coerenza visiva delle pagine amministrative
Le pagine `/admin/users`, `/admin/users/[id]/edit`, `/admin/polls` e `/admin/cleanup` MUST adottare la shell comune, le card, i filtri segmentati, i badge e il dialogo di conferma `ConfirmDialog` (inclusa la conferma di pulizia massiva in `/admin/cleanup`) compatibili con Light e Dark mode.

#### Scenario: Conferma della pulizia massiva
- **WHEN** l'amministratore avvia l'eliminazione dell'anteprima in `/admin/cleanup`
- **THEN** la conferma viene richiesta tramite `ConfirmDialog` in-app con riepilogo di post e file da rimuovere
