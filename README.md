# Cargonova Email Processor

## Descrizione
**Cargonova Email Processor** è uno strumento progettato per automatizzare la gestione delle email di quotazione e richiesta di spedizione tra un cliente e una società di trasporto. Il sistema rileva automaticamente le email ricevute, analizza il contenuto utilizzando un'AI per estrarre informazioni rilevanti, e invia risposte dettagliate ai mittenti. Questo processo aiuta a migliorare l'efficienza e la precisione delle risposte, riducendo al minimo l'intervento manuale.

## Funzionalità
Il sistema fornisce due funzionalità principali:
1. **Elaborazione delle email di quotazione**: Estrae dettagli relativi a peso, dimensioni, quotazioni in USD, spese EXW, route e giorni di consegna dalla risposta del cliente. Calcola automaticamente il costo totale della spedizione (incluso un margine di profitto).
2. **Elaborazione delle richieste di spedizione**: Riceve e interpreta le richieste di spedizione contenenti dettagli sui pacchi. Converte le informazioni in un formato JSON e invia i dati al sistema di spedizione SeaRates per ottenere un preventivo.

## Dettagli Tecnici

### Funzioni Principali
1. **Autenticazione e gestione dell'API Gmail**:
   - La classe `EmailProcessor` gestisce l'autenticazione tramite Gmail API per l'accesso all'account email. Verifica periodicamente la presenza di nuove email e attiva il processo di risposta automatica quando necessario.

2. **Estrazione dei Dati delle Email**:
   - In base al tipo di email (quotazione o richiesta di spedizione), il sistema utilizza la funzione appropriata:
     - `process_quotation_email`: Rileva le quotazioni, estrae peso, dimensioni e calcola spese aggiuntive (es. spese EXW, giorni di consegna e route).
     - `process_shipping_request_email`: Analizza le email di spedizione e invia i dettagli dell'ordine alla piattaforma SeaRates per calcolare il preventivo di spedizione.
   
3. **Calcolo delle Spese e del Costo Totale**:
   - Calcola automaticamente il costo finale in CHF includendo:
     - **Totale Nolo**: basato sul peso e sulla quotazione in USD.
     - **Spese EXW**: calcolate da tre voci (`Terminal`, `Doc & Cus Handling`, `Trucking to Airport`), estratte direttamente dall’email.
     - **Spese Dogana e Import**: calcola le spese di dogana e importazione, oltre a un margine di profitto aziendale del 10% sul totale.
   
4. **Invio della Risposta Email**:
   - Il sistema risponde automaticamente al cliente con un'email formattata in HTML, contenente il riepilogo del preventivo. La risposta include i dettagli della quotazione e un link di accettazione che indirizza il cliente al sito web per completare l’operazione.

### Estrazione e Calcolo dei Dati
- **Estrazione Peso e Dimensioni**: L'AI elabora il contenuto dell'email e ritorna i valori di peso e dimensioni in un formato JSON.
- **Spese EXW**: Vengono estratte direttamente dall'email con espressioni regolari e calcolate in CHF con il tasso di cambio USD -> CHF.
- **Calcolo Giorni di Consegna**: Aggiunge automaticamente 3 giorni al range indicato nella quotazione per migliorare la precisione.
- **Route**: Estrae e semplifica la visualizzazione della rotta direttamente dall’email.

### Esecuzione Periodica
La funzione `check_email_periodically` consente al sistema di verificare ogni minuto la presenza di nuove email, garantendo la reattività del sistema.

### Struttura del Codice
- `process_email`: Funzione principale che distingue tra le email di quotazione e di spedizione.
- `is_quotation_email`, `is_shipping_request_email`: Riconoscono il tipo di email in base al contenuto e alle parole chiave specifiche.
- `calcola_costo_trasporto`: Calcola il costo del trasporto terrestre utilizzando una tabella di griglia tariffaria per il trasporto su strada (es. Zurigo-Ticino).

## Requisiti di Installazione

### Prerequisiti
- **Python 3.8+**
- Pacchetti Python indicati in `requirements.txt`:
  - `google-auth`, `google-auth-oauthlib`, `requests`, `Flask`, `anthropic`, ecc.

### Configurazione
1. **OAuth 2.0 Gmail**: Scaricare `credentials.json` per l'accesso API e memorizzarlo nella directory principale del progetto.
2. **Variabili di Configurazione**:
   - API Key per SeaRates (`ANTHROPIC_API_KEY`) e altri dettagli di autenticazione necessari devono essere configurati.

### Esecuzione
Avviare il server Flask per il sistema:
```bash
flask run
```

L'applicazione inizierà a controllare periodicamente le email e risponderà automaticamente alle nuove quotazioni e richieste di spedizione.

## Possibili Miglioramenti
- **Gestione Errori**: Migliorare il logging per identificare eventuali errori nelle risposte dell’API SeaRates e gestirli con fallback automatizzati.
- **Ottimizzazione AI**: Raffinare i prompt per l'estrazione dei dati per aumentare la precisione dei risultati.
- **Estensione per altre lingue**: Implementare il supporto multilingue per email in lingue diverse dall'inglese.
