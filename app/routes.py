from app import app
from threading import Thread
import time, json
from .email_processor import EmailProcessor, ProcessTextAI
import re
from flask import render_template, request, jsonify
import requests
import logging
from flask import render_template, request, redirect, url_for
# Configurazione delle API e dell'email
email_processor = EmailProcessor(
    imap_server='imap.gmail.com',
    email_account='cargonova2024@gmail.com',
    email_password='kwxt dwwj rtqc wfuf'
)

# Home page
@app.route('/')
def index():
    return render_template('index.html')

# Pagina per il calcolo della quotazione
@app.route('/calcolo_quote')
def calcola_quotazione():
    return render_template('quote_calculator.html')

@app.route('/export')
def export():
    return render_template('export.html')

def send_shipping_request(peso, length, width, height, shipper_postal, shipper_address, receiver_postal,
                          receiver_address):
    """
    Funzione per inviare una richiesta di spedizione a SeaRates e ottenere un preventivo.
    Se la richiesta non restituisce dati, vengono forniti dati fittizi.
    """
    url = "https://delivery-api.searates.com/graphql"
    query = """
    {
      calculateRates(
        carrier: DHLEXPRESS
        shipmentDetails: {
          shipperDetails: {
            postalAddress: {
              postalCode: "%s"
              cityName: "Odesa"
              countryCode: "UA"
              street: "%s"
              state: ""
            }
            contactInformation: {
              fullName: "John Doe"
              companyName: "John Do"
              phone: "+61 4 1234 5678"
              email: "john.doe@gmail.com"
            }
          }
          receiverDetails: {
            postalAddress: {
              postalCode: "%s"
              cityName: "New York"
              countryCode: "US"
              street: "%s"
              state: "NY"
            }
            contactInformation: {
              fullName: "Jane Doe"
              companyName: "Jane Doe"
              phone: "+44 0161 98765432"
              email: "jane.doe@gmail.com"
            }
          }
          packages: [
            {
              weight: { 
                value: %s
                unit: KG 
              }
              dimensions: { 
                length: %s
                width: %s
                height: %s
                unit: CM
              }
            }
          ]
          plannedShippingDate: "2024-03-18"
        }
      ) {
        price
        priceCurrency
        serviceName
        serviceCode
      }
    }
    """ % (shipper_postal, shipper_address, receiver_postal, receiver_address, peso, length, width, height)

    headers = {
        "Authorization": "Bearer eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJwcm9maWxlIjpudWxsLCJwbGF0Zm9ybSI6MSwibmFtZSI6IiIsImlzcyI6InNlYXJhdGVzLmNvbSIsImlhdCI6MTcyOTI3MTE1NSwiZXhwIjoxNzI5MzA3MTU1LCJ0b2tlbiI6bnVsbH0.9nWu7mm2Gmxb-iazpNDlZmHMnof_aqbr04i62iu5aDc",
        'Content-Type': 'application/json'
    }

    try:
        # Invio della richiesta all'API SeaRates
        response = requests.post(url, json={"query": query}, headers=headers)

        # Verifica se la risposta è stata ricevuta correttamente
        if response.status_code == 200:
            data = response.json().get('data', {}).get('calculateRates', [])

            # Se non ci sono dati, inserisci dati fittizi
            if not data:
                logging.warning("Nessun risultato dalla richiesta di spedizione. Inserisco dati fittizi.")
                data = [{
                    'serviceName': 'DHL Express (Fittizio)',
                    'price': 99.99,
                    'priceCurrency': 'USD',
                    'serviceCode': 'EXPRESS_FITTIZIO'
                }]
            return data, None

        else:
            return None, f"Errore API SeaRates: {response.status_code} - {response.text}"

    except requests.exceptions.RequestException as e:
        logging.error(f"Errore HTTP: {str(e)}")
        return None, str(e)

# Funzione per caricare i valori da config.json
def load_config():
    with open('config.json', 'r') as file:
        return json.load(file)

# Funzione per salvare i valori in config.json
def save_config(config):
    with open('config.json', 'w') as file:
        json.dump(config, file, indent=4)

# Carica i valori dal file di configurazione
config = load_config()
# Funzione per processare l'email ricevuta e generare un preventivo


# Route per impostare i valori costanti
@app.route('/imposta_valori', methods=['GET', 'POST'])
def imposta_valori():
    if request.method == 'POST':
        # Aggiorna il dizionario `config` con i nuovi valori dal form
        config['exchange_rate_usd_chf'] = float(request.form['exchange_rate'])
        config['profit_margin'] = float(request.form['profit_margin'])
        config['transped_dogana_chf'] = float(request.form['transped_dogana_chf'])
        config['spese_import_zrh_chf'] = float(request.form['spese_import_zrh_chf'])
        config['tax_zrh_chf'] = float(request.form['tax_zrh_chf'])

        # Salva i nuovi valori in config.json
        save_config(config)
        return redirect(url_for('imposta_valori'))

    # Mostra il form con i valori attuali
    return render_template('settings.html', **config)
# Modalità test - imposta a True per utilizzare l'email simulata
TEST_MODE = False

def process_email():
    with app.app_context():
        # Simula l'email in modalità test
        if TEST_MODE:
            sender = "test@example.com"
            email_content = """
            EXW Dongguan TO ZRH

            1PLT/124KG/0.11CBM, CW: 156KG

            AF (FC & SC included) USD/KG

            AIRLINE

            ROUTE

            SCHEDULE

            TRANSIT TIME

            +100KG

            TG

            PVG – BKK – ZRH

            DAILY

            3-6DAYS

            3.69

            EXW LOCAL CHARGES

            TERMINAL

            USD 0.09/KG

            DOC & CUS & HANDING

            USD 109.00/AWB

            TRUCKING TO AIRPORT

            USD 82.00 & TAKE 2-3 DAYS

            Other charge such magnet inspection/commodity inspection/buy export doc: case by case
            """
        else:
            # Legge l'email dall'account reale
            sender, email_content = email_processor.check_email()

        if not email_content:
            logging.info('Nessun nuovo messaggio o errore durante la lettura delle email.')
            return

        logging.info(f"Nuova email da {sender}: {email_content}")

        # 1. Controlliamo se si tratta di una richiesta di quotazione o di una richiesta di spedizione
        if is_quotation_email(email_content):
            # Caso: Risposta a una quotazione
            process_quotation_email(sender, email_content)
        elif is_shipping_request_email(email_content):
            # Caso: Richiesta di spedizione
            process_shipping_request_email(sender, email_content)
        else:
            logging.info('Email non riconosciuta come quotazione o richiesta di spedizione.')
            return

def is_quotation_email(email_content):
    """
    Determina se l'email è una quotazione basata su parole chiave specifiche e pattern di valuta.
    """
    # Verifica la presenza di valute come USD, EUR, ecc.
    currency_pattern = r'\b(?:USD|EUR|GBP|CHF|AUD|JPY)\b'

    # Parole chiave specifiche delle quotazioni
    keywords = ["EXW", "AF", "DAILY", "ROUTE", "CHARGES", "TERMINAL"]

    # Controlliamo se ci sono valute e parole chiave
    if re.search(currency_pattern, email_content) and any(keyword in email_content.upper() for keyword in keywords):
        return True

    # Controlliamo se ci sono pattern tipici di una quotazione di peso e volume
    weight_pattern = r'\b\d+(?:\.\d+)?\s*(?:KG|CBM)\b'
    if re.search(weight_pattern, email_content):
        return True

    return False

def is_shipping_request_email(email_content):
    """
    Determina se l'email è una richiesta di spedizione basata su parole chiave specifiche.
    """
    # Parole chiave o frasi tipiche di una richiesta di spedizione
    keywords = ["spedizione", "Richiediamo", "paletta", "da ", "a "]

    # Cerchiamo se una qualsiasi delle parole chiave è presente
    return any(keyword.lower() in email_content.lower() for keyword in keywords)

def process_shipping_request_email(sender, email_content):
    # Genera il prompt per l'AI per la richiesta di spedizione
    ai_prompt = ProcessTextAI.generate_ai_prompt_for_shipping_data(email_content)
    process_thread = ProcessTextAI(text=ai_prompt, language="Italian")

    def on_complete(result):
        with app.app_context():
            try:
                # Prova a estrarre i dati JSON dal risultato
                extracted_data = json.loads(result)

                # Estrai i dati e usa "Dato mancante" per campi vuoti
                peso = extracted_data.get('weight', 'Dato mancante')
                dimensions = extracted_data.get('dimensions', {})
                length = dimensions.get('length', 'Dato mancante')
                width = dimensions.get('width', 'Dato mancante')
                height = dimensions.get('height', 'Dato mancante')
                shipper_postal = extracted_data.get('shipper', {}).get('postalCode', 'Dato mancante')
                shipper_address = extracted_data.get('shipper', {}).get('address', 'Dato mancante')
                receiver_postal = extracted_data.get('receiver', {}).get('postalCode', 'Dato mancante')
                receiver_address = extracted_data.get('receiver', {}).get('address', 'Dato mancante')

                # Prova a inviare la richiesta di spedizione
                shipping_result, error = send_shipping_request(
                    peso, length, width, height, shipper_postal, shipper_address, receiver_postal, receiver_address
                )

                if error or not shipping_result:
                    logging.error(f"Errore nella richiesta di spedizione: {error}. Uso dati fittizi.")
                    # Se la richiesta fallisce, utilizza dati fittizi
                    shipping_result = [{
                        'serviceName': 'DHL Express Fittizio',
                        'price': 99.99,
                        'priceCurrency': 'USD'
                    }]

                # Dettagli della spedizione da inserire nella risposta
                shipping_details = f"""
                Servizio: {shipping_result[0]['serviceName']}<br>
                Prezzo: {shipping_result[0]['price']} {shipping_result[0]['priceCurrency']}
                """

                # Riassunto dei dati elaborati dall'AI (con eventuali dati mancanti indicati)
                ai_summary = f"""
                <ul>
                    <li><strong>Peso:</strong> {peso} kg</li>
                    <li><strong>Dimensioni:</strong> {length} x {width} x {height} cm</li>
                    <li><strong>Indirizzo del mittente:</strong> {shipper_address}, CAP: {shipper_postal}</li>
                    <li><strong>Indirizzo del destinatario:</strong> {receiver_address}, CAP: {receiver_postal}</li>
                </ul>
                """

                # Creazione del messaggio email completo
                email_processor.process_and_respond(sender, f"{shipping_details}<br>{ai_summary}", result)

            except json.JSONDecodeError as e:
                logging.error(f"Errore nel parsing dei dati JSON: {str(e)}")
                # Invia una risposta con dati fittizi in caso di errore di parsing
                shipping_result = [{
                    'serviceName': 'DHL Express Fittizio',
                    'price': 99.99,
                    'priceCurrency': 'USD'
                }]
                shipping_details = f"""
                Servizio: {shipping_result[0]['serviceName']}<br>
                Prezzo: {shipping_result[0]['price']} {shipping_result[0]['priceCurrency']}
                """
                ai_summary = f"<p>Errore nel parsing dei dati. Dati fittizi utilizzati.</p>"
                email_processor.process_and_respond(sender, f"{shipping_details}<br>{ai_summary}", result)

    process_thread.callback = on_complete
    process_thread.start()

def calcola_costo_trasporto(peso_kg):
    """
    Calcola il costo di trasporto terrestre Zurigo-Ticino in base alla griglia tariffaria.

    :param peso_kg: Il peso del carico in KG
    :return: Il costo totale del trasporto in CHF
    """
    # Griglia delle tariffe
    griglia_tariffe = [
        (30, 1.22), (50, 0.8), (75, 0.56), (100, 0.45), (125, 0.42),
        (150, 0.4), (200, 0.36), (250, 0.35), (300, 0.34), (400, 0.28),
        (500, 0.25), (600, 0.22), (700, 0.22), (800, 0.21), (900, 0.21),
        (1000, 0.21), (1250, 0.18), (1500, 0.16), (1750, 0.15), (2000, 0.14),
        (3000, 0.12)
    ]

    costo_minimo = 32  # Costo minimo in CHF
    supplemento = 1.12  # Supplemento del 12%

    # Trova la tariffa applicabile in base al peso
    costo_base = None
    for limite_peso, tariffa in griglia_tariffe:
        if peso_kg <= limite_peso:
            costo_base = peso_kg * tariffa
            break

    # Se non trova una tariffa (il peso supera 3000 kg), usa l'ultima tariffa
    if costo_base is None:
        costo_base = peso_kg * griglia_tariffe[-1][1]

    # Applica il supplemento del 12%
    costo_totale = costo_base * supplemento

    # Applica il costo minimo se il totale è inferiore
    if costo_totale < costo_minimo:
        costo_totale = costo_minimo

    return round(costo_totale, 2)  # Restituisce il costo arrotondato a 2 decimali

def process_quotation_email(sender, email_content):
    if TEST_MODE:
        # JSON simulato in modalità test
        result = json.dumps({
            "weight": "250",
            "dimensions": {
                "length": "120",
                "width": "80",
                "height": "91.67"
            },
            "quotation": "3.69 USD",
            "volume": "0.11",
            "exw_charges": {
                "terminal": "0.09",
                "doc_cus_handling": "109.00",
                "trucking_to_airport": "82.00"
            }
        })
        process_ai_result(result, sender)
    else:
        # Usa l'AI solo se `TEST_MODE` è False
        ai_prompt = generate_ai_prompt_for_quotation(email_content)
        process_thread = ProcessTextAI(text=ai_prompt, language="English")

        def on_complete(ai_result):
            process_ai_result(ai_result, sender)

        process_thread.callback = on_complete
        process_thread.start()

def extract_float(value):
    """Estrae un numero float da una stringa, ignorando eventuali unità di misura."""
    if isinstance(value, (int, float)):  # Se è già un numero, restituiscilo direttamente
        return float(value)
    match = re.search(r"[-+]?\d*\.?\d+", str(value))  # Cerca un numero decimale
    return float(match.group()) if match else 0.0  # Restituisci 0.0 se non ci sono numeri validi



def process_ai_result(result, sender):
    with app.app_context():
        try:
            # Carica i valori di configurazione
            config = load_config()

            # Valori di configurazione
            exchange_rate_usd_chf = config.get("exchange_rate_usd_chf", 0.86)
            profit_margin = config.get("profit_margin", 10.0) / 100  # Converti in decimale
            transped_dogana_chf = config.get("transped_dogana_chf", 50.0)
            spese_import_zrh_chf = config.get("spese_import_zrh_chf", 20.0)
            tax_zrh_chf = config.get("tax_zrh_chf", 7.4)

            # Estrazione dei dati dal risultato AI
            extracted_data = json.loads(result)
            peso = extract_float(extracted_data.get('weight', '0'))
            dimensions = extracted_data.get('dimensions', {})
            length = extract_float(dimensions.get('length', '0'))
            width = extract_float(dimensions.get('width', '0'))
            height = extract_float(dimensions.get('height', '0'))
            volume = extract_float(extracted_data.get('volume', '0.0'))
            quotation = extracted_data.get('quotation', 'Quotazione non trovata')
            exw_charges = extracted_data.get('exw_charges', {})
            exw_terminal = extract_float(exw_charges.get('terminal', '0'))
            exw_doc_cus_handling = extract_float(exw_charges.get('doc_cus_handling', '0'))
            exw_trucking = extract_float(exw_charges.get('trucking_to_airport', '0'))

            # Calcolo del peso volumetrico e dei kg tassabili
            peso_volumetrico = volume * 167
            kg_tassabili = max(peso, peso_volumetrico)
            price_per_kg = float(re.search(r"(\d+\.\d+)", str(quotation)).group(1)) if re.search(r"(\d+\.\d+)", str(quotation)) else 0.0

            # Calcola i costi e i profitti
            nolo_total_usd = kg_tassabili * price_per_kg
            nolo_total_chf = nolo_total_usd * exchange_rate_usd_chf

            spese_exw_usd = exw_terminal * kg_tassabili + exw_doc_cus_handling + exw_trucking
            spese_exw_chf = spese_exw_usd * exchange_rate_usd_chf

            # Calcola il costo di trasporto e le spese totali
            ctt_donato_chf = calcola_costo_trasporto(kg_tassabili)
            totale_spese_chf = spese_exw_chf + transped_dogana_chf + spese_import_zrh_chf + tax_zrh_chf + ctt_donato_chf

            # Calcola il profitto e il totale
            profitto = (nolo_total_chf + totale_spese_chf) * profit_margin
            totale_chf = nolo_total_chf + totale_spese_chf + profitto

            # Inizio della creazione del messaggio email con il riepilogo
            response_message = f"<html><body>"

            # Saluto iniziale e introduzione
            response_message += f"""
                <p>Gentile {sender},</p>
                <p>Grazie per la tua quotazione. Ecco il riassunto della tua offerta:</p>
                <ul>
            """

            # Dettagli sul peso, dimensioni e volume
            response_message += f"<li><strong>Peso:</strong> {peso} kg</li>"
            #response_message += f"<li><strong>Dimensioni:</strong> {length} x {width} x {height} cm</li>"
            response_message += f"<li><strong>Volume:</strong> {volume} CBM</li>"

            # Quotazione e spese
            response_message += f"<li><strong>Quotazione (USD per KG):</strong> {quotation}</li>"
            response_message += f"<li><strong>Totale nolo (USD):</strong> {nolo_total_usd:.2f} USD</li>"
            response_message += f"<li><strong>Totale nolo (CHF):</strong> {nolo_total_chf:.2f} CHF</li>"

            # Dettagli delle spese
            #response_message += f"<li><strong>Spese EXW (CHF):</strong> {spese_exw_chf:.2f} CHF</li>"
            #response_message += f"<li><strong>Spese dogana Transped (CHF):</strong> {transped_dogana_chf:.2f} CHF</li>"
            #response_message += f"<li><strong>Spese import ZRH (CHF):</strong> {spese_import_zrh_chf:.2f} CHF</li>"
            #response_message += f"<li><strong>Tasse ZRH (CHF):</strong> {tax_zrh_chf:.2f} CHF</li>"
            #response_message += f"<li><strong>CTT/Donato (CHF):</strong> {ctt_donato_chf:.2f} CHF</li>"
            #response_message += f"<li><strong>Profitto (CHF):</strong> {profitto:.2f} CHF</li>"

            # Totale finale
            response_message += f"<li><strong style='font-size: 1.2em; color: #D9534F;'>Totale finale (CHF):</strong> {totale_chf:.2f} CHF</li>"

            response_message += "</ul>"

            # Bottone per accettare l'offerta
            response_message += f"""
                <p>Cordiali saluti,</p>
                <p><strong>Cargonova - Smarter Shipping</strong></p>
            </body></html>
            """

            # Invio del messaggio email
            email_processor.send_response(sender, response_message, html=True)

        except json.JSONDecodeError as e:
            logging.error(f"Errore nel parsing del risultato JSON: {str(e)}")
def generate_ai_prompt_for_quotation(email_content):
    """
    Genera un prompt per estrarre peso, dimensioni, quotazione e spese EXW dalla mail di quotazione.
    """
    return f"""
    Please extract the following shipping and quotation details from the email below:

    1. Weight (in KG)
    2. Dimensions (Length, Width, Height in cm)
    3. Quotation (price with the currency, e.g., 3.69 USD, 200 EUR, etc.)
    4. Volume (in CBM)
    5. EXW Charges, broken down into:
       - Terminal
       - Doc & Cus Handling
       - Trucking to Airport

    If dimensions (Length, Width, Height) are missing but Volume (CBM) is available, estimate the dimensions assuming a standard pallet size:
    - Standard pallet length: 1.2 meters
    - Standard pallet width: 0.8 meters
    - Height should be calculated based on the formula: Height = Volume / (Length * Width)

    Email content:
    {email_content}

    Return ONLY the following JSON object as the response, with no additional text:

    {{
        "weight": "value in KG",
        "dimensions": {{
            "length": "value in cm",
            "width": "value in cm",
            "height": "value in cm"
        }},
        "quotation": "value with currency",
        "volume": "value in CBM",
        "exw_charges": {{
            "terminal": "value",
            "doc_cus_handling": "value",
            "trucking_to_airport": "value"
        }}
    }}

    If any of these details are missing, use "Not Available".
    """

# Funzione per controllare la posta ogni minuto
def check_email_periodically():
    while True:
        try:
            process_email()
            print('controllo mail...')
        except Exception as e:
            logging.error(f"Errore durante il controllo delle email: {str(e)}")
        time.sleep(60)  # Attendi 60 secondi prima di controllare di nuovo

# Inizia il thread per il controllo periodico delle email
email_check_thread = Thread(target=check_email_periodically)
email_check_thread.daemon = True  # Il thread si chiude quando l'app Flask viene terminata
email_check_thread.start()


@app.route('/calcola_totale', methods=['POST'])
def calcola_totale():
    try:
        # Ricevi i dati dal form
        peso = float(request.form['peso'])
        quotation = float(request.form['quotation'].replace('USD', '').strip())
        length = float(request.form['length'])
        width = float(request.form['width'])
        height = float(request.form['height'])
        volume = float(request.form['volume'])
        exchange_rate_usd_chf = float(request.form['exchange_rate'])  # Campo per il tasso di cambio

        # Ricevi i costi EXW e profit_margin dal form
        terminal_cost_usd = float(request.form['terminal_cost_usd'])
        doc_handing_usd = float(request.form['doc_handing_usd'])
        trucking_to_port_usd = float(request.form['trucking_to_port_usd'])
        profit_margin = float(request.form['profit_margin']) / 100  # Converti la percentuale in decimale

        # Calcolo del peso volumetrico e kg tassabili
        peso_volumetrico = volume * 167
        kg_tassabili = max(peso, peso_volumetrico)

        # Calcolo del totale nolo in USD e CHF
        nolo_total_usd = kg_tassabili * quotation
        nolo_total_chf = nolo_total_usd * exchange_rate_usd_chf

        # Calcolo di `air_freight_chf` e `spese_exw_chf`
        air_freight_chf = nolo_total_chf
        spese_exw_usd = terminal_cost_usd * kg_tassabili + doc_handing_usd + trucking_to_port_usd
        spese_exw_chf = spese_exw_usd * exchange_rate_usd_chf

        # Costi aggiuntivi
        transped_dogana_chf = 50.0
        spese_import_zrh_chf = 20.0
        tax_zrh_chf = 7.4
        ctt_donato_chf = calcola_costo_trasporto(kg_tassabili)

        # Calcolo totale CHF e profitto
        totale_spese_chf = spese_exw_chf + transped_dogana_chf + spese_import_zrh_chf + tax_zrh_chf + ctt_donato_chf
        profitto = (nolo_total_chf + totale_spese_chf) * profit_margin
        totale_chf = nolo_total_chf + totale_spese_chf + profitto

        # Risultato JSON
        result = {
            'cambio_usd_chf': exchange_rate_usd_chf,
            'kg_tassabili': round(kg_tassabili, 2),
            'quotation_per_kg': quotation,
            'totale_nolo_usd': round(nolo_total_usd, 2),
            'totale_nolo_chf': round(nolo_total_chf, 2),
            'spese_exw_usd': round(spese_exw_usd, 2),
            'air_freight_chf': round(air_freight_chf, 2),
            'spese_exw_chf': round(spese_exw_chf, 2),
            'transped_dogana_chf': transped_dogana_chf,
            'spese_import_zrh_chf': spese_import_zrh_chf,
            'tax_zrh_chf': tax_zrh_chf,
            'ctt_donato_chf': round(ctt_donato_chf, 2),
            'profitto': round(profitto, 2),
            'totale_chf': round(totale_chf, 2)
        }

        # Aggiungere la linea return per inviare i dati come JSON
        return jsonify(result)

    except Exception as e:
        logging.error(f"Errore durante il calcolo del totale: {e}")
        return jsonify({"errore": "Si è verificato un errore nel calcolo. Riprova."}), 400
