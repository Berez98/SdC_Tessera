# Proposal

## Why

Il passaggio tra le schede **Post** (`/`), **Sondaggi** (`/polls`) e **Calendario** (`/calendar`) risulta lento per tre motivi riscontrati nel codice: ogni scheda è una rotta dinamica senza `loading.tsx`, quindi Next.js non la precarica e al clic attende l'intera risposta del server senza alcun riscontro visivo; la shell (header e barra inferiore) viene smontata e ricreata a ogni cambio pagina; ogni navigazione esegue in sequenza circa 9–11 richieste a Supabase (verifica della sessione nel proxy e poi di nuovo nella pagina, profilo letto due volte, finalizzazione dei sondaggi evento, feed, dettagli, URL firmati e avatar), una dietro l'altra, sul piano gratuito di Vercel e Supabase.

## What Changes

- **Shell persistente e transizione immediata tra le schede**:
  - Le pagine autenticate (`/`, `/polls`, `/calendar`, `/u/[username]`, `/settings/profile`, `/admin/*`) confluiscono in un unico route group con un layout condiviso che legge una sola volta il profilo del visitatore e rende `AppShell` (header sticky, barra inferiore mobile, area contenuti). Gli indirizzi non cambiano.
  - Al clic su una voce di navigazione la shell resta montata e interattiva e l'area contenuti mostra subito uno scheletro di caricamento (card del feed per `/` e `/polls`, griglia mensile per `/calendar`) finché il server non invia la pagina. La presenza di un limite di `loading` riattiva il precaricamento parziale delle rotte dinamiche (scheletro pronto prima del clic, senza eseguire sul server la pagina di destinazione).
  - Il layout **non** è la barriera di autenticazione: pagine, funzioni dati e Server Actions continuano a verificare identità e ruolo sul server a ogni richiesta; in assenza di un profilo valido la pagina continua a mostrare la card di errore con logout, senza shell.
- **Identità e profilo risolti una sola volta per richiesta**: `getCurrentProfile()` è deduplicata per richiesta server (React `cache`), quindi shell e contenuto della pagina condividono la stessa verifica della sessione e la stessa lettura del profilo invece di ripeterle. L'avatar del visitatore nell'header viene firmato dal layout in parallelo al caricamento dei dati della pagina.
- **Finalizzazione dei sondaggi evento senza allungare l'attesa**: la lettura della pagina attende la finalizzazione solo per i dati che la finalizzazione può modificare. Nel feed gli id della pagina e i post si leggono in parallelo alla finalizzazione e i dettagli dei sondaggi subito dopo; nel calendario il mese si legge in parallelo alla finalizzazione e viene riletto soltanto se la finalizzazione ha prodotto qualcosa. Lo stato mostrato resta sempre quello successivo alla finalizzazione.
- **Verifica e misurazione**: aggiornamento dei test di rendering delle pagine al nuovo layout, nuovi test su ordine e numero delle letture per feed e calendario, nuova suite Playwright `scripts/navigation-ui.mjs` (`npm run test:navigation-ui`) che rallenta appositamente la risposta del server e verifica che lo scheletro compaia subito, che l'header non venga rimontato tra una scheda e l'altra e che non ci sia overflow a 320 CSS pixel.
- **Fuori scope** (valutabili in cambi separati): cache lato client delle pagine dinamiche (`staleTimes.dynamic`, `prefetch={true}`), che mostrerebbe post, voti ed eventi non aggiornati fino a 5 minuti; qualunque cache di pagine o API autenticate nel Service Worker, vietata da `installable-pwa`; modifica del modello di verifica dell'identità (`getClaims()` al posto di `getUser()` oppure riuso nell'esecuzione della pagina della verifica già fatta dal proxy), che rimuoverebbe altre 1–2 richieste per navigazione ma cambia un controllo di sicurezza e richiede una decisione dedicata; stabilità degli URL firmati di immagini e avatar; regioni di Vercel/Supabase, indici database e peso delle immagini; lentezza della modalità sviluppo (`next dev`), che compila le rotte su richiesta.

## Capabilities

### New Capabilities

Nessuna.

### Modified Capabilities

- `responsive-navigation-and-pwa-chrome`: nuovi requisiti sulla shell unificata, resa una sola volta dal layout condiviso e persistente durante la navigazione (e assente senza profilo valido), sulla transizione immediata con scheletro di caricamento accessibile, sul precaricamento dei collegamenti principali e sulla risoluzione una sola volta per richiesta di identità e profilo del visitatore.
- `mixed-feed`: nuovo requisito sulla lettura della pagina della scheda Sondaggi, che esegue in parallelo alla finalizzazione le letture indipendenti e prosegue mostrando lo stato successivo alla finalizzazione.
- `calendar-events`: nuovo requisito sulla lettura del mese, eseguita in parallelo alla finalizzazione e riletta solo quando la finalizzazione ha modificato qualcosa.

## Impact

- **Struttura delle rotte**: nuovo `app/(app)/layout.tsx`, `app/(app)/loading.tsx`, `app/(app)/polls/loading.tsx` e `app/(app)/calendar/loading.tsx`; spostamento di `app/page.tsx`, `app/polls/`, `app/calendar/`, `app/u/`, `app/settings/` e `app/admin/` sotto `app/(app)/` (stessi URL). `app/login/`, `app/layout.tsx`, `app/components/`, `app/actions/` e `app/api/` restano dove sono.
- **Componenti**: `app/components/app-shell.tsx` viene usato solo dal layout; nuovo componente scheletro (varianti feed e calendario) con token semantici Light/Dark; le pagine non rendono più `AppShell` né firmano l'avatar del visitatore per la shell.
- **Letture server**: `lib/auth/session.ts` (`getCurrentProfile` deduplicata per richiesta), `lib/profile/queries.ts` (firma dell'avatar del visitatore condivisa), `lib/feed/queries.ts` e `lib/calendar/queries.ts` (finalizzazione in parallelo alle letture indipendenti). Nessuna modifica a schema, migration, RLS, `proxy.ts`, Service Worker o variabili d'ambiente.
- **Test e documentazione**: aggiornamento di `app/pages.test.ts` (renderizzazioni tramite il nuovo layout) e dei test `lib/feed/queries.test.ts` e `lib/calendar/queries.test.ts`; nuovo script `scripts/navigation-ui.mjs` con voce `test:navigation-ui` in `package.json`; revisione degli script `scripts/*-ui.mjs` che subito dopo `waitForURL` fanno asserzioni immediate; aggiornamento di `README.md` (Protezione delle rotte, Pagine e flussi, Test riproducibili).
