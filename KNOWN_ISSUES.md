# Problemi Noti

Questo file contiene una lista dei problemi attualmente conosciuti nel progetto, con una breve descrizione e, se possibile, soluzioni temporanee o piani per la risoluzione.

## 1. Problema di autenticazione API in modalità test

**Descrizione**: In modalità test, alcune API esterne possono non rispondere come previsto se i dati non corrispondono a quelli di un ambiente di produzione.

**Soluzione Temporanea**: In modalità `TEST_MODE`, vengono utilizzati dati JSON di esempio per bypassare le chiamate all'API.

---

## 2. Errore di parsing JSON quando l'output AI è vuoto

**Descrizione**: Se l'AI non restituisce un JSON valido (es. stringa vuota), il programma genera un errore di parsing.

**Soluzione Temporanea**: Il codice verifica la presenza di un risultato vuoto e genera un errore loggato anziché un crash. È consigliabile implementare un controllo preventivo per assicurare la validità dell’output.

---

## 3. Gestione delle valute non riconosciute

**Descrizione**: Attualmente, il parser di quotazioni funziona solo con valute specifiche (USD, CHF, EUR, ecc.). Quotazioni in altre valute causano un errore.

**Soluzione Temporanea**: Loggare l'errore e impostare la quotazione come “Non disponibile”. 
**Soluzione Proposta**: Integrare un sistema di gestione delle valute o convertitore.

---

