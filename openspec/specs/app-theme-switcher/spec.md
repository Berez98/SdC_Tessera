# app-theme-switcher Specification

## Purpose

Definisce la gestione predefinita del tema secondo le preferenze del sistema operativo e il controllo compatto icon-only Sole/Luna posizionato in alto a destra per commutare tra modalità chiara e scura.

## Requirements

### Requirement: Modalità di sistema predefinita senza box di selezione
In assenza di preferenza esplicita salvata sul dispositivo, l'applicazione MUST applicare la modalità chiara o scura definita dal sistema operativo (`prefers-color-scheme`) e reagire alle sue variazioni in tempo reale, senza mostrare box di selezione `Sistema / Chiaro / Scuro` nelle impostazioni o nell'header.

#### Scenario: Prima visita con tema di sistema scuro
- **WHEN** un utente senza preferenza salvata apre l'app su un sistema configurato in modalità scura
- **THEN** l'interfaccia viene resa immediatamente in modalità scura prima del primo paint

#### Scenario: Prima visita con tema di sistema chiaro
- **WHEN** un utente senza preferenza salvata apre l'app su un sistema configurato in modalità chiara
- **THEN** l'interfaccia viene resa immediatamente in modalità chiara

#### Scenario: Cambio del tema di sistema senza preferenza esplicita
- **WHEN** il sistema operativo cambia tra modalità chiara e scura mentre non è salvata una preferenza manuale
- **THEN** l'applicazione aggiorna automaticamente tema e icona di commutazione

### Requirement: Pulsante icona Sole/Luna in alto a destra
Un piccolo controllo icon-only MUST essere posizionato nell'angolo superiore destro della barra di intestazione autenticata e della pagina `/login`, mostrando esclusivamente l'icona del Sole oppure della Luna senza testo visibile.

#### Scenario: Posizionamento e formato compatto
- **WHEN** l'utente visualizza una pagina autenticata oppure `/login` su desktop o mobile
- **THEN** vede all'estrema destra in alto un piccolo pulsante contenente soltanto il simbolo del Sole o della Luna

### Requirement: Coerenza automatica del simbolo Sole/Luna senza flash
Quando la modalità attiva è scura (incluso il caso predefinito con sistema scuro), il pulsante in alto a destra MUST mostrare il simbolo del **Sole** per passare alla modalità chiara; quando la modalità attiva è chiara (incluso il caso predefinito con sistema chiaro), MUST mostrare il simbolo della **Luna** per passare alla modalità scura. Al clic l'app MUST invertire la modalità attiva, aggiornare il simbolo visualizzato e persistere la scelta senza sfarfallii al caricamento.

#### Scenario: Simbolo predefinito su sistema scuro
- **WHEN** il sistema operativo è in modalità scura e non esiste una preferenza esplicita
- **THEN** l'app si apre in modalità scura e il pulsante in alto a destra mostra il simbolo del Sole

#### Scenario: Simbolo predefinito su sistema chiaro
- **WHEN** il sistema operativo è in modalità chiara e non esiste una preferenza esplicita
- **THEN** l'app si apre in modalità chiara e il pulsante in alto a destra mostra il simbolo della Luna

#### Scenario: Commutazione da scuro a chiaro e viceversa
- **WHEN** l'utente preme il pulsante con il simbolo del Sole mentre la modalità è scura
- **THEN** l'interfaccia passa alla modalità chiara, il colore di sistema si aggiorna e il pulsante mostra il simbolo della Luna (e viceversa premendo la Luna)
