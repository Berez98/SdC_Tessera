# SdC Tessera

Community ad accesso chiuso. Stack: Next.js 16 (App Router), React,
TypeScript strict, Tailwind CSS 4 e Supabase.

## Sviluppo locale

Prerequisito: Node.js 24 LTS e npm.

```powershell
npm ci
npm run dev
```

Aprire http://localhost:3000. Per verificare il progetto:

```powershell
npm run typecheck
npm run build
```

Il piano di autenticazione e ruoli e in
[auth-and-roles](openspec/changes/auth-and-roles/proposal.md).
Lo scaffold iniziale non implementa ancora login o autorizzazioni.
