# markdown-notes Specification

## Purpose

Consentire ai membri autenticati di creare, modificare, leggere, importare/esportare e cercare appunti indipendenti in Markdown essenziale, con collegamento facoltativo agli eventi del calendario e protezione contro HTML o link non sicuri.

## Requirements

### Requirement: Persistenza e schema degli appunti
Il sistema MUST salvare ogni appunto in `public.notes` con `id` (uuid), `author_id` (`public.profiles`, `ON DELETE CASCADE`), `event_id` facoltativo (`public.calendar_events`, `ON DELETE SET NULL`), `title` (2–150 char dopo trim), `content` (1–50.000 char, non vuoto), `tags` (max 5 in minuscolo), `merged_from_authors`, `search_vector` generato in italiano (`A` titolo, `B` contenuto) con indice GIN, `created_at` e `updated_at`.

#### Scenario: Creazione con campi validi ed evento collegato
- **WHEN** un membro autenticato salva un appunto con titolo valido, contenuto Markdown e un `event_id` esistente
- **THEN** il database persiste la riga con `search_vector` popolato e `merged_from_authors` vuoto

#### Scenario: Eliminazione dell'evento collegato
- **WHEN** un evento in `public.calendar_events` collegato a uno o più appunti viene eliminato
- **THEN** gli appunti restano salvati e il loro campo `event_id` diventa `NULL`

#### Scenario: Violazione dei vincoli su titolo, contenuto o tag
- **WHEN** si tenta di salvare un appunto con titolo vuoto o superiore a 150 caratteri, contenuto vuoto o superiore a 50.000 caratteri, oppure con più di 5 tag
- **THEN** la validazione e i vincoli del database rifiutano la scrittura

### Requirement: Immutabilità dei metadati di proprietà e merge sugli appunti
Un trigger su `public.notes` MUST impostare `created_at` e `updated_at` dal server, impedire a qualsiasi chiamante di modificare `id`, `created_at` e `author_id`, aggiornare `updated_at` a ogni modifica riuscita e impedire ai client non amministratori di alterare `merged_from_authors`.

#### Scenario: Tentativo di cambio autore
- **WHEN** un client tenta di aggiornare `author_id` su un appunto esistente
- **THEN** il database rifiuta l'aggiornamento con errore di autorizzazione

#### Scenario: Aggiornamento del timestamp lato server
- **WHEN** un autore aggiorna il contenuto di un appunto inviando un `updated_at` arbitrario
- **THEN** il database salva il timestamp corrente del server ignorando quello del client

### Requirement: Accesso agli appunti con RLS
La migration MUST abilitare la RLS su `public.notes`: la lettura (`SELECT`) è consentita a tutti gli utenti autenticati; l'inserimento (`INSERT`) è consentito agli autenticati solo con `author_id = auth.uid()`; aggiornamento ed eliminazione (`UPDATE`, `DELETE`) sono consentiti esclusivamente all'autore (`author_id = auth.uid()`) oppure a un amministratore (`public.is_admin()`). I client anonimi MUST NOT leggere o scrivere appunti.

#### Scenario: Lettura condivisa tra membri
- **WHEN** un membro autenticato legge un appunto pubblicato da un altro membro
- **THEN** l'appunto e i suoi metadati risultano leggibili

#### Scenario: Modifica o eliminazione negata a non autore non admin
- **WHEN** un utente `user` tenta di modificare o eliminare l'appunto di un altro utente anche tramite API REST diretta
- **THEN** il database e le Server Actions rifiutano l'operazione senza alterare il record

#### Scenario: Accesso anonimo negato
- **WHEN** un client non autenticato interroga o scrive `public.notes`
- **THEN** non riceve alcun record e nessuna operazione di scrittura è consentita

### Requirement: Rendering Markdown sicuro e leggibile
La vista di lettura e anteprima MUST renderizzare il Markdown (inclusi titoli, grassetto, corsivo, elenchi, checklist, citazioni, codice e link) ignorando HTML grezzo non sicuro, consentendo solo link con schema `http:`, `https:` o `mailto:` e applicando stili tipografici dedicati coerenti in Light mode, Dark mode e a 320 CSS pixel senza overflow orizzontale.

#### Scenario: Blocco di HTML grezzo e link `javascript:`
- **WHEN** un appunto contiene `<script>alert(1)</script>`, `<img onerror=...>` oppure `[clicca](javascript:alert(1))`
- **THEN** nessun tag HTML arbitrario viene eseguito nel DOM e il link `javascript:` non produce un collegamento attivo eseguibile

#### Scenario: Visualizzazione di elementi tipografici GFM
- **WHEN** un membro apre un appunto con titoli H2, liste puntate, checklist `- [x]` e citazioni
- **THEN** ogni elemento viene reso con gerarchia visiva distinta in Light e Dark mode e le tabelle o blocchi di codice scorrono senza allargare la pagina oltre 320px

### Requirement: Editor Markdown leggero con bozza locale e importazione file
L'editor degli appunti MUST offrire una textarea nativa con toolbar compatta per inserire o avvolgere sulla selezione `H2`, `Grassetto`, `Corsivo`, `Elenco`, `Checklist`, `Citazione` e `Link`, switch `Scrivi` / `Anteprima` su mobile e vista affiancata opzionale su desktop, salvataggio automatico locale della bozza con avviso di ripristino e pulizia al salvataggio definitivo, oltre a un pulsante `Importa .md/.txt` client-side fino a 200 KB.

#### Scenario: Formattazione sulla selezione e anteprima
- **WHEN** l'utente seleziona una parola nella textarea e attiva `Grassetto` nella toolbar, poi passa ad `Anteprima`
- **THEN** il testo viene avvolto con `**...**` e l'anteprima mostra il testo formattato

#### Scenario: Ripristino e pulizia della bozza locale
- **WHEN** l'utente chiude o ricarica la pagina dopo aver iniziato a scrivere e poi la riapre
- **THEN** l'editor propone il ripristino della bozza locale salvata e la rimuove quando l'appunto viene salvato definitivamente

#### Scenario: Importazione di file `.md` o `.txt`
- **WHEN** l'utente seleziona un file `.md` o `.txt` entro 200 KB tramite `Importa .md/.txt`
- **THEN** il contenuto testuale viene caricato nell'editor senza upload al server; file superiori a 200 KB o estensioni non ammesse mostrano un errore di validazione

### Requirement: Elenco appunti, ricerca full-text e paginazione
La pagina `/notes` MUST richiedere autenticazione, mostrare fino a 20 appunti per pagina con paginazione a cursore, supportare ricerca full-text in italiano su titolo e contenuto, filtro per evento, tag o autore, e mostrare per ciascuna card titolo, anteprima testuale, autore cliccabile verso `/u/[username]`, eventuale badge evento cliccabile verso `/calendar/[eventId]` e badge `Unito da ...` se presenti autori originali del merge.

#### Scenario: Ricerca full-text e filtro per evento o tag
- **WHEN** un membro inserisce una ricerca testuale o seleziona un evento o un tag in `/notes`
- **THEN** la lista mostra solo gli appunti corrispondenti ordinati dal più recente con paginazione a 20 risultati

#### Scenario: Visualizzazione badge di evento e merge
- **WHEN** nell'elenco è presente un appunto collegato a un evento o risultato di un merge admin
- **THEN** la card mostra il collegamento all'evento (`/calendar/[id]`) e il badge con gli autori originali da cui è stato unito

### Requirement: Creazione, lettura, modifica, esportazione ed eliminazione appunti
Il sistema MUST esporre `/notes/new` (con supporto a `?eventId=` per pre-selezionare l'evento, normalizzazione dei tag in minuscolo max 5 e checkbox `Invia notifica al gruppo`), `/notes/[id]` (lettura completa, metadati, pulsante `Esporta .md` con download client-side e azioni `Modifica` / `Elimina` con `ConfirmDialog` per autore o admin) e `/notes/[id]/edit` (accessibile solo ad autore o admin).

#### Scenario: Creazione appunto pre-collegato da evento
- **WHEN** un membro apre `/notes/new?eventId=<id>` e invia il form con titolo, contenuto e tag `verbale, Progetto`
- **THEN** l'evento risulta pre-selezionato, i tag vengono normalizzati in `["verbale", "progetto"]`, l'appunto viene salvato e l'utente viene reindirizzato a `/notes/[id]`

#### Scenario: Esportazione client-side in Markdown
- **WHEN** un membro attiva `Esporta .md` su `/notes/[id]`
- **THEN** il browser scarica un file `.md` contenente il titolo e il testo Markdown dell'appunto senza chiamate aggiuntive al server

#### Scenario: Eliminazione dell'appunto con conferma
- **WHEN** l'autore o un admin conferma l'eliminazione dell'appunto tramite `ConfirmDialog` su `/notes/[id]`
- **THEN** l'appunto viene eliminato dal database e l'utente viene reindirizzato a `/notes`
