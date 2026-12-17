# Design

## Context

La motivazione è in `proposal.md`. Fatti che condizionano l'approccio (ricavati da codice, specifiche e mockup):

- **Token e stili oggi.** `app/globals.css` definisce variabili CSS in `:root`/`.dark`, mappate in `@theme inline` su 12 nomi (`app`, `surface`, `surface-muted`, `border-subtle`, `ink`, `ink-muted`, `accent*`, `danger*`), più le classi di componente `.button`, `.button-accent`, `.button-secondary`, `.button-ghost`, `.button-danger`, `.field`, `.card`, `.badge`, `.link` via `@apply`. Nei componenti ci sono circa 650 usi di token semantici e oltre 300 classi colore letterali per gli stati (`red`, `emerald`, `amber`, `sky`) scritte in coppie chiaro/scuro. I colori di sfondo del tema (`#f8fafc`, `#09090b`) sono ripetuti in `app/layout.tsx`, `lib/theme/client.ts` e `app/manifest.ts`.
- **Tipografia e icone oggi.** Un solo font (`Plus_Jakarta_Sans` via `next/font/google`) e `lucide-react` 1.88 in 39 file.
- **Mockup.** Sei pagine HTML statiche generate per Stitch, rese solo in Dark mode, con Tailwind da CDN e un config JS inline. I sei file condividono lo stesso blocco di token (differiscono solo nel `<title>`), che contiene anche i valori `light-*`. La navigazione è `hidden md:flex` e non esiste alcuna barra mobile: i mockup non descrivono la navigazione su smartphone.
- **Colori categorici.** I sei temi profilo (`lib/profile-themes.ts`) e gli otto colori evento (`lib/calendar/colors.ts`) sono colori di dati, non ruoli del tema: restano classi letterali complete nel sorgente perché Tailwind 4 le deve trovare nello scan.
- **Contratti dei test.** Gli script `scripts/*-ui.mjs` e `app/pages.test.ts` sono agganciati soprattutto a ruoli, etichette e testi esatti, ma anche a: elemento `article` delle card, `header` unico e primo nel documento, `p.whitespace-pre-wrap` per il testo dei post, `data-skeleton`, classi dei temi profilo (`.from-rose-500`), `bg-surface-muted` degli scheletri, `dl`/`dd` del pannello sondaggi admin e delle righe utente, marcatura esatta `>Post</h1>` e `hidden` del composer. `app/pages.test.ts` sostituisce cinque componenti dei form importandoli per percorso: quei file non vanno rinominati.
- **Change attivi.** `notes-and-calendar` e `ux-polish-polls-inputs-card` sono completi ma non archiviati; i loro delta (nuove pagine appunti, evento gestito da autore o admin, tessera fedeltà) descrivono il codice attuale. `password-management` ha due task aperti ma non tocca le stesse schermate a livello di requisiti.
- **Vincoli fissi.** Bottom bar mobile a 5 voci con target ≥ 44×44 e safe area, shell persistente, dialoghi in-app, PWA su iOS 16.4+ (niente zoom automatico sui campi), nessuna modifica a schema, RLS, azioni o indirizzi.

## Goals / Non-Goals

**Goals:**

- Un solo vocabolario di token, identico a quello dei mockup, valido per Light e Dark mode e riutilizzabile per tradurre futuri mockup senza interpretazioni.
- L'app resta coerente e funzionante dopo ogni gruppo di task: nessuna fase con schermate miste vecchio/nuovo stile oltre alle alias temporanee.
- Il contratto DOM dei test è preservato dove non è in conflitto con il design; dove cambia, il test è aggiornato nello stesso task.
- Le regole mobile (target tattili, safe area, dimensione del testo nei campi) sono esplicite perché i mockup non le coprono.

**Non-Goals:**

- Nuove funzioni oltre all'anteprima dei link interni e all'etichetta di validità della tessera.
- Riscrivere la logica dei componenti (stati, azioni, messaggi di errore, flussi di voto): cambia l'aspetto e la disposizione, non il comportamento.
- Fedeltà al pixel su mobile: i mockup sono solo desktop; su smartphone si applicano gli stessi componenti con i vincoli esistenti.
- Ripulire codice morto non toccato dal redesign (per esempio `feed-filter-bar.tsx`, che riceve solo la migrazione meccanica dei token).
- Refactor dei test al di là degli agganci cambiati.

## Decisions

### D1. Vocabolario dei mockup come canonico, con alias temporanee per i nomi attuali

I token dei mockup diventano variabili CSS in `:root` e `.dark` e sono esposte da `@theme inline` con lo stesso nome: `background`, `surface-container-lowest|low|container|high|highest`, `on-surface`, `on-surface-variant`, `surface-variant`, `outline`, `outline-variant`, `primary`, `on-primary`, `primary-container`, `on-primary-container`, `secondary*`, `tertiary*`, `error`, `on-error`, `error-container`, `on-error-container`, oltre alla scala fissa `primary-10`…`primary-80`. Regola di traduzione: ogni classe `*-light-<token>` o `*-dark-<token>` dei mockup diventa `*-<token>`. Il token `surface` dei mockup ha lo stesso valore di `background` e non viene introdotto, per non collidere con il nome attuale.

Per la fase di transizione `@theme inline` espone anche le alias dei nomi attuali: `ink` → `on-surface`, `ink-muted` → `on-surface-variant`, `surface` (oggi indica la superficie alta) → `surface-container-lowest`, `surface-muted` → `surface-container`, `border-subtle` → `outline-variant`, `app` → `background`, `accent` → `primary`, `danger` → `error`. Un task finale rimuove le alias e migra ciò che resta.

- **Perché:** rinominare è già necessario (i mockup hanno cinque superfici e due contorni contro i tre nomi attuali) e avere classi omoniche a quelle dei mockup rende la traduzione meccanica. Le alias evitano un big-bang: dal primo task ogni componente, anche non ancora toccato, rende nella nuova palette.
- **Alternative scartate:** tenere i nomi attuali rimappandoli (non copre i nuovi livelli e costringe a inventare nomi); rinominare tutto in un unico task (irreversibile a metà e non verificabile passo passo).

### D2. Valori per ciò che i mockup non definiscono

I mockup non hanno colori di stato per successo, avviso e informazione, né tinte morbide per Light mode (le card usano `primary-20`/`primary-40` che sono valori Dark). Si aggiungono quindi i token seguenti, con valori iniziali verificati (rapporto di contrasto WCAG tra parentesi):

| Token | Light | Dark | Uso |
| --- | --- | --- | --- |
| `primary-hover` / `on-primary-hover` | `#005A42` / `#FFFFFF` (8.26) | `#1DA47B` / `#00291C` (4.98) | hover del pulsante primario |
| `primary-soft` / `on-primary-soft` | `#DCF3E8` / `#00694D` (5.76) | `#003827` / `#64DBAF` (7.71) | badge tonali, riquadri icona, voce attiva |
| `primary-soft-border` | `#B7E3D0` | `#006C4F` | bordo d'accento decorativo |
| `success-container` / `on-success-container` | `#E8F5EC` / `#1E5B3A` (7.16) | `#17301F` / `#8FD9AE` (8.59) | esiti positivi, stato «Aperto» |
| `warning-container` / `on-warning-container` | `#FFF4D6` / `#6B4A00` (7.36) | `#332A0E` / `#F3D273` (9.66) | pareggi, avvisi |
| `info-container` / `on-info-container` | `#E8F3FD` / `#0B4F7A` (7.74) | `#12283A` / `#93CDF5` (8.84) | informazioni, «Scelta multipla» |

Regole d'uso ricavate dai contrasti calcolati: i campi usano `outline` per il bordo (4.49 su bianco, 6.11 su `surface-container-lowest` Dark), mai `outline-variant` (1.70 e 2.08, sotto i 3:1 richiesti per i contorni dei controlli); `outline-variant` resta per card e separatori; il testo segnaposto usa `on-surface-variant` e non `outline` (4.27 in Light).

- **Perché:** il primario è verde, quindi «successo = verde acceso» non sarebbe distinguibile; gli stati hanno contenitori propri e sono comunque annunciati da testo e ruolo. I valori sono ricavati dalle famiglie già usate oggi (emerald, amber, sky) riportate sulla nuova base.
- **Alternative scartate:** riusare `secondary-container`/`tertiary` per successo e avviso (il terziario è un rosso bruno, confondibile con l'errore); lasciare le classi letterali nei componenti (circa 330 coppie da mantenere a mano in due temi).

### D3. Tipografia auto-ospitata e regola dei 16 pixel

Tre famiglie tramite `next/font/google` come oggi: `Red_Hat_Text` (titoli), `Instrument_Sans` (testo ed etichette), `Red_Hat_Mono` (numeri e codice), con le variabili `--font-red-hat-text`, `--font-instrument-sans`, `--font-red-hat-mono` sul `<html>`. `@theme` le espone come `--font-display`, `--font-headline`, `--font-title`, `--font-body`, `--font-label`, `--font-mono`, e mantiene `--font-sans` su Instrument Sans. La scala dei mockup diventa `--text-*` con interlinea, spaziatura e peso predefiniti (`display-lg` 36/44, `headline-lg` 28/36, `headline-md` 22/28, `title-lg` 18/24, `body-lg` 16/24, `body-md` 14/20, `label-lg` 14/20 600, `label-sm` 12/16 500, `mono-md` 13/18 500).

I campi modulo (`input`, `select`, `textarea`) sotto `md` mantengono il testo a 16 CSS pixel; `body-md` (14 px) è ammesso per etichette e testi d'aiuto.

- **Perché:** `next/font/google` scarica i font alla build e li serve dal dominio dell'app, come già oggi; i mockup invece li caricano da Google Fonts a runtime, inaccettabile per una PWA e per la privacy. Sotto i 16 pixel iOS Safari ingrandisce la pagina al focus del campo.
- **Alternative scartate:** caricare i font da `fonts.googleapis.com` come nei mockup (runtime, extra richiesta, lampeggio); usare una sola famiglia (perde la distinzione tra titoli e testo voluta dal design).

### D4. Icone: restare su `lucide-react` con mapping 1:1

I mockup usano il font di icone Material Symbols tramite ligature. Si mantiene `lucide-react` mappando ogni nome:

| Material Symbols | lucide-react | Material Symbols | lucide-react |
| --- | --- | --- | --- |
| `home` | `House` | `delete` | `Trash2` |
| `bar_chart` | `ChartNoAxesColumn` | `edit`, `edit_square` | `Pencil`, `SquarePen` |
| `description`, `article` | `FileText` | `edit_note` | `NotebookPen` |
| `calendar_month`, `calendar_today` | `CalendarDays` | `search` | `Search` |
| `chevron_left` / `chevron_right` | `ChevronLeft` / `ChevronRight` | `sell` | `Tag` |
| `expand_more` / `expand_less` | `ChevronDown` / `ChevronUp` | `arrow_forward` / `arrow_back` | `ArrowRight` / `ArrowLeft` |
| `light_mode` | `Sun` (e `Moon`) | `upload_file` | `FileUp` |
| `install_desktop` | `MonitorDown` | `vertical_split` | `Columns2` |
| `download` | `Download` | `visibility` | `Eye` |
| `close` | `X` | `save` | `Save` |
| `more_horiz` | `Ellipsis` | `verified` | `BadgeCheck` |
| `add` / `check` | `Plus` / `Check` | `format_bold`, `format_italic` | `Bold`, `Italic` |
| `check_circle` / `radio_button_unchecked` | `CircleCheckBig` / `Circle` | `format_list_bulleted`, `check_box` | `List`, `ListChecks` |
| `event`, `schedule` | `CalendarClock`, `Clock` | `format_quote`, `link` | `Quote`, `Link` |

Le icone restano `aria-hidden="true"` e i nomi accessibili degli elementi che le contengono non cambiano (per esempio il menu si chiama ancora `Azioni`).

- **Perché:** `lucide-react` è già dipendenza, produce SVG accessibili senza font aggiuntivo e senza il rischio che le ligature appaiano come testo («home») prima del caricamento del font. Le forme sono equivalenti per semplicità e spessore.
- **Alternative scartate:** aggiungere Material Symbols (nuova dipendenza o file di font da ospitare, text rendering delle ligature, peso di oltre 100 KB anche in subset).

### D5. Componenti: classi CSS nella pipeline esistente più pochi componenti React

Si mantiene l'approccio attuale: classi riutilizzabili in `@layer components` in `app/globals.css`, componibili con le utility di Tailwind. Elenco finale:

- Pulsanti: `.button` (primario pieno), `.button-tonal` (sostituisce `.button-secondary`), `.button-ghost`, `.button-danger` (contenitore d'errore come nel mockup), `.button-icon` (quadrato, 44 px sotto `md`, 36 px da `md`). `.button-accent` è eliminato: le sue occorrenze diventano `.button`.
- Campi: `.field` (raggio 12, bordo `outline`, anello di focus di 2 px nel colore primario, testo ≥ 16 px sotto `md`).
- Card: `.card` (superficie `container-low`, bordo `outline-variant`, raggio 16, spaziatura 16 px sotto `sm` e 24 da `sm`), `.card-interactive` (card-ancora con hover), `.card-panel` (pannelli composer su `surface-container` con bordo d'accento).
- Badge: `.badge` con varianti `.badge-tonal`, `.badge-neutral`, `.badge-status` (con punto), `.badge-numeric`, `.badge-chip` (tag).
- Riquadri di stato: `.alert` con `.alert-success`, `.alert-warning`, `.alert-info`, `.alert-error`.
- Altri: `.icon-tile` (riquadro icona su `primary-soft`), `.page-header`/`.page-title`/`.page-subtitle`, `.segmented` per i controlli segmentati (tipo sondaggio, filtri admin), `.link` nel colore primario.

Nuovi componenti React, solo per pattern compositi: `PageHeader` (titolo, sottotitolo, azione), `CardAuthor` (testata autore di post e sondaggi), `InternalLinkCard` (riferimento a un oggetto interno).

- `PageHeader` rende l'`h1` con il solo testo del titolo (i test cercano la marcatura esatta `>Post</h1>`) e l'azione come pulsante primario.
- `CardAuthor` richiede il ruolo dell'autore per il badge `Admin`: `FeedAuthor` si arricchisce di `role` e le selezioni `FEED_POST_SELECT` e `POLL_SELECT` lo leggono. La colonna è già leggibile da ogni autenticato, quindi nessuna variazione di RLS.
- **Perché:** il codice usa già questo modello e le utility possono ancora sovrascrivere le classi. Tre componenti bastano per gli schemi ripetuti e evitano di duplicare la testata autore in due card.
- **Alternative scartate:** estrarre una libreria di componenti con proprietà per ogni variante (più superficie da testare, refactor non richiesto); usare solo utility inline (duplica le stesse venti classi su ogni card).

### D6. Shell: struttura invariata, aspetto dei mockup

- **Header.** `sticky`, bordo inferiore `outline-variant`, fondo `surface-container-lowest`, altezza 56 px sotto `md` e 64 da `md`, contenitore `max-w-5xl`. Il marchio è il link alla home con riquadro del logo e nome `Riprendiamoci`.
- **Navigazione desktop.** Quattro voci con icona; la voce attiva ha fondo `surface-container`, bordo `primary-soft-border` e icona nel colore primario.
- **Chip utente.** Il pulsante che apre il menu esistente diventa una pill (avatar, nome, badge ruolo, chevron). Resta un `button` con `aria-haspopup="menu"`: i test lo individuano così.
- **Mobile.** Barra superiore compatta (marchio, Admin per gli amministratori, impostazioni, uscita, tema) e barra inferiore a 5 voci con icona ed etichetta, voce attiva nel colore primario. Tutti i controlli della shell sono di almeno 44×44 px e rispettano le safe area.
- **Area contenuti.** `max-w-4xl`, `px-gutter-md` (16 px) sotto `sm` e `px-gutter-lg` da `sm`, `py-gutter-xl`, con la spaziatura inferiore che tiene conto della barra mobile.

Il riquadro del marchio resta bianco con bordo (non tinta `primary-soft` come nel mockup) perché il logo ufficiale ha fondo bianco.

### D7. Regole mobile e scostamenti motivati dai mockup

| Scostamento | Regola adottata | Motivo |
| --- | --- | --- |
| Target tattili | 44×44 minimo sotto `md` (i mockup usano 36 px) | Requisito esistente della shell e usabilità PWA |
| Campi a 14 px | Testo dei campi a 16 px sotto `md` | Evita lo zoom automatico di iOS Safari |
| Spaziatura card | 16 px sotto `sm`, 24 da `sm` | A 320 px il mockup lascerebbe 240 px di contenuto |
| Pagina Profilo | `h1` = nome del socio; «Profilo socio» è un'introduzione di pagina | Il requisito «il nome della tessera è il titolo principale» resta valido |
| «14 voti» in testata | «14 votanti» (votanti unici) | Corretto anche nella scelta multipla, dove voti e votanti differiscono |
| Switch tipo sondaggio | `radiogroup` con `radio`, grafica segmentata | Semantica corretta per una scelta esclusiva; i test usano `getByRole("radio")` |
| Editor appunti | Invariato: sotto `lg` solo `Scrivi` / `Anteprima`, da `lg` switch a tre voci con la vista affiancata | Requisito esistente «switch su mobile, affiancata opzionale su desktop»; cambia solo l'aspetto |
| «Oggi» nel calendario | Solo icona sotto `sm`, con etichetta «Oggi» da `sm` | A 320 px non c'è spazio per testo accanto al mese |
| Codice QR | Dimensione invariata (128 px su mobile) | Il test di decodifica dallo schermo del telefono deve continuare a passare |
| Anello di focus | 2 px (i mockup usano 1 px sui campi) | Requisito di leggibilità degli anelli di focus |
| Banner PWA | Pulsante di chiusura solo icona, nomi accessibili invariati | Aspetto del mockup senza toccare i selettori dei test |
| Menu azioni | Nome accessibile `Azioni` (mockup: «Opzioni post») | Coerente con sondaggi ed eventi e con i test |
| Numero socio «N. 0042» | Omesso | Non esiste il dato e non è stato incluso |

Traduzioni di copy adottate dai mockup: `Crea sondaggio` (ex `Pubblica sondaggio`), `Salva appunto` (ex `Pubblica appunto`, solo in creazione), `Oggi` (ex `Torna a oggi`), badge `Classico`/`Evento` (ex `Sondaggio evento` nella card), etichetta «Tessera Socio» (ex `Tessera`), stato `Aperto · Scade <relativa>`, «Colore nel calendario» (ex «Colore cerchio nel calendario») nella legenda del selettore colore e nel messaggio di validazione dei sondaggi.

Elementi richiesti dalle specifiche e assenti nei mockup, mantenuti: elenco «Vedi votanti», riquadri di esito e badge «Scelta multipla» nei sondaggi, elenco «Tutti gli eventi del mese», pannello dei pareggi e riquadro votanti nel calendario, lightbox e modifica inline dei post, istruzioni di installazione in due passi nel banner PWA.

### D8. Anteprima dei link interni

**Definizioni.** Un link è *interno* quando ha la stessa origine dell'applicazione. `parseInternalLink(url, origin)` (in `lib/feed/internal-links.ts`, funzione pura condivisa da client e server) restituisce `{ kind: "note", id }` per `/notes/<uuid>`, `{ kind: "event", id }` per `/calendar/<uuid>`, `{ kind: "page" }` per ogni altro percorso della stessa origine, altrimenti `null`.

**Origine.** Sul client è `window.location.origin`; sul server una funzione `getRequestOrigin()` in `lib/feed/request-origin.ts` la ricava da `headers()` (`x-forwarded-proto` o `https`, `x-forwarded-host` o `host`) e restituisce `null` fuori da una richiesta. Confrontare con l'origine della richiesta è sicuro: la classificazione non concede nulla, perché l'oggetto collegato è letto con il client dell'utente e quindi già filtrato dalla RLS.

**Rilevamento.** `extractFirstHttpUrl(text, origin)` accetta il primo URL valido: se ha la stessa origine di `origin` è accettato sempre (anche su `localhost` o `127.0.0.1`, così il flusso resta verificabile in sviluppo e nei test UI), altrimenti deve avere un host pubblico come oggi.

**Composer.** `previewPostLink` classifica il link: interno a un appunto o a un evento restituisce `kind: "internal"` con titolo e contesto dell'oggetto (letti con il client cookie in sola lettura), senza alcuna richiesta di rete; interno senza oggetto restituisce la card essenziale; esterno prosegue con OpenGraph. `LinkPreviewCard` mostra la card di riferimento per `kind: "internal"`. Rimozione dell'anteprima e scarto delle risposte fuori ordine restano invariati.

**Salvataggio.** In `createPost` e `updatePost` un link interno salta `fetchOpenGraph`: il post è salvato con il solo `link_url` e metadati nulli. Non si memorizza il titolo dell'oggetto: sarebbe stantio dopo una modifica o un'eliminazione.

**Resa nel feed.** `getFeedPage` classifica i `link_url` dei post della pagina, raccoglie gli id di appunti ed eventi e li risolve con due letture in batch (`.in("id", …)`) tramite il client dell'utente: appunti con autore ed evento collegato, eventi con data e orario. Il risultato è allegato al post come `linkTarget`; un oggetto assente o un errore di lettura valgono `linkTarget: null` (ripiego sulla card essenziale) e non fanno fallire la pagina. `InternalLinkCard` naviga in-app (`Link`), senza `target="_blank"`.

**Testi.** Appunto con evento: «Appunti · Collegato all'evento <titolo> del <gg/mm>»; appunto senza evento: «Appunti · di <autore>»; evento: «Calendario · <giorno data>{ · orario}»; pagina o oggetto non disponibile: titolo e indirizzo come nella card essenziale.

- **Perché:** un link all'app trattato come esterno oggi produce una richiesta OpenGraph verso l'app stessa (che risponde con il login) e una card con dominio e URL. Leggere l'oggetto a tempo di resa evita dati stantii e non tocca lo schema.
- **Alternative scartate:** salvare titolo e descrizione dell'oggetto in `link_title`/`link_description` (stantii, ambigui rispetto ai metadati OpenGraph); aggiungere una colonna `link_kind` (migration per un'informazione ricavabile dall'indirizzo).

### D9. Tessera del socio

Struttura dal mockup: striscia d'accento (6 px, nel tema del socio), intestazione con riquadro del logo, «Riprendiamoci», etichetta «Tessera Socio» e badge `Admin`, corpo a due colonne da `sm` (avatar con anello nel tema, Nome e Cognome con etichette, `@username` in monospazio primario, bio; a destra la zona QR con tessera bianca e didascalia «Scansiona per verificare»), fascia inferiore con «Membro dal», conteggio dei post e «Tessera valida · <anno>» con icona di verifica. Il numero socio è omesso.

- **Tema del socio** (scelta dell'utente): colora striscia d'accento, anello dell'avatar e badge `Admin`. `lib/profile-themes.ts` espone `bar` al posto di `banner`, con le stesse classi di gradiente (così i selettori `.from-rose-500` dei test continuano a funzionare), più `avatarRing`, `badge` e `swatch`; la chiave `button` è rimossa. Superfici, zona QR e fascia inferiore seguono i token comuni.
- **Azione contestuale** (mockup): nell'intestazione della pagina, fuori dalla tessera, come pulsante tonale; `Modifica profilo` per il proprietario, `Modifica utente` per l'amministratore su un profilo altrui, assente per gli altri.
- **Intestazione di pagina:** «Profilo socio» come introduzione; sottotitolo «La tua tessera digitale per eventi e verifiche del gruppo.» per il proprietario e «La tessera digitale del socio per eventi e verifiche del gruppo.» per gli altri. L'`h1` resta il nome del socio.
- **Etichetta di validità:** anno corrente nel fuso Europe/Rome, con `BadgeCheck` decorativa. Non rappresenta una scadenza gestita dall'app.
- **Sezione Post:** titolo `Post` con badge numerico del totale e card del feed.

### D10. Calendario

- **Griglia.** Settimana da lunedì; celle di 48 px con cerchio di 32 px per il numero del giorno; pallino di 6 px nel colore dell'evento (scelta dell'utente), fino a tre per data; oggi con contorno nel colore primario (sempre, anche con eventi); giorno selezionato con cerchio pieno primario e `aria-pressed`. Le funzioni accessibili delle celle restano invariate.
- **`lib/calendar/colors.ts`.** La chiave `circle` è rimossa (con la sua asserzione di test): `dot`, `badge`, `swatch` e `border` restano. I test che cercano `span.bg-rose-600` nella griglia continuano a passare perché i pallini conservano `style.dot`.
- **Navigazione mese.** Pulsanti icona `Mese precedente`/`Mese successivo`, etichetta del mese a `headline-md`, pulsante `Oggi` quando il mese mostrato non è quello corrente (icona con `aria-label="Oggi"` sotto `sm`).
- **Legenda** sotto la griglia: «Giorno con eventi» e «Oggi (<gg mmm>)».
- **Elenco del giorno.** `Eventi del <data>` con badge numerico; card dell'evento con badge del colore (punto e nome), orario in monospazio, luogo, chip «<n> appunti», titolo come link al dettaglio, descrizione, collegamento «Dettagli e appunti (<n>)», pulsanti tonale `Modifica` e distruttivo `Elimina` per autore e amministratore, riquadro votanti per gli eventi da sondaggio.
- Il pannello dei pareggi e l'elenco «Tutti gli eventi del mese» restano, restilizzati.

### D11. Sondaggi

- **Composer.** Pulsante `Nuovo sondaggio` nell'intestazione pagina che apre il pannello; switch di tipo segmentato; `Domanda` e `Descrizione (facoltativa)` con contatori; opzioni, scelta multipla, scadenza, colore e date candidate come oggi; pulsante `Crea sondaggio`. Il corpo resta montato quando il pannello è collassato, per conservare la bozza.
- **Card.** Testata autore con badge `Admin`; riga di stato `Aperto · Scade <relativa>` oppure `Chiuso`; sul lato destro badge `Classico` o `Evento` (con punto del colore scelto) e `<n> votanti`; badge `Scelta multipla` quando attivo; domanda a `headline-md`; descrizione in `on-surface-variant`; opzioni come righe-pulsante full-width con icona di selezione, etichetta e percentuale in monospazio, barra di avanzamento e, sotto, `<n> voti` con il dettaglio «Vedi votanti»; per la scelta multipla `<n> voti espressi` e i pulsanti `Salva voto`/`Ritira voto`. La struttura `article > … > ul > li > button` e `aria-pressed` restano invariate.

### D12. Test

Principio: i test verificano comportamento e contratti accessibili, non classi. Dove un test dipende da una classe o da una marcatura che il redesign cambia, lo stesso task lo aggiorna.

- **Da preservare:** ruoli e nomi (`Azioni`, `Nuovo post`, `Nuovo sondaggio`, `Riduci`, `Installa app`, `Chiudi banner di installazione`, `alertdialog`, `radiogroup`, `complementary`, le regioni `Dati del profilo`, `Password` e `Notifiche`), `article`/`li` delle card, `header` unico e primo nel documento, `p.whitespace-pre-wrap`, `data-skeleton`, `time[datetime]`, id dei campi, `hidden` del composer, strutture `dl` (utenti, pulizia, tessera), testi esatti dei messaggi. `app/pages.test.ts` importa cinque componenti dei form per percorso: i file non vanno rinominati.
- **Da aggiornare per progetto:** `bg-surface-muted` → `bg-surface-container` (scheletri), `Tessera` → `Tessera Socio` e classi della tessera, `Pubblica sondaggio` → `Crea sondaggio`, `Sondaggio evento` (card) → `Evento`, `Aperto · scade` → `Aperto · Scade`, chiavi della mappa dei temi (`bar` al posto di `banner`, nessun `button`), rimozione di `circle` dalla mappa dei colori evento, valori dei colori nel test del manifest, fixture con `role` dell'autore e `linkTarget`, test della card link interni. I selettori `.from-rose-500` restano validi perché la striscia d'accento usa lo stesso gradiente.
- **Nuovi:** contrasto dei token (script che legge `app/globals.css` e verifica ≥ 4.5:1 per testo e ≥ 3:1 per contorni dei campi e anelli di focus), `parseInternalLink`, `extractFirstHttpUrl` con origine, classificazione in `createPost`/`updatePost`/`previewPostLink`, risoluzione in batch in `getFeedPage`, resa di `InternalLinkCard`, flusso UI di un post con link a un appunto.
- **Verifica visiva** manuale prevista dall'ultimo gruppo di task: 320, 768 e 1280 CSS pixel, Light e Dark, tutte le schermate.

### D13. Ordine dei lavori

1. Fondamenta (token, font, classi, alias) con l'app già resa nella nuova palette grazie alle alias.
2. Componenti condivisi e shell.
3. Post, link interni, banner PWA.
4. Sondaggi, calendario.
5. Appunti.
6. Profilo, impostazioni, pagine admin.
7. Rimozione delle alias, verifica finale, documentazione.

Ogni gruppo termina con `npm run typecheck` e le suite unitarie e di pagina interessate; le suite UI su server locale sono eseguite alla fine del percorso e nei gruppi a maggior rischio (shell, post, calendario).

## Risks / Trade-offs

- [Tailwind scarta in silenzio le classi sconosciute: un token rinominato male produce un elemento senza stile, non un errore di build.] → Le alias tengono funzionante tutto ciò che non è ancora migrato; l'ultimo task cerca con `rg` qualsiasi residuo di alias e di vecchia classe; verifica visiva finale in due temi e tre larghezze.
- [La nuova scala globale dei raggi (`rounded-xl` da 12 a 24 px) cambia anche i componenti non ancora ritoccati.] → Le card e i pulsanti sono riscritti nei primi gruppi; la verifica visiva finale controlla i residui.
- [Una ventina di selettori di test dipendono da classi o marcatura, e molte asserzioni di `app/pages.test.ts` e degli script UI toccano elementi restilizzati.] → Ogni task aggiorna i test toccati nello stesso passaggio; le asserzioni restano sulle stesse informazioni con selettori aggiornati e i nomi accessibili non cambiano.
- [Il primario verde e il verde degli stati di successo possono confondersi.] → Gli stati hanno contenitori e testi propri; il pulsante di successo non esiste (le azioni positive usano il primario).
- [L'anteprima dei link interni dipende dall'origine della richiesta: un link copiato su un dominio diverso (per esempio l'alias Vercel invece del dominio custom) non è riconosciuto.] → Degrada sulla card essenziale con navigazione in-app, come oggi per i link senza metadati.
- [`headers()` non è disponibile nei test unitari.] → Incapsulata in `lib/feed/request-origin.ts`, sostituita con un mock che restituisce `null` (nessuna classificazione interna): i test esistenti non cambiano comportamento.
- [Tre famiglie di font aumentano il peso della pagina.] → Sottoinsieme `latin`, pesi limitati a quelli usati, `display: swap`, una sola famiglia per ruolo.
- [Le etichette nuove possono disorientare chi conosce l'app.] → Sono riportate nel README.
- [Archiviare questo change prima di `ux-polish-polls-inputs-card` sovrascriverebbe i requisiti della tessera.] → Il task finale ricorda di archiviare prima i due change completi.

## Migration Plan

- Nessuna migration di database, nessuna variabile d'ambiente nuova, nessuna dipendenza nuova.
- Lavoro su un ramo dedicato, con commit per gruppo di task. Il rilascio è un'unica deploy: le alias coprono la migrazione.
- Rollback: ripristino del deploy precedente; non ci sono dati o stati persistenti costruiti su questa versione, tranne il `link_url` dei post con link interni, che resta un URL valido e viene reso con la card essenziale dalle versioni precedenti (senza metadati).
- I file del Service Worker e del manifest non cambiano tranne i due colori; le icone PWA non cambiano.
- Prima dell'archiviazione: archiviare `notes-and-calendar` e `ux-polish-polls-inputs-card`.

## Open Questions

- Le tinte esatte di `primary-soft`, `success`, `warning` e `info` sono valori iniziali: possono essere ritoccate durante l'implementazione a condizione che il test di contrasto continui a passare.
- La revisione visiva finale potrà proporre micro-aggiustamenti di spaziatura mobile (non coperta dai mockup) senza cambiare specifiche, approccio o sequenza dei task.
