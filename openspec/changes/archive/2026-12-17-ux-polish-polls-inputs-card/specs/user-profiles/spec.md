## REMOVED Requirements

### Requirement: Dati anagrafici e contenuto QR della tessera
**Reason**: Il contenuto QR della tessera viene esteso per supportare anche testi su più righe con ritorni a capo (`\n`), superando il precedente vincolo a riga singola.
**Migration**: Sostituito dal requisito `Dati anagrafici e contenuto QR multilinea della tessera` con aggiornamento del vincolo `profiles_qr_content_valid` tramite migration SQL.

## ADDED Requirements

### Requirement: Dati anagrafici e contenuto QR multilinea della tessera
`public.profiles` MUST avere `first_name` e `last_name` text nullable (1–60 caratteri ciascuno) e `qr_content` text nullable lungo al massimo 200 caratteri, diverso da stringa vuota o di soli spazi/a capo, anche su più righe tramite `\n` e senza altri caratteri di controllo (`chr(1)–chr(9)`, `chr(11)–chr(31)`, `chr(127)`). Lo schema MUST essere versionato in una migration con tipi TypeScript coerenti.

#### Scenario: Profili esistenti dopo la migration
- **WHEN** la migration viene applicata a profili già esistenti
- **THEN** i valori `first_name`, `last_name` e `qr_content` già salvati restano invariati e tutti i dati preesistenti restano validi

#### Scenario: Nome oltre il limite
- **WHEN** si tenta di salvare un `first_name` o un `last_name` di 61 caratteri, anche tramite API REST diretta
- **THEN** il database rifiuta l'intera modifica

#### Scenario: Contenuto QR multilinea valido
- **WHEN** si salva un `qr_content` contenente ritorni a capo `\n` (entro 200 caratteri e senza spazi o righe vuote esterne)
- **THEN** la modifica viene accettata e il contenuto viene persistito preservando gli a capo

#### Scenario: Contenuto QR oltre il limite o con caratteri di controllo
- **WHEN** si tenta di salvare un `qr_content` di 201 caratteri, fatto solo di spazi o a capo, oppure contenente un carattere di controllo diverso da `\n` (es. tabulazione `\t`, `\r` o `DEL`), anche tramite API REST diretta
- **THEN** il database rifiuta l'intera modifica

#### Scenario: Valori ai limiti
- **WHEN** vengono salvati un nome di 60 caratteri e un contenuto QR di 200 caratteri su più righe senza altri caratteri di controllo
- **THEN** la modifica viene accettata

#### Scenario: Nome di soli spazi
- **WHEN** si tenta di salvare un `first_name` fatto solo di spazi, anche tramite API REST diretta
- **THEN** il database rifiuta la modifica
