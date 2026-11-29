# Proposal

## Why

La community richiede accesso chiuso e account creati esclusivamente dagli amministratori, senza registrazione pubblica. Autenticazione, ruoli e controlli server/database devono precedere le funzionalita social per evitare accessi non autorizzati e privilege escalation.

## What Changes

- Includere lo scaffold minimo Next.js App Router, TypeScript e Tailwind, come concordato: il workspace contiene solo OpenSpec, senza app, dipendenze o test.
- Introdurre `public.profiles`, migration versionata, tipi database, RLS, helper admin non ricorsivo e trigger contro modifiche del ruolo da utenti non-admin.
- Configurare client Supabase browser, server cookie-based e admin server-only, con chiavi moderne publishable/secret documentate e registrazione pubblica disabilitata anche in Supabase Auth.
- Proteggere navigazione e rinnovo sessione mediante il middleware Next.js 16 (`proxy.ts`); riservare `/admin` e discendenti agli admin.
- Introdurre Server Actions per login, logout e provisioning admin con compensazione in caso di mancato inserimento del profilo.
- Realizzare login mobile-first, shell autenticata ed elenco/form utenti admin con feedback esplicito.
- Documentare bootstrap del primo admin via Dashboard e verificare RLS, autorizzazioni, rollback, typecheck e build.
- Escludere feed, post, foto, `/u/[username]`, modifica avanzata profili, sondaggi e push.

## Capabilities

### New Capabilities

- `user-auth`: login chiuso, logout, sessione cookie-based, protezione rotte e shell autenticata.
- `user-roles`: profili, ruoli, integrita database, RLS e bootstrap del primo admin.
- `admin-user-management`: elenco utenti e creazione account riservati all'admin, validazione e rollback.

### Modified Capabilities

Nessuna: non esistono specifiche principali nel progetto.

## Impact

- Nuova app nella root del progetto con script `typecheck` e `build`; dipendenze Next.js, React, TypeScript, Tailwind, `@supabase/ssr`, `@supabase/supabase-js` e `server-only`.
- Nuovi percorsi previsti: `supabase/migrations/`, `lib/supabase/{client,server,admin}.ts`, tipi database, `proxy.ts`, Server Actions e pagine App Router.
- `.env.example` e documentazione setup dovranno indicare configurazione Auth, migrazioni, bootstrap e separazione delle credenziali.
- Supabase Dashboard resta necessaria per disabilitare signup pubblico e creare/promuovere il primo admin. Nessuna chiave privilegiata raggiunge il browser.
- Alla pianificazione iniziale non esistevano implementazioni o test da preservare; lo scaffold e limitato a quanto serve per questo change. Durante apply l'utente ha approvato Next.js 16 con `proxy.ts`, al posto di Next.js 15, per usare il fix ufficiale della dipendenza PostCSS segnalata da npm audit, e le chiavi moderne Supabase al posto delle legacy.
