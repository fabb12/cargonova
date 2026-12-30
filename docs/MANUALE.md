# Manuale di Cargonova

Cargonova segue una spedizione dalla mail del cliente alla chiusura dei conti. Legge le richieste, prepara preventivo e offerta, e ti dice sempre qual è il prossimo passo. **Al cliente non parte mai nulla da solo**: l'offerta la controlli e la invii tu.

Nell'app le sezioni principali si aprono con un'animazione che mostra le schermate o lo schema. Parte da sola quando ci arrivi; con i tasti sotto la metti in pausa, la rivedi o vai passo per passo.

## In breve

1. Arriva la mail di un cliente. L'app apre la pratica, calcola il prezzo e prepara l'offerta in PDF.
2. Tu controlli prezzo e dati, poi invii l'offerta.
3. Il cliente accetta dal link nel PDF, oppure registri tu la sua conferma.
4. La pratica avanza in 15 passi: booking, documenti, viaggio, fatture, chiusura.

### Cosa funziona davvero e cosa è simulato

| Funzione | Stato |
|---|---|
| Lettura delle mail, pratiche, preventivi, offerte in PDF | Reale, se Gmail e un servizio AI sono collegati |
| Posizione di aerei e navi sulla mappa | Reale. Per le navi serve una chiave a pagamento |
| Cambi delle valute | Reali, aggiornati online |
| **Noli dei vettori** | **Simulati**: tariffe inventate, solo per prova |
| **CargoWise** | **Simulato**: booking, documenti e fatture inventati |

I dati inventati portano sempre l'etichetta *Dati simulati*. Un'offerta calcolata con noli simulati esce marcata «di prova»: **non inviarla a un cliente**. Prima inserisci il nolo vero nel preventivo.

## Prima configurazione

Serve un account amministratore. Apri *Impostazioni* e controlla questi punti, in quest'ordine.

1. **Carta intestata e offerte**: ragione sociale, indirizzo, logo e soprattutto il **Paese** della sede, due lettere (CH, IT…). Se non lo cambi vale CH. Da questo dipende se una spedizione è import o export.
2. **Provider LLM**: almeno una chiave attiva. Senza, le mail si leggono con un lettore a regole, meno preciso, e i PDF non vengono letti.
3. **Posta in arrivo**: premi *Collega Gmail* e accetta i due permessi, lettura e bozze.
4. **Parametri di prezzo**: margine, addizionale fissa, maggiorazione sul cambio e valuta dell'offerta.
5. **Collegamenti esterni**: chiavi del tracking e credenziali di CargoWise e dei vettori.
6. **Utenti**: crea un account per ogni collega. Riceve una password provvisoria e la cambia al primo accesso.

## Dalla mail all'offerta

L'app controlla Gmail ogni minuto ed elabora una mail alla volta. Di solito bastano pochi minuti.

### Cosa fa da sola

1. Riconosce le mail di lavoro. Pubblicità e mail personali restano in Gmail e qui non se ne salva il contenuto.
2. Legge il testo e i PDF allegati: al massimo 3 per mail, 5 MB in tutto.
3. Apre la pratica con cliente, tratta, merce, pesi e resa.
4. Calcola il preventivo con il nolo più basso e il vostro margine.
5. Genera l'offerta in PDF, numerata.

### Il primo intervento umano

Quando la richiesta è completa, il tuo primo compito è **controllare l'offerta e inviarla**. Finché i vettori non sono collegati, prima devi inserire il nolo vero.

| Caso | Cosa fare |
|---|---|
| Mancano modalità, tratta, peso o misure | Completa i dati nella pratica. L'esito della mail dice quali mancano |
| Merce pericolosa (ADR) | Fai il preventivo a mano |
| Richiesta non riconosciuta | In Gmail assegnale l'etichetta `cargonova` |
| Quotazione di un agente senza numero di offerta o pratica | Aprila nell'Inbox e premi *Usa nel preventivo* |
| Risposta con numero di offerta o pratica | Nulla: si collega da sola alla pratica giusta |

Se un agente risponde citando il numero di offerta o di pratica, l'app legge le tariffe. Se il preventivo usava noli simulati, lo aggiorna ed emette una nuova revisione. Se c'era già un prezzo vero, non lo tocca.

### Quanto deve fare da sola

In *Impostazioni → Posta in arrivo* scegli tra tre livelli:

- **Pratica, preventivo e offerta**: fa tutto fino all'offerta da controllare. È la scelta iniziale.
- **Solo pratica in bozza**: compila la scheda e si ferma.
- **Solo lettura**: mostra le mail nell'Inbox, la pratica la apri tu.

*Fai valutare all'AI anche i mittenti sconosciuti* trova più richieste, ma invia al servizio AI anche le mail personali. Di partenza è spento.

## Nuova richiesta

Usala per una richiesta arrivata in altro modo, per esempio WhatsApp o telefono.

1. Incolla il testo e premi *Leggi la richiesta*.
2. Controlla la scheda. Il riquadro arancione elenca i dati mancanti.
3. Premi *Apri la pratica*. Si può fare anche con dati incompleti.

## Import o export

L'app confronta il **paese della sede** con la partenza e l'arrivo.

| Tratta | Sede in Svizzera (CH) | Sede in Italia (IT) |
|---|---|---|
| Shanghai → Zurigo | Import | Import |
| Milano → Shanghai | Export | Export |
| Milano → Zurigo | Import | Export |
| Shanghai → New York | Da definire | Da definire |
| Milano → Roma | Da definire | Da definire |

- Se la mail arriva a un indirizzo che inizia con `import` o `export`, per esempio `import@…`, vale quello e non la tratta.
- Per correggere: pratica, scheda *Dati*, campo *Direzione*.
- Cambiare il paese vale solo per le pratiche nuove.
- La direzione decide quale mandato doganale chiedere nell'offerta: controllala prima dell'invio.

## Preventivo

Si apre dal menu oppure dalla pratica, con *Calcola preventivo* o *Riquota*. Solo se lo apri da una pratica puoi salvarlo.

### Da dove vengono i costi

- **Quotazione di un agente**: incolla la mail e premi *Importa le voci*. Le voci presenti vengono sostituite.
- **Cerca noli**: per ora mostra solo tariffe simulate.
- **Richiesta agli agenti**: dalla scheda *Noli* della pratica, vedi sotto.
- **A mano**: *Nuova voce*, oppure *Inserisci le 3 voci* per l'aereo (nolo, sbarco, consegna).

### Chiedere i noli agli agenti

Prima inserisci gli agenti in *Agenti*. Poi, nella pratica allo step 2:

1. Premi *Chiedi agli agenti*. Si apre la scheda *Noli*.
2. Controlla la modalità (aereo, mare, strada, treno o express) e la data entro cui rispondere.
3. L'app seleziona gli agenti adatti. Se ci sono prezzi passati sulla stessa tratta, vengono prima i più convenienti. Puoi cambiare la scelta.
4. Premi *Prepara le mail*, rileggile e invia. Senza Gmail si aprono nel tuo programma di posta.
5. Le risposte, PDF compresi, entrano nel *Confronto dei prezzi* insieme alle tariffe dei vettori. Premi *Usa* sul prezzo scelto.

- Le mail non contengono il nome del cliente né i vostri prezzi. La descrizione della merce arriva dalla richiesta: controllala.
- Il codice `RN-…` nell'oggetto collega la risposta alla pratica: non toglierlo.
- **Prezzo migliore** è il più basso tra le quotazioni più complete. Un prezzo senza spese di destino non batte uno che le comprende.
- Con *Usa da solo il prezzo migliore* la scelta è automatica quando hanno risposto tutti, o dopo la scadenza. Vale solo se la modalità è indicata e non c'è già un prezzo vero. L'offerta al cliente la invii sempre tu.

### Come si forma il prezzo

1. Ogni tariffa si moltiplica per la sua base: kg tassabile, m³, unità, importo fisso o percentuale. Se il risultato è sotto il minimo, vale il minimo.
2. I costi in valuta estera si convertono al cambio del giorno più la maggiorazione.
3. Si aggiungono il margine in percentuale e l'addizionale fissa.

Il **peso tassabile** è il maggiore tra peso lordo e peso volumetrico:

| Modalità | 1 m³ vale |
|---|---|
| Aereo | 167 kg |
| Express | 200 kg |
| Strada | 333 kg |
| Treno | 500 kg |
| Mare LCL | 1.000 kg |
| Mare FCL (container intero) | Non si applica |

Il margine è solo per uso interno. Nell'offerta il cliente vede le voci già comprensive di margine, come nel riquadro *Come lo vede il cliente*.

## Offerta e accettazione

Dalla pratica, scheda *Offerta*:

1. Controlla validità, transit time e note, poi premi *Genera offerta*.
2. Premi *Prepara mail*. Con Gmail collegato scegli *Crea bozza in Gmail*: la bozza ha già il PDF allegato e la invii tu da Gmail. Senza Gmail scarichi un file da aprire con Outlook, Apple Mail o Thunderbird.
3. Se il prezzo cambia, genera una nuova revisione. Il numero resta lo stesso e il link della versione precedente smette di valere.

**Il cliente accetta dal link**: l'app registra la conferma, mostra un avviso e salva nelle note i contatti lasciati dal cliente.

**Il cliente accetta per mail o telefono**: premi *Segna accettata*.

L'offerta in PDF, il testo della mail e la pagina di conferma per il cliente sono in italiano, qualunque sia la lingua scelta per l'app.

## I 15 step della pratica

Ogni step si chiude solo quando ci sono i dati e i documenti richiesti. Le voci arancioni dicono cosa manca: toccane una per aggiungerla.

| Fase | Step | Cosa serve per chiuderlo |
|---|---|---|
| 1. Quotazione | 1 Analisi RFQ | Richiesta del cliente, cliente, modalità, origine, destinazione, peso |
| | 2 Richiesta noli | Nulla di obbligatorio |
| | 3 Offerta formale | Offerta in PDF e Incoterm |
| 2. Booking | 4 Apertura pratica | Conferma d'ordine. Il numero file si genera da solo |
| | 5 Booking vettore | Conferma booking, riferimento, ETD |
| | 6 Ordine di ritiro | Ordine di ritiro |
| 3. Documenti e dogana | 7 Documenti merce | Fattura commerciale e packing list |
| | 8 Cross-check titoli | Bozza B/L, AWB o CMR |
| | 9 Bolla doganale | DAE |
| 4. In viaggio | 10 Invio Pre-Alert | Pre-Alert |
| | 11 Tracking ATD | Data di partenza reale (ATD) |
| | 12 Consegna e POD | POD firmata e data di arrivo reale (ATA) |
| 5. Fatturazione | 13 Fatture passive | Fattura passiva e controllo confermato |
| | 14 Fattura attiva | Fattura al cliente |
| | 15 Profit & Loss | Nulla di obbligatorio. Chiude la pratica |

- Quando il cliente accetta, gli step da 1 a 3 si chiudono da soli se non manca nulla.
- *Accettazione* e *conferma d'ordine* sono due cose diverse: la seconda apre la pratica allo step 4. Se arriva per mail o telefono, premi *Registra conferma e apri*.
- Gli step 8, 13 e 15 li chiude sempre una persona.
- *Riapri* riapre lo step e tutti quelli successivi. Dati e documenti restano.

### Le schede della pratica

In alto scegli la sezione, *Spedizione* o *Commerciale*. Sotto compaiono le sue schede.

**Spedizione**

- **Dati**: cliente, tratta, pesi, date e tracking.
- **Documenti**: carica PDF, immagini o testo fino a 15 MB. L'AI ne legge i dati.
- **CargoWise**: eventi ricevuti e documenti da allineare.

**Commerciale**

- **Noli**: richiesta agli agenti e confronto dei prezzi.
- **Offerta**: revisioni, PDF e mail al cliente.
- **Economia**: costi e ricavi, previsti e reali, e controllo delle fatture.
- **Bozze**: mail scritte dall'AI per dati mancanti, ritiro, Pre-Alert e aggiornamenti. La lingua è quella della richiesta del cliente. Rileggile prima di inviarle.

## Tracking sulla mappa

La mappa compare in testa alla pratica quando c'è una posizione. Per attivarla, scheda *Dati*, riquadro *Tracking*: scrivi il codice e premi *Segui sulla mappa*.

| Mezzo | Cosa scrivere | Chiave in Impostazioni |
|---|---|---|
| Aereo | Numero di volo, es. TG970. Il solo AWB non basta | adsb.lol, consigliata e gratuita |
| Nave | MMSI, 9 cifre | Open Waters, necessaria. Per uso aziendale è a pagamento |
| Camion | Non disponibile | Nessuna fonte pubblica |

- La ricerca comincia alla partenza e finisce quando registri l'arrivo reale (ATA).
- Con la pratica aperta si aggiorna ogni 2 minuti per gli aerei e ogni 5 per le navi, altrimenti ogni mezz'ora.
- In mezzo all'oceano il segnale può mancare: resta l'ultima posizione nota, con la sua età.
- Alcune compagnie trasmettono un codice diverso dal numero di volo. In quel caso l'aereo non si trova.
- Lo stesso volo parte spesso ogni giorno: controlla che le date della pratica siano giuste.

## Fatture e margine

Nella scheda *Economia*:

1. Registra ogni fattura ricevuta con *Aggiungi voce*. Segna *Extra* i costi non previsti, come le soste.
2. Leggi il *Controllo fatture passive*. In rosso ci sono le anomalie che bloccano, come una fattura registrata due volte. In arancione ciò che va guardato, come uno scostamento dal preventivo.
3. Premi *Conferma il controllo*. Se poi aggiungi o togli una fattura, va rifatto.

Il **margine preventivo** è il prezzo offerto meno i costi previsti. Il **margine consuntivo** è quanto fatturato al cliente meno le fatture ricevute.

## Clienti

I profili nascono da soli dalle richieste. L'app riconosce un cliente da indirizzo mail, dominio aziendale e ragione sociale. Nel profilo trovi storico, mail, pratiche, offerte, contatti e note.

- Se un cliente compare due volte, aprilo e usa *Unisci a un altro cliente*. **Non si può annullare.**
- Le mail che invii tu da Gmail non vengono lette, quindi non compaiono nello storico.

## Agenti

L'anagrafica di chi vi dà i prezzi: nome, email, lingua, modalità, Paesi coperti e note. Dal telefono si apre dalla pagina *Clienti*.

- **Aggiungere**: con *Aggiungi agente*, oppure da una quotazione nell'Inbox con *Salva tra gli agenti*. Le modifiche le fa un amministratore.
- **Solo l'email**: se lasci vuoto il nome, l'app legge il sito del dominio e compila nome, modalità e Paesi delle sedi. Controllali: li puoi correggere quando vuoi.
- **Più indirizzi**: un'email principale, a cui partono le richieste, e altri indirizzi da cui l'agente può rispondere.
- **Scheda**: richieste inviate, prezzi ricevuti, tratte già quotate e mail dell'agente.
- **Informazioni dal sito**: l'app legge da sola il sito dell'agente e ne ricava modalità, tratte, sedi, servizi, certificazioni e contatti. Se il nome l'hai scritto tu, modalità e Paesi entrano nella scheda solo se rispondi *Sì, aggiungi*; con *Ignora* l'app non te li propone più, e puoi sempre aggiungerli modificando la scheda. Con le caselle pubbliche (gmail, qq, 163) scrivi tu il sito e premi *Cerca informazioni*.
- **Inbox**: la categoria *Agenti* raccoglie le mail degli agenti in anagrafica e tutte le quotazioni.
- Le mail di un agente non aprono pratiche da sole. Se un agente vi chiede un prezzo, apri tu la pratica dalla sua mail.
- L'agente si riconosce dagli indirizzi email esatti della sua scheda.
- Qui scegli anche quanti agenti preselezionare e se usare da solo il prezzo migliore.

## Impostazioni

- **Posta in arrivo**: collegamento a Gmail e livello di automatismo.
- **Carta intestata e offerte**: dati aziendali, paese della sede, logo, condizioni e validità.
- **Collegamenti esterni**: simulatori, credenziali di CargoWise e dei vettori, chiavi del tracking. Salvare le credenziali di CargoWise e dei vettori **non attiva ancora lo scambio dei dati**: il collegamento va prima costruito.
- **Provider LLM** e **Chi fa cosa**: quali modelli AI usare per ogni compito.
- **Parametri di prezzo**: valori proposti in ogni nuovo preventivo.

Password e chiavi salvate non si possono rileggere, solo sostituire o togliere.

### Chi può fare cosa

- **Operatore**: mail, pratiche, preventivi, offerte, clienti.
- **Amministratore**: anche impostazioni, collegamenti e utenti.

## Lingua e aspetto

L'app parla italiano e inglese. All'inizio segue la lingua del dispositivo: italiano se viene prima dell'inglese tra le lingue preferite, altrimenti inglese.

Per scegliere tu, usa il menu con le due lingue in fondo alla barra laterale, nella pagina di accesso o nel tuo profilo. La scelta vale per quel dispositivo. Salva prima il lavoro in corso, perché la pagina si ricarica.

Il tema può essere chiaro, scuro o automatico: automatico segue il dispositivo. Si sceglie negli stessi posti della lingua; sul telefono c'è anche il tasto con la luna o il sole in alto. Vale per quel dispositivo e non ricarica la pagina. La stampa resta sempre chiara.

Non vengono tradotti i testi delle mail, i dati dei clienti, i riassunti scritti dall'AI e i documenti destinati al cliente.

## Se qualcosa non va

| Problema | Cosa controllare |
|---|---|
| Le mail non arrivano | *Impostazioni → Posta in arrivo*: guarda l'ultimo controllo. Se Google ha revocato l'accesso, premi *Ricollega* |
| Una richiesta non compare | Assegnale in Gmail l'etichetta `cargonova` |
| «Letta senza AI» | Manca la chiave di un servizio AI: i dati possono essere incompleti |
| L'offerta è marcata «di prova» | Contiene noli simulati. Inserisci quelli veri e genera una nuova revisione |
| *Completa step* è spento | Mancano i dati o i documenti elencati in arancione |
| La mappa non compare | Controlla numero di volo o MMSI, date e chiavi. Sotto l'intestazione trovi il motivo |
| Import ed export sono invertiti | Controlla il *Paese* nella carta intestata |
| Troppi tentativi di accesso | L'account si sblocca da solo all'ora indicata |

Accanto ai campi trovi un **?**: passaci sopra con il mouse, o toccalo sul telefono, per una spiegazione breve.

## Glossario

- **AWB**: lettera di vettura aerea.
- **B/L**: polizza di carico, il titolo di trasporto via mare.
- **CMR**: lettera di vettura stradale.
- **DAE**: documento di accompagnamento per l'esportazione.
- **ETD / ETA**: partenza e arrivo previsti.
- **ATD / ATA**: partenza e arrivo reali.
- **Incoterm**: resa, cioè chi paga il trasporto e fin dove.
- **LCL / FCL**: container condiviso o intero.
- **MMSI**: codice radio di 9 cifre di una nave.
- **POD**: prova di consegna firmata.
- **Pre-Alert**: avviso all'agente a destino con i documenti.
- **RFQ**: richiesta di quotazione.
- **UN/LOCODE**: codice di 5 lettere di un porto, aeroporto o città.
