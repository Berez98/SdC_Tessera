# user-profiles Specification

## Purpose

Dare a ogni membro un profilo pubblico riconoscibile e personalizzabile (bio, avatar, colore tema e propri post), consultabile da tutti gli autenticati, e permettergli di modificare il proprio profilo con dati protetti a livello database.

## Requirements

### Requirement: Dati estesi del profilo
`public.profiles` MUST avere `bio` text nullable di al massimo 300 caratteri, `avatar_path` text nullable con un percorso relativo nel bucket Storage, `theme_color` text not null con default `slate` limitato a `slate`, `indigo`, `emerald`, `rose`, `amber`, `violet`, `updated_at` timestamptz not null con default corrente e le preferenze di notifica `notify_new_posts` e `notify_new_polls` boolean not null con default `true`. Lo schema MUST essere versionato in una migration e rappresentato da tipi TypeScript coerenti.

#### Scenario: Profili esistenti dopo la migration
- **WHEN** la migration viene applicata a profili già esistenti
- **THEN** ogni profilo riceve `theme_color = 'slate'`, `bio` e `avatar_path` nulli e `updated_at` valorizzato, senza perdere i dati preesistenti

#### Scenario: Bio oltre il limite
- **WHEN** si tenta di salvare una bio di 301 caratteri, anche tramite API REST diretta
- **THEN** il database rifiuta l'intera modifica

#### Scenario: Tema non ammesso o assente
- **WHEN** viene salvato un `theme_color` fuori dall'elenco oppure viene creato un profilo senza tema esplicito
- **THEN** il primo caso viene rifiutato dal database e il secondo riceve `slate`

#### Scenario: Percorso avatar non relativo
- **WHEN** viene salvato un `avatar_path` assoluto, con segmenti `..`, backslash, doppie barre o query string
- **THEN** il database rifiuta la modifica

#### Scenario: Preferenze di notifica dopo la migration
- **WHEN** la migration delle notifiche viene applicata a profili già esistenti
- **THEN** ogni profilo riceve `notify_new_posts = true` e `notify_new_polls = true` e gli altri campi restano invariati

### Requirement: Identità e data di iscrizione immutabili
Un trigger `BEFORE UPDATE` su `public.profiles` MUST impedire qualsiasi modifica di `id` e `created_at`, per tutti i chiamanti inclusi i contesti fidati, e MUST impostare `updated_at` alla data corrente a ogni aggiornamento riuscito, ignorando l'eventuale valore inviato dal client.

#### Scenario: Spostamento su un altro id
- **WHEN** un utente autenticato tenta di aggiornare il proprio profilo cambiando `id` oppure `created_at`
- **THEN** l'intero aggiornamento viene rifiutato e i dati restano invariati

#### Scenario: Timestamp di aggiornamento controllato dal server
- **WHEN** un utente aggiorna il proprio profilo inviando un `updated_at` arbitrario
- **THEN** il valore salvato è quello corrente del server e avanza rispetto al precedente

### Requirement: Username modificabile solo dagli admin
Il trigger MUST impedire a un client non admin di cambiare `username`, anche tramite API REST diretta, così gli URL `/u/[username]` restano stabili; gli admin MUST poter cambiare lo username di qualsiasi profilo. Un aggiornamento del proprietario che lascia invariati username e ruolo MUST restare consentito.

#### Scenario: Tentativo del membro
- **WHEN** un utente `user` invia un aggiornamento del proprio profilo cambiando `username`
- **THEN** l'intero aggiornamento viene rifiutato e anche gli altri campi del tentativo non vengono salvati

#### Scenario: Modifica del proprietario senza cambio username
- **WHEN** un utente `user` aggiorna display name, bio, tema o avatar mantenendo lo stesso username e ruolo
- **THEN** l'aggiornamento viene accettato

#### Scenario: Modifica amministrativa
- **WHEN** un admin cambia lo username di un altro profilo
- **THEN** la modifica viene accettata se rispetta i vincoli del database

#### Scenario: Escalation del ruolo ancora bloccata
- **WHEN** un utente `user` invia un aggiornamento con `role = 'admin'`
- **THEN** il database rifiuta l'intera modifica e `role` resta `user`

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

### Requirement: Lettura e aggiornamento con RLS
La migration MUST lasciare efficace la RLS su `public.profiles`: tutti gli autenticati possono leggere i profili, un utente può aggiornare solo il proprio record e un admin qualsiasi record tramite `public.is_admin()`. Anonimi MUST NOT leggere o scrivere profili e MUST continuare a non esistere policy INSERT o DELETE permissive per i ruoli client.

#### Scenario: Aggiornamento del proprietario
- **WHEN** un utente `user` aggiorna il proprio profilo con dati validi
- **THEN** la modifica viene accettata

#### Scenario: Aggiornamento altrui negato
- **WHEN** un utente `user` tenta di aggiornare il profilo di un altro utente
- **THEN** nessuna modifica viene persistita

#### Scenario: Aggiornamento di un altro profilo da parte dell'admin
- **WHEN** un admin aggiorna un profilo non suo
- **THEN** la modifica viene accettata se rispetta i vincoli del database

#### Scenario: Accesso anonimo
- **WHEN** un client anonimo tenta di leggere o aggiornare profili
- **THEN** non ottiene dati e non persiste modifiche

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

### Requirement: Azione contestuale sulla pagina profilo
La pagina `/u/[username]` SHALL mostrare "Modifica profilo" verso `/settings/profile` quando il visitatore è il proprietario. Quando il visitatore è un admin che guarda il profilo di un altro utente SHALL mostrare "Modifica utente" verso la pagina di modifica admin di quell'utente. Per ogni altro visitatore MUST NOT comparire un pulsante di modifica.

#### Scenario: Proprietario
- **WHEN** l'utente apre il proprio `/u/<username>`
- **THEN** vede "Modifica profilo" verso `/settings/profile` e nessun pulsante di modifica admin

#### Scenario: Admin su un profilo altrui
- **WHEN** un admin apre `/u/<username>` di un altro utente
- **THEN** vede "Modifica utente" verso `/admin/users/<id>/edit` di quell'utente

#### Scenario: Membro su un profilo altrui
- **WHEN** un utente `user` apre `/u/<username>` di un altro utente
- **THEN** nessun pulsante di modifica compare

### Requirement: Post dell'utente nella pagina profilo
La pagina `/u/[username]` MUST elencare i post di quell'utente in ordine cronologico decrescente, paginati con cursore stabile e resi con le stesse card del feed; "Carica altri" MUST caricare esclusivamente post dell'utente. Il numero di post nell'intestazione MUST corrispondere al totale dei suoi post.

#### Scenario: Paginazione per autore
- **WHEN** l'utente ha più di una pagina di post e il visitatore preme "Carica altri"
- **THEN** vengono aggiunti solo post più vecchi dello stesso autore, senza duplicati

#### Scenario: Nessun post
- **WHEN** il profilo non ha post e la lettura riesce
- **THEN** compare un messaggio esplicito di assenza post e nessun pulsante "Carica altri"

#### Scenario: Caricamento fallito
- **WHEN** la lettura della prima pagina o di una pagina successiva fallisce
- **THEN** viene mostrato un errore con possibilità di riprovare, non presentato come assenza di post

#### Scenario: Azioni sulle card coerenti con il feed
- **WHEN** autore, altro membro e admin visualizzano una card nella pagina profilo
- **THEN** modifica, eliminazione e lightbox seguono le stesse regole del feed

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

### Requirement: Temi del profilo
I sei temi (`slate`, `indigo`, `emerald`, `rose`, `amber`, `violet`) MUST essere definiti in una mappa statica e tipizzata che associa a ogni valore le classi di stile complete per gradiente del banner, bordo avatar con offset coerente con la superficie, badge e pulsante accent, compatibili con Light e Dark mode e presenti nel CSS generato. Un valore non riconosciuto MUST degradare su `slate` senza errori a runtime.

#### Scenario: Tema applicato
- **WHEN** un profilo con `theme_color = 'emerald'` viene reso in tema chiaro oppure scuro
- **THEN** banner, bordo avatar, badge e pulsante usano le classi del tema `emerald` mantenendo contrasto leggibile

#### Scenario: Valore non riconosciuto
- **WHEN** viene reso un profilo con un `theme_color` non presente nella mappa
- **THEN** viene usato il tema `slate` senza eccezioni

#### Scenario: Classi presenti nel CSS di build
- **WHEN** viene eseguito il build di produzione
- **THEN** le classi di tutti e sei i temi sono presenti nel CSS generato

### Requirement: Integrazione in navigazione e feed
Su versione web desktop (`md+`), il box nell'header con avatar e nome utente MUST aprire un menu a discesa accessibile che raccoglie profilo, impostazioni, funzioni admin condizionali ed uscita, rimuovendo tali voci sparse dalla barra principale. Su mobile (`< md`), la barra inferiore espone le schede principali e le azioni di profilo/admin; le card del feed MUST mantenere avatar e nome autore cliccabili verso `/u/[username]`.

#### Scenario: Navigazione dall'header
- **WHEN** un utente autenticato apre una pagina con la shell principale su desktop
- **THEN** dal menu a discesa su avatar e nome raggiunge `"Il mio profilo"` (`/u/<username>`) e `"Impostazioni profilo"` (`/settings/profile`)

#### Scenario: Menu a discesa utente per membro standard su desktop
- **WHEN** un utente con ruolo `user` apre il menu a discesa dal proprio box avatar e nome su desktop
- **THEN** vede `"Il mio profilo"`, `"Impostazioni profilo"` e `"Esci"`, e non vede le voci di amministrazione

#### Scenario: Menu a discesa utente per amministratore su desktop
- **WHEN** un utente con ruolo `admin` apre il menu a discesa dal proprio box avatar e nome su desktop
- **THEN** vede `"Il mio profilo"`, `"Impostazioni profilo"`, le voci admin (`"Gestione utenti"`, `"Gestione sondaggi"`, `"Pulizia post"`) ed `"Esci"`

#### Scenario: Chiusura accessibile del menu a discesa
- **WHEN** il menu utente è aperto e l'utente preme `Escape`, clicca all'esterno oppure seleziona una voce
- **THEN** il menu si chiude e alla pressione di `Escape` il focus torna sul pulsante del menu utente

#### Scenario: Navigazione dalla bottom bar mobile
- **WHEN** un utente autenticato usa l'app su smartphone
- **THEN** la bottom bar consente di raggiungere direttamente `Post`, `Sondaggi`, il proprio `/u/<username>`, `/settings/profile` e (se admin) le funzioni `Admin`

#### Scenario: Navigazione dalle card
- **WHEN** il feed mostra una card
- **THEN** avatar oppure iniziali e nome dell'autore portano a `/u/<username>` dell'autore

#### Scenario: Card senza avatar
- **WHEN** l'autore non ha un avatar oppure la firma del suo URL fallisce
- **THEN** la card mostra le iniziali e testo, link e foto del post restano disponibili

#### Scenario: Funzioni esistenti preservate
- **WHEN** un utente `user` oppure un admin apre l'applicazione
- **THEN** badge ruolo, logout e collegamenti admin condizionali restano disponibili secondo il ruolo (nel menu a discesa su desktop e nella barra/drawer su mobile)

### Requirement: Dati anagrafici e contenuto QR multilinea della tessera
`public.profiles` MUST avere `first_name` e `last_name` text nullable (1–60 caratteri ciascuno) e `qr_content` text nullable lungo al massimo 200 caratteri, diverso da stringa vuota o di soli spazi/a capo, anche su più righe tramite `\n` e senza altri caratteri di controllo (`chr(1)–chr(9)`, `chr(11)–chr(31)`, `chr(127)`). Lo schema MUST essere versionato in una migration con tipi TypeScript coerenti.

#### Scenario: Profili esistenti dopo la migration
- **WHEN** la migration viene applicata a profili già esistenti
- **THEN** i valori `first_name`, `last_name` e `qr_content` già salvati restano invariati e tutti i dati preesistenti restano validi

#### Scenario: Nome oltre il limite
- **WHEN** si tenta di salvare un `first_name` o un `last_name` di 61 caratteri, anche tramite API REST diretta
- **THEN** il database rifiuta l'intera modifica

#### Scenario: Contenuto QR multilinea valido
- **WHEN** si salva un `qr_content` contenente ritorni a capo `\n` (entro 200 caratteri e senza spazi o righe vuote esterne)
- **THEN** la modifica viene accettata e il contenuto viene persistito preservando gli a capo

#### Scenario: Contenuto QR oltre il limite o con caratteri di controllo
- **WHEN** si tenta di salvare un `qr_content` di 201 caratteri, fatto solo di spazi o a capo, oppure contenente un carattere di controllo diverso da `\n` (es. tabulazione `\t`, `\r` o `DEL`), anche tramite API REST diretta
- **THEN** il database rifiuta l'intera modifica

#### Scenario: Valori ai limiti
- **WHEN** vengono salvati un nome di 60 caratteri e un contenuto QR di 200 caratteri su più righe senza altri caratteri di controllo
- **THEN** la modifica viene accettata

#### Scenario: Nome di soli spazi
- **WHEN** si tenta di salvare un `first_name` fatto solo di spazi, anche tramite API REST diretta
- **THEN** il database rifiuta la modifica
