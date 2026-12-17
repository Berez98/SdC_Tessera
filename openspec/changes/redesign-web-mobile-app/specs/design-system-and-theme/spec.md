# Spec Delta

## MODIFIED Requirements

### Requirement: Token semantici e gerarchia visiva dei controlli
L'interfaccia MUST adottare token semantici per Light e Dark mode: accento primario, ruoli secondario e terziario, errore, sfondo, cinque livelli di superficie, testi primario e secondario, contorni e stati di successo, avviso e informazione. Tipografia, dimensioni, raggi, spaziature e transizioni MUST avere gli stessi valori in entrambi i temi, con icone vettoriali e pulsanti primari, tonali, ghost, icona e distruttivi distinti. Testi e controlli MUST mantenere contrasto accessibile.

#### Scenario: Distinzione tra azione primaria e distruttiva
- **WHEN** un pannello o una card mostra insieme un'azione di conferma e un'azione di eliminazione
- **THEN** l'azione di eliminazione usa lo stile semantico distruttivo distinto dal pulsante primario

#### Scenario: Leggibilità in Light e Dark mode
- **WHEN** l'utente visualizza feed, form, badge e stati di errore in tema chiaro o scuro
- **THEN** superfici, bordi, testi secondari e anelli di focus restano chiaramente leggibili

#### Scenario: Card in rilievo sullo sfondo
- **WHEN** una card è resa sullo sfondo della pagina in Light o Dark mode
- **THEN** la card usa una superficie di livello superiore allo sfondo, un bordo visibile e il raggio previsto dal design system

#### Scenario: Una sola azione primaria per vista
- **WHEN** una schermata mostra la propria azione principale insieme ad azioni secondarie, per esempio `Nuovo evento` accanto a `Modifica`
- **THEN** solo l'azione principale usa il pulsante primario pieno e le azioni secondarie usano lo stile tonale o ghost

#### Scenario: Riquadri di stato
- **WHEN** l'interfaccia mostra un esito di successo, un avviso o un'informazione, per esempio la conferma di un salvataggio o un pareggio da risolvere
- **THEN** il riquadro usa il colore del rispettivo stato, resta leggibile in entrambi i temi e comunica l'esito anche tramite testo e ruolo accessibile

#### Scenario: Coerenza tra schermate
- **WHEN** l'utente passa da una schermata con mockup, per esempio il calendario, a una senza, per esempio le impostazioni profilo
- **THEN** campi, pulsanti, card, badge e messaggi di stato hanno lo stesso aspetto nei due casi

#### Scenario: Testo dei campi su schermi stretti
- **WHEN** un campo di testo riceve il focus su uno schermo largo meno della larghezza desktop
- **THEN** il testo del campo è di almeno 16 CSS pixel, così i browser mobile non ingrandiscono la pagina al tocco

## ADDED Requirements

### Requirement: Intestazione comune delle pagine principali
Le pagine `Post`, `Sondaggi`, `Calendario`, `Appunti` e `Profilo` MUST iniziare con un'intestazione composta dal titolo della pagina, da un sottotitolo descrittivo e, quando la pagina ha un'azione principale, dal pulsante che la avvia. L'intestazione MUST usare la tipografia del design system e MUST stare a 320 CSS pixel senza overflow orizzontale.

#### Scenario: Pagina Post
- **WHEN** un membro autenticato apre `/`
- **THEN** in cima alla pagina vede il titolo `Post`, il sottotitolo «Aggiornamenti, link utili e foto condivise dal gruppo.» e il pulsante `Nuovo post`

#### Scenario: Pagina Sondaggi
- **WHEN** un membro autenticato apre `/polls`
- **THEN** vede il titolo `Sondaggi`, il sottotitolo «Proposte, votazioni e disponibilità per gli eventi del gruppo.» e il pulsante `Nuovo sondaggio`

#### Scenario: Pagina Calendario
- **WHEN** un membro autenticato apre `/calendar`
- **THEN** vede il titolo `Calendario`, il sottotitolo «Riunioni, assemblee e appuntamenti condivisi del gruppo.» e il pulsante `Nuovo evento`

#### Scenario: Pagina Appunti
- **WHEN** un membro autenticato apre `/notes`
- **THEN** vede il titolo `Appunti`, il sottotitolo «Verbali, bozze e documenti condivisi dal gruppo.» e il pulsante `Nuovo appunto`

#### Scenario: Pagina Profilo
- **WHEN** un membro autenticato apre `/u/<username>`
- **THEN** vede il titolo `Profilo socio` seguito dalla tessera e, se ha diritto alla modifica, dal pulsante di modifica nell'intestazione

#### Scenario: Larghezza minima
- **WHEN** una di queste pagine è aperta a 320 CSS pixel
- **THEN** titolo, sottotitolo e pulsante restano contenuti senza scorrimento orizzontale, anche quando il pulsante va a capo sotto il titolo

### Requirement: Testata autore uniforme nelle card
Le card di post e sondaggi MUST mostrare la stessa testata: avatar o iniziali e nome dell'autore collegati al suo profilo, badge `Admin` quando l'autore è amministratore, `@username`, data relativa e, solo per autore e amministratore, il pulsante del menu azioni.

#### Scenario: Card di un autore amministratore
- **WHEN** un membro visualizza una card di post o sondaggio il cui autore ha ruolo `admin`
- **THEN** la testata mostra il badge `Admin` accanto al nome dell'autore

#### Scenario: Card di un autore membro
- **WHEN** un membro visualizza una card il cui autore ha ruolo `user`
- **THEN** la testata non mostra alcun badge ruolo

#### Scenario: Menu azioni secondo il ruolo
- **WHEN** l'autore, un amministratore e un altro membro visualizzano la stessa card
- **THEN** autore e amministratore vedono il pulsante del menu azioni in testa alla card e l'altro membro no

#### Scenario: Autore senza avatar
- **WHEN** l'autore non ha un avatar oppure il suo indirizzo non è disponibile
- **THEN** la testata mostra le iniziali al posto dell'immagine e nome e `@username` restano collegati al profilo
