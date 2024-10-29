# CHANGELOG

Tutte le modifiche notevoli a questo progetto verranno documentate in questo file.

Il formato è basato su [Keep a Changelog](https://keepachangelog.com/) e questo progetto aderisce a [Semantic Versioning](https://semver.org/).

---

## [Unreleased]

### Added
- Aggiunta documentazione `known_issues.md` per i problemi noti.
- Creazione di `future_features.md` per le funzionalità pianificate.

### Changed
- Modalità `TEST_MODE`: ora supporta il caricamento di un JSON di esempio statico anziché utilizzare `ProcessTextAI`.
- Aggiornamento alla funzione `calcola_costo_trasporto` per accettare `peso_kg` come input diretto anziché il volume.

---

## [1.1.0] - 2024-10-26

### Added
- Implementata una funzione per riconoscere automaticamente le email di quotazione e spedizione (`is_quotation_email` e `is_shipping_request_email`).
- Integrazione di una griglia di tariffe per il calcolo del trasporto terrestre Zurigo-Ticino basata sul peso.
- Aggiunta gestione `TEST_MODE` per evitare l'invio di email e sostituire l'output AI con un JSON statico di esempio.
- Nuova funzione `calcola_costo_trasporto` per calcolare il costo del trasporto terrestre utilizzando la griglia di tariffe.

### Changed
- Riorganizzazione del codice per processare l'output dell'AI e simulare i risultati in modalità test.
- Semplificata la generazione dell'email di risposta finale, con un template HTML aggiornato.

### Fixed
- Risolto bug di parsing JSON che causava errori quando l'output dell'AI era vuoto.
- Corretto problema con il calcolo del peso volumetrico in `calcola_costo_trasporto` che ora utilizza direttamente `peso_kg`.

---

## [1.0.0] - 2024-10-15

### Added
- Creazione della struttura iniziale del progetto per gestire le email di quotazione e spedizione.
- Aggiunta della funzione `process_quotation_email` per analizzare le email di quotazione.
- Implementazione della funzionalità `send_shipping_request` per ottenere quotazioni di spedizione da SeaRates.
- Logging delle operazioni principali e gestione degli errori.
- Integrazione dell'API Gmail per inviare email di risposta automatiche.

---

