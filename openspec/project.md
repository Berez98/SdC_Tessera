# Project Context

## Tech Stack
- Frontend & API: Next.js (App Router, TypeScript, Tailwind CSS), deploy su Vercel (Hobby free tier)
- Backend/DB/Auth: Supabase (PostgreSQL + RLS + Auth, free tier)
- Media: Cloudinary free tier (oppure Supabase Storage con compressione client-side WebP)
- Push Notifications: Web Push API nativa tramite libreria `web-push` (chiavi VAPID, nessun servizio terzi)

## Architettura e Vincoli (Budget 0€)
- Mobile-first PWA installabile su iOS (16.4+) e Android.
- Nessuna messaggistica privata o chat tra utenti: solo feed condiviso, profili e sondaggi.
- Registrazione pubblica DISABILITATA: solo l'utente con `role = 'admin'` può creare nuovi account.

## Convenzioni di Sicurezza Obbligatorie
- Ogni tabella Supabase deve avere Row Level Security (RLS) abilitata esplicitamente nella stessa migration SQL.
- `SUPABASE_SECRET_KEY` (chiave server Supabase moderna, con privilegi `service_role`) e le chiavi private VAPID devono essere usate esclusivamente in Server Actions o Route Handlers, mai esposte in componenti client.
- Ogni azione admin deve verificare sia la sessione autenticata sia `profiles.role === 'admin'` lato server (mai fidarsi solo del frontend).
- Tutte le modifiche allo schema DB vanno versionate in `supabase/migrations/`.