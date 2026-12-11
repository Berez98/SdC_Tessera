# Spec Delta: user-profiles

## ADDED Requirements

### Requirement: Dati anagrafici e contenuto QR della tessera
`public.profiles` MUST avere `first_name` text nullable e `last_name` text nullable, ciascuno lungo da 1 a 60 caratteri quando valorizzato, e `qr_content` text nullable: testo su una sola riga, senza caratteri di controllo, lungo al massimo 200 caratteri e diverso da una stringa vuota o di soli spazi. Lo schema MUST essere versionato in una migration e rappresentato da tipi TypeScript coerenti.

#### Scenario: Profili esistenti dopo la migration
- **WHEN** la migration viene applicata a profili già esistenti
- **THEN** ogni profilo riceve `first_name`, `last_name` e `qr_content` nulli e gli altri dati restano invariati

#### Scenario: Nome oltre il limite
- **WHEN** si tenta di salvare un `first_name` o un `last_name` di 61 caratteri, anche tramite API REST diretta
- **THEN** il database rifiuta l'intera modifica

#### Scenario: Contenuto QR oltre il limite o su più righe
- **WHEN** si tenta di salvare un `qr_content` di 201 caratteri o contenente un carattere di controllo, anche tramite API REST diretta
- **THEN** il database rifiuta l'intera modifica

#### Scenario: Valori ai limiti
- **WHEN** vengono salvati un nome di 60 caratteri e un contenuto QR di 200 caratteri senza caratteri di controllo
- **THEN** la modifica viene accettata

#### Scenario: Nome di soli spazi
- **WHEN** si tenta di salvare un `first_name` fatto solo di spazi, anche tramite API REST diretta
- **THEN** il database rifiuta la modifica

### Requirement: Contenuto QR modificabile solo dagli admin
Il trigger su `public.profiles` MUST impedire a un client non admin di cambiare `qr_content`, anche tramite API REST diretta, rifiutando l'intero aggiornamento che lo tenta; gli admin MUST poter cambiare il contenuto QR di qualsiasi profilo. Un aggiornamento di un non admin che lascia `qr_content` invariato MUST restare consentito.

#### Scenario: Tentativo del membro
- **WHEN** un utente `user` invia un aggiornamento del proprio profilo cambiando `qr_content`
- **THEN** l'intero aggiornamento viene rifiutato e anche gli altri campi del tentativo non vengono salvati

#### Scenario: Modifica del proprietario senza cambio del contenuto QR
- **WHEN** un utente `user` aggiorna display name, nome, cognome, bio, tema o avatar mantenendo invariato `qr_content`
- **THEN** l'aggiornamento viene accettato

#### Scenario: Modifica amministrativa
- **WHEN** un admin imposta, sostituisce o rimuove il contenuto QR di un profilo, proprio o altrui
- **THEN** la modifica viene accettata se rispetta i vincoli del database

## MODIFIED Requirements

### Requirement: Pagina profilo pubblica `/u/[username]`
Per un utente autenticato che apre `/u/[username]` il sistema MUST mostrare la tessera del profilo con il tema del profilo: fascia, avatar circolare oppure iniziali stilizzate se assente, il nome del membro, `@username`, badge `Admin` se applicabile, bio, data di iscrizione, numero di post pubblicati e QR code se presente. Uno username inesistente MUST produrre la pagina 404; un fallimento della lettura MUST essere distinto dal profilo inesistente.

#### Scenario: Profilo esistente
- **WHEN** un membro autenticato apre `/u/<username>` di un profilo esistente con tema `emerald`
- **THEN** vede la tessera con fascia, bordo avatar e badge nel tema `emerald`, avatar oppure iniziali, nome e cognome se valorizzati altrimenti il nome visualizzato, `@username`, eventuale badge `Admin`, bio, data di iscrizione e numero di post

#### Scenario: Username inesistente
- **WHEN** un membro autenticato apre `/u/<username>` di un profilo che non esiste
- **THEN** riceve la pagina 404 senza errori del server esposti

#### Scenario: Lettura fallita
- **WHEN** la lettura del profilo o del conteggio dei post fallisce per errore del database
- **THEN** vede un errore esplicito, non una pagina 404 né un conteggio pari a zero presentato come riuscito

#### Scenario: Visitatore anonimo
- **WHEN** un visitatore senza sessione apre `/u/<username>`
- **THEN** viene reindirizzato al login senza ricevere contenuti del profilo

### Requirement: Modifica del proprio profilo
Il sistema MUST consentire a un utente autenticato di modificare, soltanto sul proprio record, `display_name`, `first_name`, `last_name`, `bio`, `theme_color` e `avatar_path` tramite un'azione server che valida gli input. Un `avatar_path` indicato MUST iniziare con la cartella del proprio id. `username`, `role`, `qr_content`, `id` e `created_at` MUST NOT essere modificabili da questa azione.

#### Scenario: Salvataggio valido
- **WHEN** l'utente salva display name, nome, cognome, bio, tema e un avatar caricato nella propria cartella
- **THEN** i dati vengono aggiornati e risultano visibili nel profilo e nel feed

#### Scenario: Avatar nella cartella di un altro utente
- **WHEN** viene inviato un `avatar_path` che non inizia con il proprio id
- **THEN** la richiesta viene rifiutata con errore di validazione e nessuna modifica

#### Scenario: Input non validi
- **WHEN** vengono inviati display name vuoto o oltre 100 caratteri, bio oltre 300 caratteri, un tema non ammesso oppure entrambi `removeAvatar` e un nuovo avatar
- **THEN** la richiesta viene rifiutata con errori sui campi e nessuna scrittura

#### Scenario: Nome o cognome non validi
- **WHEN** vengono inviati un nome o un cognome oltre 60 caratteri oppure un valore che non è una stringa
- **THEN** la richiesta viene rifiutata con errore sul campo e nessuna scrittura

#### Scenario: Nome e cognome lasciati vuoti
- **WHEN** l'utente salva svuotando Nome e Cognome
- **THEN** i due campi diventano nulli e la tessera torna a mostrare il nome visualizzato

#### Scenario: Tentativo di cambiare il contenuto QR
- **WHEN** un utente `user` invia, anche invocando l'azione direttamente, un `qrContent` insieme a dati altrimenti validi
- **THEN** gli altri campi vengono salvati e il contenuto QR del profilo resta invariato

#### Scenario: Richiesta di rimozione avatar
- **WHEN** l'utente invia `removeAvatar` vero senza un nuovo avatar
- **THEN** `avatar_path` diventa null e il file precedente viene rimosso dal bucket `avatars`

#### Scenario: Invocazione non autorizzata
- **WHEN** un anonimo o un utente senza profilo invoca l'azione direttamente
- **THEN** la richiesta viene negata prima di qualsiasi lettura o scrittura del profilo

### Requirement: Pagina delle impostazioni profilo
`/settings/profile` SHALL presentare in card ordinate e compatibili con Light e Dark mode il form profilo (display name, nome e cognome facoltativi, bio con contatore su 300, sei swatch tema con anteprima, avatar con anteprima circolare, `username` e `role` in sola lettura) e le impostazioni delle notifiche push, senza mostrare alcun box di selezione della modalità chiara/scura dell'app. MUST funzionare da tastiera e a 320 CSS pixel senza overflow con esito accessibile.

#### Scenario: Anteprima immediata del tema
- **WHEN** l'utente seleziona uno dei sei swatch
- **THEN** l'anteprima di banner, bordo avatar, badge e pulsante cambia subito, prima del salvataggio

#### Scenario: Assenza del box modalità chiara/scura nelle impostazioni
- **WHEN** l'utente apre `/settings/profile`
- **THEN** gestisce profilo e notifiche e non trova alcun selettore `Sistema / Chiaro / Scuro` in pagina

#### Scenario: Campi nome e cognome
- **WHEN** un utente autenticato apre `/settings/profile`
- **THEN** trova i campi facoltativi Nome e Cognome precompilati con i valori salvati e nessun campo per il contenuto QR della tessera

#### Scenario: Contatore della bio
- **WHEN** l'utente digita la bio
- **THEN** il contatore mostra i caratteri usati su 300 e non consente di superare il limite

#### Scenario: Anteprima locale dell'avatar
- **WHEN** l'utente seleziona un file oppure sceglie di rimuovere l'avatar
- **THEN** l'anteprima circolare mostra la nuova immagine oppure torna alle iniziali, prima del salvataggio

#### Scenario: Salvataggio riuscito o fallito
- **WHEN** l'utente invia il form
- **THEN** a successo vede una conferma e i dati aggiornati; in caso di errore vede il messaggio accessibile e conserva quanto inserito

#### Scenario: Sessione assente o profilo mancante
- **WHEN** un anonimo oppure un autenticato senza profilo apre `/settings/profile`
- **THEN** il primo viene reindirizzato al login e il secondo vede l'errore distinto con la possibilità di uscire

#### Scenario: Sezione notifiche
- **WHEN** un utente autenticato apre `/settings/profile`
- **THEN** sotto il form del profilo vede la sezione "Notifiche" con lo stato del dispositivo, il pulsante di attivazione o disattivazione, il numero di dispositivi collegati, i toggle "Avvisami per nuovi post" e "Avvisami per nuovi sondaggi" e il pulsante "Invia notifica di prova"
