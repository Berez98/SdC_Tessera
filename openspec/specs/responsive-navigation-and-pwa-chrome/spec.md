# responsive-navigation-and-pwa-chrome Specification

## Purpose

Definisce la shell di navigazione responsiva per Web desktop e PWA mobile (iOS 16.4+ e Android), con gestione delle safe area, barra inferiore su schermi piccoli, header sticky su desktop e assenza di overflow orizzontale fino a 320 CSS pixel.

## Requirements

### Requirement: Shell unificata per desktop e mobile
Tutte le pagine autenticate (`/`, `/u/[username]`, `/settings/profile`, `/admin/*`) MUST condividere una shell di navigazione coerente. Su desktop (`md+`) MUST mostrare una top bar sticky compatta con brand cliccabile verso `/`, navigazione principale, menu Admin condizionale e controlli profilo/tema; su mobile (`< md`) MUST mostrare una top bar compatta e una barra di navigazione inferiore fissa.

#### Scenario: Navigazione su desktop
- **WHEN** un utente autenticato visualizza una pagina su schermo desktop
- **THEN** vede il brand cliccabile verso la home, i collegamenti principali e l'accesso al proprio profilo e alle impostazioni in un'unica barra superiore compatta

#### Scenario: Navigazione su mobile tramite Bottom Bar
- **WHEN** un utente autenticato apre l'app su uno smartphone
- **THEN** vede la barra inferiore fissa con le voci `Feed`, `Crea`, `Profilo`, `Impostazioni` (e `Admin` se amministratore) con target tattili di almeno 44×44 CSS pixel

#### Scenario: Coerenza nelle pagine admin
- **WHEN** un amministratore apre `/admin/users`, `/admin/users/[id]/edit`, `/admin/polls` oppure `/admin/cleanup`
- **THEN** la shell di navigazione principale rimane disponibile per spostarsi tra le sezioni admin e tornare al feed

### Requirement: Adattamento PWA per iOS e Android con safe area
Il viewport e i contenitori della PWA MUST dichiarare `viewportFit: "cover"` e rispettare `env(safe-area-inset-top)` e `env(safe-area-inset-bottom)` su header fisso, bottom navigation e modali a schermo intero. Il colore della barra di sistema (`themeColor`) MUST adattarsi al tema chiaro o scuro attivo.

#### Scenario: Apertura in modalità standalone su iOS con notch o barra inferiore
- **WHEN** l'app viene aperta dalla schermata Home su iOS
- **THEN** top bar, contenuto principale e bottom navigation non risultano coperti dalla status bar né dall'indicatore Home inferiore

#### Scenario: Stabilità del layout a 320 CSS pixel
- **WHEN** una qualsiasi vista viene aperta a 320 CSS pixel di larghezza
- **THEN** non compare alcun overflow orizzontale e il contenuto scorrevole non resta nascosto sotto la bottom navigation

### Requirement: Pagina di accesso `/login` rinnovata
La pagina `/login` MUST presentare una card centrata con l'identità visiva di SdC Tessera, campi accessibili ad alto contrasto in tema chiaro e scuro e nessun collegamento alla registrazione pubblica.

#### Scenario: Visualizzazione su mobile e desktop
- **WHEN** un visitatore non autenticato apre `/login`
- **THEN** visualizza la card di accesso centrata con il brand dell'app, il form e nessun link di registrazione
