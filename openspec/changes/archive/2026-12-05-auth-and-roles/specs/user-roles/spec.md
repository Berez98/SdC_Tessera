# Spec Delta

## Purpose

Gestire identita applicative e ruoli persistenti, con vincoli database e autorizzazioni che restano efficaci anche nell'accesso diretto alle API.

## ADDED Requirements

### Requirement: Contratto persistente dei profili
`public.profiles` MUST avere `id` uuid PK/FK a `auth.users(id)` con `ON DELETE CASCADE`, `username` text unique not null, `display_name` text not null, `role` text not null default `user` limitato a `admin`/`user`, e `created_at` timestamptz default `now()`. Username MUST rispettare `^[a-z0-9_]+$`. Lo schema MUST essere versionato in migration SQL e rappresentato da tipi TypeScript coerenti.

#### Scenario: Valori predefiniti
- **WHEN** un operatore privilegiato inserisce un profilo valido omettendo ruolo e data
- **THEN** il profilo riceve `role = 'user'` e timestamp corrente

#### Scenario: Vincoli invalidi
- **WHEN** un inserimento usa username duplicato, vuoto, con maiuscole o caratteri non ammessi, ruolo diverso da `admin`/`user`, campi obbligatori null o id senza utente Auth
- **THEN** il database rifiuta l'inserimento

#### Scenario: Cancellazione Auth
- **WHEN** un operatore privilegiato elimina un utente da `auth.users`
- **THEN** il profilo associato viene eliminato automaticamente

### Requirement: Lettura e aggiornamento con RLS
La migration MUST abilitare RLS su `public.profiles`. Tutti gli autenticati SHALL poter leggere i profili; gli utenti SHALL poter aggiornare solo il proprio record e gli admin qualsiasi record, con controlli sulla riga precedente e risultante. Anonimi MUST NOT poter leggere o scrivere profili.

#### Scenario: Lettura autenticata
- **WHEN** un utente autenticato legge i profili tramite API REST
- **THEN** puo leggere anche i profili degli altri utenti

#### Scenario: Aggiornamento proprio
- **WHEN** un utente `user` modifica il proprio display name senza cambiare il ruolo
- **THEN** l'aggiornamento viene accettato

#### Scenario: Aggiornamento altrui negato
- **WHEN** un utente `user` tenta di aggiornare un profilo altrui o spostare il proprio record su un id diverso
- **THEN** nessuna modifica non autorizzata viene persistita

#### Scenario: Aggiornamento amministrativo
- **WHEN** un admin aggiorna il display name o il ruolo di un altro profilo
- **THEN** la modifica viene accettata se rispetta i vincoli database

#### Scenario: Accesso anonimo
- **WHEN** un client anonimo tenta di leggere o aggiornare profili
- **THEN** non ottiene dati e non persiste modifiche

### Requirement: Risoluzione admin senza ricorsione
La migration MUST definire `public.is_admin()` come funzione `SECURITY DEFINER` con `SET search_path = public`, che verifica se `auth.uid()` ha un profilo `admin` senza ricorsione nelle policy RLS. Identita assente o profilo mancante MUST produrre esito falso.

#### Scenario: Valutazione RLS admin
- **WHEN** una policy valuta il ruolo di un admin
- **THEN** riconosce il ruolo senza errore di ricorsione RLS

#### Scenario: Identita non privilegiata
- **WHEN** l'helper viene valutato per un utente `user`, senza profilo o senza identita
- **THEN** restituisce falso

### Requirement: Protezione da escalation del ruolo
Un trigger `BEFORE UPDATE` MUST impedire a un client non-admin di cambiare `role`, anche tramite API REST diretta. Un aggiornamento che lascia il ruolo invariato SHALL restare consentito quando autorizzato dalla RLS.

#### Scenario: Escalation REST
- **WHEN** un utente `user` invia un aggiornamento del proprio profilo con `role = 'admin'`
- **THEN** il database rifiuta l'intera modifica e conserva `role = 'user'`

#### Scenario: Ruolo invariato
- **WHEN** lo stesso utente aggiorna il proprio profilo mantenendo `role = 'user'`
- **THEN** il trigger non blocca la modifica consentita dalla RLS

### Requirement: Provisioning e cancellazione privilegiati
La tabella MUST NOT avere policy INSERT o DELETE permissive per ruoli client. Inserimenti e cancellazioni applicative SHALL essere possibili esclusivamente tramite `service_role`; le operazioni fidate nel SQL Editor restano disponibili per bootstrap e manutenzione.

#### Scenario: Scrittura client negata
- **WHEN** un client autenticato, anche admin, tenta INSERT o DELETE diretto
- **THEN** nessun profilo viene inserito o cancellato

#### Scenario: Provisioning server
- **WHEN** il backend usa `service_role` per inserire un profilo valido
- **THEN** l'inserimento viene accettato senza policy permissive per i client

### Requirement: Bootstrap manuale del primo amministratore
La documentazione SHALL spiegare la creazione del primo account in Supabase Dashboard e fornire SQL per creare il profilo assente e promuoverlo ad admin. Credenziali o id reali MUST NOT essere inclusi in migration o documentazione.

#### Scenario: Primo account senza profilo
- **WHEN** l'operatore crea il primo utente Auth in Dashboard e segue il bootstrap dal SQL Editor
- **THEN** l'utente riceve un profilo admin e puo accedere a `/admin/users`

#### Scenario: Profilo gia esistente
- **WHEN** l'operatore promuove un profilo esistente con lo SQL documentato
- **THEN** il suo ruolo diventa `admin`

**Bootstrap SQL documentato per questo requisito**

Prerequisiti: applicare la migration, disabilitare "Allow new users to sign up" in Supabase Auth e creare un utente da Authentication > Users con email confermata. Copiare il suo UUID e sostituire i segnaposto; eseguire solo nel SQL Editor con privilegi fidati, mai dal browser.

Per un account Auth appena creato, senza profilo:

```sql
INSERT INTO public.profiles (id, username, display_name, role)
VALUES (
  '<UUID_AUTH_DASHBOARD>'::uuid,
  'primo_admin',
  'Primo amministratore',
  'admin'
);
```

Per promuovere manualmente un profilo gia presente:

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE id = '<UUID_AUTH_DASHBOARD>'::uuid
RETURNING id, username, role;
```

Verificare che l'operazione interessi esattamente il profilo desiderato; un UPDATE senza righe non crea il profilo. Non introdurre trigger automatici di provisioning che competano con l'inserimento esplicito del backend.
