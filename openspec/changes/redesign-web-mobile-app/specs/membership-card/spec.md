# Spec Delta

## MODIFIED Requirements

### Requirement: Tessera in cima alla pagina profilo
La pagina `/u/[username]` MUST mostrare in cima la tessera del socio: barra d'accento nel tema del profilo, logo, «Riprendiamoci» ed etichetta «Tessera Socio», badge `Admin` per gli admin, avatar o iniziali, nome, `@username`, bio, QR code in zona dedicata (affiancata su `sm+`, centrata su mobile, assente senza QR), data di iscrizione, numero di post ed etichetta `Tessera valida · <anno>`. L'azione contestuale MUST stare nell'intestazione della pagina, fuori dalla tessera.

#### Scenario: Tessera di un membro con dati completi
- **WHEN** un membro autenticato apre `/u/<username>` di un profilo con avatar, nome e cognome valorizzati e bio
- **THEN** vede la tessera con barra d'accento, logo, «Riprendiamoci», «Tessera Socio», avatar, nome e cognome, `@username`, bio, data di iscrizione e numero di post, senza badge `Admin` e senza pulsanti dentro la tessera

#### Scenario: Tessera con QR code su desktop e mobile
- **WHEN** un membro autenticato apre `/u/<username>` di un profilo che ha anche un contenuto QR
- **THEN** vede il QR code su sfondo bianco nella sua zona dedicata accanto a identità e bio su `sm+` (o centrato sotto un divisore su 320 CSS pixel), con la didascalia «Scansiona per verificare», sopra la fascia inferiore con data di iscrizione e numero di post

#### Scenario: Profilo senza QR code
- **WHEN** un membro autenticato apre il profilo di un membro privo di contenuto QR
- **THEN** la tessera non mostra alcuna zona QR, divisore dedicato o segnaposto vuoto, mantenendo il corpo dell'identità a piena larghezza e la fascia inferiore con data di iscrizione e numero di post

#### Scenario: Profilo minimale
- **WHEN** un membro autenticato apre il profilo di un membro senza avatar e senza bio
- **THEN** la tessera mostra le iniziali al posto dell'avatar e nessun blocco vuoto per la bio; nome, `@username`, data di iscrizione e numero di post restano presenti

#### Scenario: Amministratore
- **WHEN** un membro autenticato apre il profilo di un membro con ruolo `admin`
- **THEN** la tessera mostra il badge `Admin` nell'intestazione

#### Scenario: Etichetta di validità
- **WHEN** la tessera viene resa in un anno qualsiasi
- **THEN** la fascia inferiore mostra l'etichetta «Tessera valida · » seguita dall'anno corrente, senza che l'etichetta dichiari scadenze non gestite dall'app

#### Scenario: Contenuto della pagina preservato
- **WHEN** la pagina profilo viene resa con la tessera
- **THEN** azione contestuale nell'intestazione pagina, elenco paginato dei post con conteggio, pagina 404 per username inesistente e distinzione tra errore di lettura e profilo inesistente restano quelli definiti da `user-profiles` e `mixed-feed`

### Requirement: Tessera nei temi colore e nella larghezza minima
La tessera MUST usare il tema colore del profilo per la barra d'accento, il bordo dell'avatar e il badge `Admin`; superfici, zona QR e fascia inferiore MUST seguire il design system comune, indipendentemente dal tema. Testi e controlli della tessera MUST mantenere contrasto leggibile in Light e Dark mode e la tessera MUST restare a 320 CSS pixel senza overflow orizzontale, anche con bio lunga e nomi lunghi.

#### Scenario: Tema del profilo
- **WHEN** la tessera viene resa per un profilo con tema `emerald`, in Light e in Dark mode
- **THEN** barra d'accento, bordo avatar e badge `Admin` usano il colore del tema `emerald` e i testi restano leggibili

#### Scenario: Superfici indipendenti dal tema
- **WHEN** vengono rese due tessere di profili con temi diversi
- **THEN** differiscono solo per barra d'accento, bordo avatar e badge `Admin`, mentre sfondo, zona QR e fascia inferiore sono identiche

#### Scenario: Larghezza minima
- **WHEN** la tessera viene resa a 320 CSS pixel con una bio di 300 caratteri e nomi di 60 caratteri
- **THEN** nessun elemento esce dalla tessera e la pagina non ha scorrimento orizzontale
