## MODIFIED Requirements

### Requirement: Tessera in cima alla pagina profilo
La pagina `/u/[username]` MUST mostrare in cima una tessera fedeltà con fascia tema sottile, simbolo del gruppo, nome «Riprendiamoci», etichetta «Tessera», badge `Admin` per gli admin, avatar o iniziali, nome, `@username`, bio, QR code in zona dedicata (affiancata su `sm+`, centrata su mobile, assente senza QR), data di iscrizione, numero di post e azione contestuale.

#### Scenario: Tessera di un membro con dati completi
- **WHEN** un membro autenticato apre `/u/<username>` di un profilo con avatar, nome e cognome valorizzati e bio
- **THEN** vede la tessera fedeltà compatta con fascia tema sottile, logo, «Riprendiamoci» e «Tessera», avatar, nome e cognome, `@username`, bio, data di iscrizione e numero di post, senza badge `Admin`

#### Scenario: Tessera con QR code su desktop e mobile
- **WHEN** un membro autenticato apre `/u/<username>` di un profilo che ha anche un contenuto QR
- **THEN** vede il QR code su sfondo bianco nella sua zona dedicata accanto a identità e bio su `sm+` (o centrato sotto un divisore tratteggiato su 320 CSS pixel), sopra la fascia inferiore compatta con data di iscrizione, numero di post e azione contestuale, senza spazio vuoto accanto al QR

#### Scenario: Profilo senza QR code
- **WHEN** un membro autenticato apre il profilo di un membro privo di contenuto QR
- **THEN** la tessera non mostra alcuna zona QR, divisore dedicato o segnaposto vuoto, mantenendo il corpo dell'identità a piena larghezza e la fascia inferiore con data di iscrizione e numero di post

#### Scenario: Profilo minimale
- **WHEN** un membro autenticato apre il profilo di un membro senza avatar e senza bio
- **THEN** la tessera mostra le iniziali al posto dell'avatar e nessun blocco vuoto per la bio; nome, `@username`, data di iscrizione e numero di post restano presenti

#### Scenario: Amministratore
- **WHEN** un membro autenticato apre il profilo di un membro con ruolo `admin`
- **THEN** la tessera mostra il badge `Admin` nell'intestazione

#### Scenario: Contenuto della pagina preservato
- **WHEN** la pagina profilo viene resa con la tessera
- **THEN** pulsante contestuale, elenco paginato dei post, pagina 404 per username inesistente e distinzione tra errore di lettura e profilo inesistente restano quelli definiti da `user-profiles` e `mixed-feed`
