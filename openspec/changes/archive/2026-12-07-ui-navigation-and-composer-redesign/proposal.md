# Proposal

## Why

L'interfaccia attuale di **SdC Tessera** (completata nella precedente fase `ui-visual-overhaul`) riunisce post e sondaggi in un unico feed con barra filtri e composer doppio, richiede un campo URL separato per generare l'anteprima di un link nei post, disperde nella barra superiore web i collegamenti alle funzioni di amministrazione, alle impostazioni del profilo e al pulsante di uscita, e propone sia in `/settings/profile` sia nell'header un selettore esplicito di tema `Sistema / Chiaro / Scuro` con etichette testuali. Separare i flussi in due schede dedicate, rendere automatica la rilevazione e l'anteprima dei link durante la scrittura dei post, compattare la barra desktop in un menu a discesa sull'identità utente e semplificare il cambio tema in un piccolo controllo icon-only Sole/Luna coerente con il tema di sistema riduce il rumore visivo e rende più immediata l'esperienza d'uso su web e PWA mobile.

## What Changes

- **Due schede separate per Post e Sondaggi**:
  - La home `/` diventa la scheda dedicata esclusivamente ai **Post** con il solo composer dei post (`Nuovo post`).
  - Viene introdotta la rotta `/polls`, scheda dedicata esclusivamente ai **Sondaggi** con il solo composer dei sondaggi (`Nuovo sondaggio`).
  - Rimosse la barra filtri `Tutti / Post / Sondaggi` dalla home e lo switch duale `Post / Sondaggio` nel composer; mantenuto il reindirizzamento retrocompatibile da `/?filter=poll` e `/?compose=poll` verso `/polls`.
  - Aggiornata la navigazione principale desktop (`Post`, `Sondaggi`) e la barra inferiore mobile (`Post`, `Sondaggi`, `Profilo`, `Impostazioni`, più `Admin` condizionale); le notifiche Web Push per i nuovi sondaggi indirizzano direttamente a `/polls`.
- **Scrittura dinamica del post con riconoscimento automatico link e anteprima**:
  - Rimosso il campo URL statico separato (`Link a un articolo (facoltativo)`) dal composer del post e dal form di modifica inline.
  - Quando l'utente incolla o scrive un URL `http://` o `https://` nel testo del post, l'applicazione riconosce automaticamente il primo collegamento pubblico valido e mostra in tempo reale una card di anteprima cliccabile (titolo, descrizione e immagine OpenGraph, oppure fallback con dominio e link) con possibilità di rimuovere l'anteprima per quell'URL senza alterare il testo.
  - Il salvataggio lato server continua a validare l'URL e a recuperare in modo autorevole i metadati OpenGraph tramite le protezioni esistenti senza modifiche allo schema del database.
- **Menu a discesa utente nella versione web desktop**:
  - Nella barra superiore desktop (`md+`), il box con avatar e nome utente diventa il trigger di un menu a discesa accessibile che raccoglie: `"Il mio profilo"` (`/u/[username]`), `"Impostazioni profilo"` (`/settings/profile`), le funzioni di amministrazione per gli utenti abilitati con `role = 'admin'` (`"Gestione utenti"`, `"Gestione sondaggi"`, `"Pulizia post"`) e il pulsante `"Esci"`.
  - Rimossi dalla barra desktop il menu `Admin` separato nella navigazione sinistra, il collegamento separato `"Impostazioni profilo"` e il pulsante `"Esci"` isolato (mantenendo accessibile l'uscita e la navigazione completa su mobile `< md`).
- **Tema di sistema predefinito e pulsante icona Sole/Luna in alto a destra**:
  - Rimossa la card/box `"Aspetto dell'app"` (`Sistema / Chiaro / Scuro`) dalla pagina `/settings/profile` e rimosse le etichette testuali dal controllo del tema nell'header.
  - L'applicazione adotta di default la modalità del sistema (`prefers-color-scheme`) e mantiene in alto a destra (in `SiteHeader` e nella pagina di accesso `/login`) un piccolo pulsante icon-only che mostra **solo** il simbolo del **Sole** quando la modalità attiva è scura (compreso il default di sistema scuro) e **solo** il simbolo della **Luna** quando la modalità attiva è chiara (compreso il default di sistema chiaro).
  - Premendo il pulsante la modalità commuta tra chiara e scura e il simbolo si aggiorna di conseguenza senza flash né icona errata al primo rendering.
- **Fuori scope**: nessuna migration SQL, nessuna modifica a schema database, policy RLS, bucket Storage, autenticazione o nuove funzionalità sociali (commenti, reazioni, chat).

## Capabilities

### New Capabilities

- `dynamic-post-link-preview`: Riconoscimento automatico degli URL HTTP/HTTPS incollati o digitati nel testo del post, recupero autenticato dell'anteprima OpenGraph in fase di composizione/modifica con possibilità di rimozione e salvataggio autorevole lato server.
- `app-theme-switcher`: Modalità chiara/scura determinata dal sistema operativo come valore predefinito senza box di selezione nelle impostazioni, abbinata a un piccolo pulsante icon-only Sole/Luna in alto a destra che mostra sempre il simbolo della modalità verso cui commutare.

### Modified Capabilities

- `mixed-feed`: Separazione del feed unico nelle due schede dedicate `/` (solo post con relativo composer) e `/polls` (solo sondaggi con relativo composer), rimozione della barra filtri e dello switch nel composer, reindirizzamenti retrocompatibili e aggiornamento dell'URL di destinazione delle notifiche push per nuovi sondaggi.
- `user-profiles`: Rimozione della sezione aspetto chiara/scura da `/settings/profile` e trasformazione del box avatar/nome utente nella barra web desktop in un menu a discesa che racchiude profilo, impostazioni, funzioni admin condizionali ed uscita.

## Impact

- **Nuove rotte e moduli**: `app/polls/page.tsx`, `lib/feed/link-detection.ts` (con relativi test unitari `lib/feed/link-detection.test.ts`).
- **Componenti UI e azioni modificati**: `app/page.tsx`, `app/login/page.tsx`, `app/settings/profile/page.tsx`, `app/components/site-header.tsx`, `app/components/mobile-bottom-nav.tsx`, `app/components/auth-forms.tsx`, `app/components/theme-toggle.tsx`, `app/components/feed-list.tsx`, `app/components/composer-tabs.tsx`, `app/components/post-composer.tsx`, `app/components/post-card.tsx`, `app/actions/posts.ts`, `app/actions/polls.ts`, `lib/theme/client.ts`, `lib/push/send-notifications.ts`.
- **Test da allineare**: `app/pages.test.ts`, `app/actions/posts.test.ts`, `lib/theme/client.test.ts`, `lib/push/send-notifications.test.ts`, e suite Playwright `scripts/auth-ui.mjs`, `scripts/feed-ui.mjs`, `scripts/polls-ui.mjs`, `scripts/profile-ui.mjs`, `scripts/cleanup-ui.mjs`, `scripts/push-ui.mjs`.
- **Nota sul backlog OpenSpec**: questo change raffina e supera le scelte di navigazione, composer e selettore tema introdotte nel change `ui-visual-overhaul` (completato ma non ancora archiviato).
- **Database e backend invariati**: nessun impatto su migration, RLS o colonne esistenti (`posts.link_url`, `link_title`, `link_description`, `link_image_url` già presenti).
