# Spec Delta

## MODIFIED Requirements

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

### Requirement: Pagina delle impostazioni profilo
`/settings/profile` SHALL presentare un form per display name, bio con contatore dei caratteri su 300, un selettore visuale del tema con sei swatch cliccabili e anteprima immediata, il caricamento o la rimozione dell'avatar con anteprima circolare locale; `username` e `role` MUST essere mostrati in sola lettura. La pagina MUST inoltre presentare una sezione "Notifiche" per lo stato del dispositivo corrente, il conteggio dei dispositivi collegati e le due preferenze di notifica. MUST funzionare con tastiera e a 320 CSS pixel senza overflow e mostrare stato di attesa ed esito accessibile.

#### Scenario: Anteprima immediata del tema
- **WHEN** l'utente seleziona uno dei sei swatch
- **THEN** l'anteprima di banner, bordo avatar, badge e pulsante cambia subito, prima del salvataggio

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
