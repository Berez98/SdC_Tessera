# Proposal

## Why

La cartella `Redesign/` contiene i mockup approvati per le sei schermate principali di **Riprendiamoci** (Post, Sondaggi, Calendario, Appunti, editor di un appunto, Profilo/Tessera) e definisce una nuova identità visiva: palette verde con superfici tonali per Light e Dark mode, tipografia Red Hat Text / Instrument Sans / Red Hat Mono, raggi e spaziature propri, card e controlli compatti. L'app usa ancora la precedente identità blu/slate con Plus Jakarta Sans e oltre 300 classi colore letterali per gli stati di errore, successo, avviso e informazione nei componenti, quindi non riflette il design approvato e non ha i token per applicarlo. Il redesign porta il nuovo sistema all'intera applicazione, desktop e PWA mobile, senza cambiare dati, azioni, autorizzazioni né indirizzi.

## What Changes

- **Sistema di design** (sostituisce l'identità attuale):
  - Token semantici Light/Dark ricavati dai mockup (`primary`, `secondary`, `tertiary`, `error`, `background`, cinque livelli di `surface-container`, `outline`), più token di stato `success`, `warning`, `info` e tinte morbide `primary-soft`, definiti perché i mockup non li prevedono. I nomi attuali (`ink`, `surface-muted`, `border-subtle`, `accent`, `danger`) vengono mantenuti solo come alias temporanei durante la migrazione e rimossi a fine lavori.
  - Tipografia auto-ospitata con `next/font/google` (Red Hat Text per titoli, Instrument Sans per testo ed etichette, Red Hat Mono per numeri e codice) con la scala dei mockup; icone ancora `lucide-react`, con mapping 1:1 dei nomi Material Symbols usati nei mockup.
  - Componenti condivisi riscritti: pulsanti (primario, tonale, ghost, distruttivo, icona), campi, card (elevata, interattiva), badge (stato, numerico, tonale, chip tag), riquadri di stato, pattern di intestazione pagina (titolo, sottotitolo, azione primaria) e testata autore delle card.
- **Shell web e mobile**: header sticky con riquadro del logo, navigazione con icone e stato attivo, chip utente (avatar, nome, badge ruolo, chevron) che apre il menu accessibile esistente, pulsante tema. Su mobile restano la barra inferiore a 5 voci e la barra superiore compatta (Admin, impostazioni, uscita, tema), con target tattili ≥ 44×44 e safe area.
- **Schermate con mockup**, riportate per struttura e stile salvo gli scostamenti motivati nel design:
  - Post: intestazione pagina, composer collassato con trigger compatto e pulsante `Nuovo post`, card con badge `Admin`, anteprime link.
  - Sondaggi: composer collassato con switch di tipo, card con riga di stato, badge `Classico`/`Evento`, conteggio votanti in testata, opzioni con percentuale e barra di avanzamento.
  - Calendario: griglia mensile con pallini nel colore dell'evento, oggi con contorno, giorno selezionato pieno, legenda, pulsante `Oggi`, elenco `Eventi del …` con conteggio.
  - Appunti: card di ricerca e filtri, elenco di card interattive con tag.
  - Editor appunto: card dei metadati, editor con toolbar, importazione e switch `Scrivi` / `Affianca` / `Anteprima`.
  - Profilo: tessera con barra d'accento nel tema del socio, zona QR con didascalia, etichetta `Tessera valida · <anno>`, azione contestuale spostata nell'intestazione pagina, sezione `Post` con conteggio.
- **Schermate senza mockup** (login, impostazioni profilo, pagine admin, dettaglio appunto ed evento, form di modifica): stesso layout e stesse funzioni, con i token, i tipi e i componenti condivisi del nuovo sistema.
- **Anteprima dei link interni** (nuova funzione): quando un post collega un appunto o un evento dell'app, la card mostra titolo e contesto dell'oggetto collegato e naviga in-app, al posto dell'anteprima OpenGraph o del ripiego con dominio e URL.
- **Etichette e testi allineati ai mockup**: `Crea sondaggio` al posto di `Pubblica sondaggio`, `Salva appunto` al posto di `Pubblica appunto` in creazione, `Oggi` al posto di `Torna a oggi`, badge `Evento` al posto di `Sondaggio evento` nella card, «Tessera Socio» al posto di `Tessera`, stato `Aperto · Scade …` con la maiuscola dei mockup, «Colore nel calendario» al posto di «Colore cerchio nel calendario».
- **Allineamento dei test**: script UI Playwright, `app/pages.test.ts` e test unitari aggiornati a selettori, classi e testi nuovi, mantenendo la copertura a 320 CSS pixel e in Light/Dark mode; nuovo test automatico del contrasto dei token.
- **Fuori scope**: numero socio `N. 0042` (non incluso per scelta), modifiche a schema, migration, policy RLS, Service Worker, struttura del manifest, autorizzazioni delle Server Actions e logica delle azioni non legata ai link interni, contenuto delle notifiche, icone PWA e logo (già generati da `Logo.jpeg`), nuove dipendenze npm.

## Capabilities

### New Capabilities

Nessuna: tutte le modifiche raffinano capability esistenti.

### Modified Capabilities

- `design-system-and-theme`: i token semantici passano alla palette e alla tipografia dei mockup con nuovi ruoli di superficie, stato e tinte morbide; si aggiungono il pattern comune di intestazione pagina e i componenti condivisi (pulsanti, card, badge, testata autore) usati da tutte le schermate.
- `membership-card`: la tessera assume la struttura dei mockup (barra d'accento, etichetta `Tessera Socio`, zona QR con didascalia, etichetta `Tessera valida · <anno>`), l'azione contestuale esce dalla tessera e va nell'intestazione pagina, e il tema del socio colora barra d'accento, bordo avatar e badge `Admin`.
- `user-profiles`: la mappa dei sei temi fornisce le classi per barra d'accento, bordo avatar, badge e swatch (senza più banner a gradiente né pulsante accent) e l'anteprima nelle impostazioni mostra la barra d'accento.
- `calendar-events`: la griglia mensile evidenzia gli eventi con pallini nel colore dell'evento, distingue oggi (contorno) e giorno selezionato (pieno), mostra una legenda, il pulsante `Oggi` e il conteggio accanto a `Eventi del …`.
- `group-polls`: la scheda del sondaggio porta in testata riga di stato, badge `Classico`/`Evento` e numero di votanti, con badge `Admin` per gli autori amministratori.
- `dynamic-post-link-preview`: i link interni all'app (appunti ed eventi) vengono riconosciuti, mostrati in anteprima nel composer con una card di riferimento e resi nel post pubblicato con navigazione in-app, senza chiamate OpenGraph verso l'app stessa.

## Impact

- **Fondamenta**: `app/globals.css` (token, tipografia, classi di componente), `app/layout.tsx` (font e colori del tema iniziale), `lib/theme/client.ts` (colori `theme-color`), `app/manifest.ts` (`background_color` e `theme_color`).
- **Componenti condivisi e shell**: `app/components/app-shell.tsx`, `site-header.tsx`, `mobile-bottom-nav.tsx`, `theme-toggle.tsx`, `action-menu.tsx`, `confirm-dialog.tsx`, `page-skeleton.tsx`, `avatar.tsx`, `install-pwa-banner.tsx`, `link-preview-card.tsx`, `auth-forms.tsx`.
- **Schermate**: `post-card.tsx`, `post-composer.tsx`, `composer-tabs.tsx`, `feed-list.tsx`, `poll-card.tsx`, `poll-composer.tsx`, `poll-edit-form.tsx`, `calendar-view.tsx`, `calendar-event-detail.tsx`, `calendar-event-form.tsx`, `calendar-color-picker.tsx`, `membership-card.tsx`, `theme-selector.tsx`, `profile-settings-form.tsx`, `notification-settings.tsx`, `change-password-form.tsx`, `avatar-uploader.tsx`, `admin-*.tsx`, `cleanup-panel.tsx`, `app/components/notes/*`, `components/notes/MarkdownEditor.tsx`, `components/notes/MarkdownViewer.tsx` e tutte le pagine sotto `app/(app)` e `app/login`.
- **Mappe di colore e dati del feed**: `lib/profile-themes.ts` (barra al posto del banner, nessun pulsante), `lib/calendar/colors.ts` (nessuna più classe `circle` per il numero del giorno), `lib/feed/types.ts` e le selezioni `FEED_POST_SELECT`/`POLL_SELECT` in `lib/feed/queries.ts` e `lib/polls/queries.ts` leggono anche il `role` dell'autore per il badge `Admin` (colonna già leggibile da ogni autenticato).
- **Anteprima link interni**: nuovi `lib/feed/internal-links.ts` e `lib/feed/request-origin.ts`, nuovo componente `app/components/internal-link-card.tsx`; modifiche a `lib/feed/link-detection.ts`, `lib/feed/action-types.ts`, `lib/feed/queries.ts`, `app/actions/posts.ts` (classificazione del link in base all'origine della richiesta e risoluzione in batch degli oggetti collegati con il client RLS dell'utente; nessuna modifica a schema o autorizzazioni).
- **Test**: `app/pages.test.ts`, `scripts/*-ui.mjs`, `app/manifest.test.ts` (valori dei colori), `lib/profile-themes.test.ts`, `lib/calendar/colors.test.ts`, `lib/feed/link-detection.test.ts`, `app/actions/posts.test.ts`, `lib/feed/queries.test.ts`; nuovi `scripts/design-tokens.test.mjs` e `lib/feed/internal-links.test.ts`.
- **Documentazione**: `README.md` (sezioni che descrivono shell, pagine, etichette e aspetto) e `package.json` (script `test:design-tokens`).
- **Dipendenze**: nessuna nuova; si usano `next/font/google`, `tailwindcss` 4 e `lucide-react` già presenti.
- **Ordine rispetto ai change attivi**: i delta di questo change sono scritti contro lo stato risultante da `notes-and-calendar` e `ux-polish-polls-inputs-card` (completi ma non archiviati), che vanno archiviati prima di questo per non sovrascrivere i requisiti qui modificati.
