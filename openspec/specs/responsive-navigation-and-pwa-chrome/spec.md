# responsive-navigation-and-pwa-chrome Specification

## Purpose

Definisce la shell di navigazione responsiva per Web desktop e PWA mobile (iOS 16.4+ e Android), con gestione delle safe area, barra inferiore su schermi piccoli, header sticky su desktop e assenza di overflow orizzontale fino a 320 CSS pixel.

## Requirements

### Requirement: Shell unificata per desktop e mobile
Tutte le pagine autenticate (`/`, `/polls`, `/calendar`, `/u/[username]`, `/settings/profile`, `/admin/*`) MUST condividere una shell coerente: su desktop (`md+`) top bar sticky con brand `"Riprendiamoci"`, link `Post`, `Sondaggi`, `Calendario` e menu utente (con Admin condizionale); su mobile (`< md`) top bar con brand `"Riprendiamoci"`, impostazioni rapide, uscita e tema, più bottom bar con `Post`, `Sondaggi`, `Calendario`, `Profilo` (e `Admin` condizionale) con target ≥ 44×44px.

#### Scenario: Navigazione su desktop
- **WHEN** un utente autenticato visualizza una pagina su schermo desktop
- **THEN** vede il brand `"Riprendiamoci"` cliccabile verso la home, i collegamenti principali (`Post`, `Sondaggi`, `Calendario`) e il menu utente con accesso al proprio profilo, alle impostazioni e alle funzioni admin se abilitato

#### Scenario: Navigazione su mobile tramite Bottom Bar
- **WHEN** un utente autenticato apre l'app su uno smartphone
- **THEN** vede la barra inferiore fissa con le voci `Post`, `Sondaggi`, `Calendario`, `Profilo` (e `Admin` se amministratore) e il collegamento rapido alle impostazioni nella top bar mobile, tutti con target tattili di almeno 44×44 CSS pixel e zero overflow a 320 CSS pixel

#### Scenario: Coerenza nelle pagine admin
- **WHEN** un amministratore apre `/admin/users`, `/admin/users/[id]/edit`, `/admin/polls` oppure `/admin/cleanup`
- **THEN** la shell di navigazione principale rimane disponibile per spostarsi tra Post, Sondaggi, Calendario e sezioni admin

### Requirement: Adattamento PWA per iOS e Android con safe area
Il viewport e i contenitori della PWA MUST dichiarare `viewportFit: "cover"` e rispettare `env(safe-area-inset-top)` e `env(safe-area-inset-bottom)` su header fisso, bottom navigation e modali a schermo intero. Il colore della barra di sistema (`themeColor`) MUST adattarsi al tema chiaro o scuro attivo.

#### Scenario: Apertura in modalità standalone su iOS con notch o barra inferiore
- **WHEN** l'app viene aperta dalla schermata Home su iOS
- **THEN** top bar, contenuto principale e bottom navigation non risultano coperti dalla status bar né dall'indicatore Home inferiore

#### Scenario: Stabilità del layout a 320 CSS pixel
- **WHEN** una qualsiasi vista viene aperta a 320 CSS pixel di larghezza
- **THEN** non compare alcun overflow orizzontale e il contenuto scorrevole non resta nascosto sotto la bottom navigation

### Requirement: Pagina di accesso `/login` rinnovata
La pagina `/login` MUST presentare una card centrata con l'identità visiva di **Riprendiamoci** (incluso titolo `"Accedi a Riprendiamoci"`), campi accessibili ad alto contrasto in tema chiaro e scuro e nessun collegamento alla registrazione pubblica.

#### Scenario: Visualizzazione su mobile e desktop
- **WHEN** un visitatore non autenticato apre `/login`
- **THEN** visualizza la card di accesso centrata con il brand `"Riprendiamoci"`, il form e nessun link di registrazione
