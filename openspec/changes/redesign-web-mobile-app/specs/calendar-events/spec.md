# Spec Delta

## MODIFIED Requirements

### Requirement: Scheda calendario mensile
La rotta `/calendar` MUST richiedere autenticazione e mostrare una griglia mensile navigabile (lunedì-domenica) in cui ogni evento è segnato da un pallino nel suo colore sotto il numero del giorno (fino a tre per data), oggi ha un contorno nel colore primario e il giorno selezionato un cerchio pieno nel colore primario. Sotto la griglia MUST comparire una legenda; griglia, controlli ed elenco del giorno MUST restare senza overflow a 320 CSS pixel.

#### Scenario: Data con singolo evento
- **WHEN** un membro apre `/calendar` su un mese che contiene un evento con colore `emerald`
- **THEN** la cella della data mostra un pallino con lo stile `emerald` sotto il numero del giorno e selezionandola mostra il dettaglio dell'evento

#### Scenario: Data con più eventi
- **WHEN** nella stessa data cadono due eventi di colori diversi
- **THEN** la cella mostra un pallino per ciascun evento nel rispettivo colore e l'elenco del giorno mostra entrambi gli eventi in ordine cronologico

#### Scenario: Oggi con eventi
- **WHEN** la data odierna ha uno o più eventi
- **THEN** la sua cella mantiene il contorno nel colore primario attorno al numero del giorno insieme ai pallini degli eventi

#### Scenario: Giorno selezionato
- **WHEN** il membro seleziona una data della griglia
- **THEN** il numero del giorno appare in un cerchio pieno nel colore primario, i pallini degli eventi restano visibili e la cella è esposta come premuta alle tecnologie assistive

#### Scenario: Legenda
- **WHEN** la griglia mensile è visibile
- **THEN** sotto la griglia compaiono la voce «Giorno con eventi» e l'indicazione «Oggi» con la data odierna

#### Scenario: Ritorno al mese corrente
- **WHEN** il mese mostrato non è quello corrente
- **THEN** è disponibile il pulsante `Oggi`, con nome accessibile anche quando mostra solo l'icona su schermi stretti, che riporta al mese corrente con la data odierna selezionata

#### Scenario: Elenco del giorno con conteggio
- **WHEN** il membro seleziona una data con eventi
- **THEN** l'intestazione `Eventi del <data>` è affiancata dal numero di eventi di quella giornata

#### Scenario: Navigazione tra mesi e stato vuoto
- **WHEN** il membro cambia mese con i controlli di navigazione in un mese privo di eventi
- **THEN** la griglia aggiorna il mese e segnala in modo esplicito l'assenza di eventi nel giorno o mese selezionato

#### Scenario: Visualizzazione su schermo da 320 CSS pixel
- **WHEN** un membro apre `/calendar` su una finestra larga 320 CSS pixel in Light o Dark mode
- **THEN** la griglia mensile, i controlli di navigazione e l'elenco eventi restano interamente contenuti senza scorrimento orizzontale
