from app import app
from flask import render_template
from threading import Thread
import time, json
from .email_processor import EmailProcessor, ProcessTextAI
import re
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

# services.py

import requests
import logging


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


# Funzione per processare l'email ricevuta e generare un preventivo


def process_email():
    with app.app_context():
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


def calcola_costo_trasporto(volume_cbm):
    """
    Calcola il costo di trasporto terrestre Zurigo-Ticino in base alla griglia tariffaria.

    :param volume_cbm: Il volume del carico in CBM
    :return: Il costo totale del trasporto in CHF
    """
    # Calcola il peso equivalente in kg usando il rapporto volume/peso 1:167
    peso_kg = volume_cbm * 167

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
    """
    Processa un'email contenente una risposta a una quotazione.
    Estrai peso, dimensioni, quotazione proposta, spese EXW, route e calcola i giorni di consegna.
    Calcola il costo totale finale della spedizione applicando spese e margini di profitto.
    """
    try:
        # Genera il prompt per l'AI
        ai_prompt = generate_ai_prompt_for_quotation(email_content)
        process_thread = ProcessTextAI(text=ai_prompt, language="English")  # Usa l'AI per processare

        # Callback da eseguire al termine del task AI
        def on_complete(result):
            with app.app_context():
                try:
                    # Verifica se il risultato è vuoto
                    if not result or result.strip() == "":
                        raise ValueError("Risultato vuoto dall'AI.")

                    logging.info(f"Risultato AI: {result}")

                    # Estrarre i dati JSON dal risultato
                    extracted_data = json.loads(result)

                    # Estrai dati di peso, dimensioni, volume, quotazione e costi EXW
                    peso = extracted_data.get('weight', 'Dato mancante')
                    dimensions = extracted_data.get('dimensions', {})
                    length = dimensions.get('length', 'Dato mancante')
                    width = dimensions.get('width', 'Dato mancante')
                    height = dimensions.get('height', 'Dato mancante')
                    volume = extracted_data.get('volume', 'Dato mancante')
                    quotation = extracted_data.get('quotation', 'Quotazione non trovata')
                    exw_charges = extracted_data.get('exw_charges', {})
                    exw_terminal = exw_charges.get('terminal', 'Dato mancante')
                    exw_doc_cus_handling = exw_charges.get('doc_cus_handling', 'Dato mancante')
                    exw_trucking = exw_charges.get('trucking_to_airport', 'Dato mancante')

                    # Estrai la route esattamente come appare nell'email
                    route_pattern = re.search(r'([A-Z]{3}\s*–\s*[A-Z]{3}\s*–\s*[A-Z]{3})', email_content)
                    route = route_pattern.group(1).strip() if route_pattern else "Route non disponibile"

                    # Estrai e modifica i giorni di consegna aggiungendo 3 giorni
                    days_pattern = re.search(r'(\d+)\s*-\s*(\d+)\s*days', email_content, re.IGNORECASE)
                    if days_pattern:
                        min_days = int(days_pattern.group(1)) + 3
                        max_days = int(days_pattern.group(2)) + 3
                        giorni_consegna = f"{min_days}-{max_days} giorni"
                    else:
                        giorni_consegna = "Non specificato"

                    # Converti peso e volume in numeri
                    peso = float(re.search(r"(\d+\.\d+|\d+)", str(peso)).group(1)) if re.search(r"(\d+\.\d+|\d+)", str(peso)) else None
                    volume = float(re.search(r"(\d+\.\d+|\d+)", str(volume)).group(1)) if re.search(r"(\d+\.\d+|\d+)", str(volume)) else None

                    # Estrarre il valore numerico della quotazione
                    price_per_kg = float(re.search(r"(\d+\.\d+)", str(quotation)).group(1)) if re.search(r"(\d+\.\d+)", str(quotation)) else None

                    # Converti costi EXW in float, gestendo eventuali errori
                    try:
                        exw_terminal = float(re.search(r"(\d+\.\d+)", str(exw_terminal)).group(1)) if re.search(r"(\d+\.\d+)", str(exw_terminal)) else 0.0
                        exw_doc_cus_handling = float(re.search(r"(\d+\.\d+)", str(exw_doc_cus_handling)).group(1)) if re.search(r"(\d+\.\d+)", str(exw_doc_cus_handling)) else 0.0
                        exw_trucking = float(re.search(r"(\d+\.\d+)", str(exw_trucking)).group(1)) if re.search(r"(\d+\.\d+)", str(exw_trucking)) else 0.0
                    except (AttributeError, ValueError):
                        logging.error("Errore nei valori EXW: impossibile convertire in float")
                        exw_terminal = exw_doc_cus_handling = exw_trucking = 0.0

                    # Calcola il totale solo se peso e quotazione sono validi
                    if peso is not None and price_per_kg is not None:
                        try:
                            total_nolo_usd = price_per_kg * peso  # Totale nolo in USD

                            # Definizione delle variabili
                            cambio_usd_chf = 0.86  # Tasso di cambio USD -> CHF
                            spese_exw_chf = exw_terminal + exw_doc_cus_handling + exw_trucking
                            transped_dogana_chf = 50.0  # Spese dogana Transped
                            spese_import_zrh_chf = 20.0  # Spese import ZRH
                            tax_zrh_chf = 7.4  # Tasse ZRH

                            # Calcolo del costo di trasporto in base al volume, con fallback
                            ctt_donato_chf = calcola_costo_trasporto(volume) if volume is not None else 50.0

                            # Calcolo del profitto
                            nostro_profit_percentuale = 0.10
                            total_nolo_chf = total_nolo_usd * cambio_usd_chf
                            total_spese_chf = spese_exw_chf + transped_dogana_chf + spese_import_zrh_chf + tax_zrh_chf + ctt_donato_chf
                            profitto = (total_nolo_chf + total_spese_chf) * nostro_profit_percentuale
                            total_chf = total_nolo_chf + total_spese_chf + profitto

                        except Exception as e:
                            logging.error(f"Errore nel calcolo del costo totale: {str(e)}")
                            total_nolo_usd = total_nolo_chf = total_spese_chf = profitto = total_chf = "Errore nei calcoli"

                    else:
                        logging.error(f"Peso o quotazione non validi: Peso = {peso}, Quotazione = {quotation}")
                        total_nolo_usd = total_nolo_chf = total_spese_chf = profitto = total_chf = "Dati mancanti"

                    # Dettagli paletta europea
                    euro_pallet_info = """
                    <p><strong>Paletta standard (Euro Pallet):</strong></p>
                    <p>Le dimensioni comuni per una paletta europea sono:</p>
                    <ul>
                        <li><strong>Lunghezza:</strong> 120 cm</li>
                        <li><strong>Larghezza:</strong> 80 cm</li>
                        <li><strong>Altezza:</strong> calcolata in base al volume</li>
                    </ul>
                    """

                    # Crea il messaggio di risposta con la quotazione e il prezzo finale
                    response_message = f"""
                    <html>
                    <body>
                        <p>Gentile {sender},</p>

                        <p>Grazie per la tua quotazione. Ecco il riassunto della tua offerta:</p>

                        <ul>
                            <li><strong>Peso:</strong> {peso} kg</li>
                            <li><strong>Dimensioni:</strong> {length} x {width} x {height} cm</li>
                            <li><strong>Volume:</strong> {volume} CBM</li>
                            <li><strong>Quotazione (USD per KG):</strong> {quotation}</li>
                            <li><strong>Totale nolo (USD):</strong> {total_nolo_usd} USD</li>
                            <li><strong>Totale nolo (CHF):</strong> {total_nolo_chf if isinstance(total_nolo_chf, float) else 'Errore'} CHF</li>
                            <li><strong>Spese EXW (Terminal):</strong> {exw_terminal} CHF</li>
                            <li><strong>Spese EXW (Doc & Cus Handling):</strong> {exw_doc_cus_handling} CHF</li>
                            <li><strong>Spese EXW (Trucking to Airport):</strong> {exw_trucking} CHF</li>
                            <li><strong>CTT/Donato (CHF):</strong> {ctt_donato_chf if isinstance(ctt_donato_chf, int) else 'Errore'} CHF</li>
                            <li><strong>Profitto (CHF):</strong> {profitto if isinstance(profitto, float) else 'Errore'} CHF</li>
                            <li><strong>Route:</strong> {route}</li>
                            <li><strong>Giorni di consegna stimati:</strong> {giorni_consegna}</li>
                            <li><strong>Totale finale (CHF):</strong> {total_chf if isinstance(total_chf, float) else 'Errore'} CHF</li>
                        </ul>

                        {euro_pallet_info}

                        <p>Se desideri accettare l'offerta, clicca sul pulsante qui sotto:</p>

                        <p>
                            <a href="https://cargonova.onrender.com/accept_offer?email={sender}&weight={peso}&destination=ZRH"
                               style="background-color: #4CAF50; color: white; padding: 10px 20px; text-align: center; text-decoration: none; display: inline-block; font-size: 16px; border-radius: 5px;">
                               Accetta Offerta
                            </a>
                        </p>

                        <p>Cordiali saluti,</p>
                        <p><strong>Cargonova - Smarter Shipping</strong></p>
                    </body>
                    </html>
                    """

                    # Invia la risposta
                    email_processor.send_response(sender, response_message, html=True)

                except json.JSONDecodeError as e:
                    logging.error(f"Errore nel parsing del risultato AI: {str(e)}")
                except Exception as e:
                    logging.error(f"Errore durante l'elaborazione del risultato AI: {str(e)}")

        # Esegui il task AI in un thread
        process_thread.callback = on_complete
        process_thread.start()

    except Exception as e:
        logging.error(f"Errore durante l'elaborazione dell'email di quotazione: {e}")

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

