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
    email_password='rpws nxbx zwsd kunm'  # Assicurati di proteggere questa informazione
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


def process_quotation_email(sender, email_content):
    """
    Processa un'email contenente una risposta a una quotazione.
    Estrai peso, dimensioni e la quotazione proposta usando un'AI.
    Calcola il costo totale finale della spedizione applicando spese e margini di profitto.
    """
    try:
        # Genera il prompt per l'AI
        ai_prompt = generate_ai_prompt_for_quotation(email_content)
        process_thread = ProcessTextAI(text=ai_prompt, language="English")  # Usa l'AI per processare

        # Funzione di callback da eseguire al termine del task AI
        def on_complete(result):
            with app.app_context():
                try:
                    # Aggiungi un controllo per verificare se il risultato è vuoto
                    if not result or result.strip() == "":
                        raise ValueError("Risultato vuoto dall'AI.")

                    logging.info(f"Risultato AI: {result}")  # Logga il risultato AI per debug

                    # Prova a estrarre i dati JSON dal risultato
                    extracted_data = json.loads(result)

                    peso = extracted_data.get('weight', 'Dato mancante')
                    dimensions = extracted_data.get('dimensions', {})
                    length = dimensions.get('length', 'Dato mancante')
                    width = dimensions.get('width', 'Dato mancante')
                    height = dimensions.get('height', 'Dato mancante')
                    volume = extracted_data.get('volume', 'Dato mancante')
                    quotation = extracted_data.get('quotation', 'Quotazione non trovata')

                    # Se peso e quotazione sono presenti, procediamo con il calcolo del costo totale
                    if peso != 'Dato mancante' and "USD" in quotation:
                        try:
                            # Estrarre il prezzo per kg dalla quotazione (es. 4.35 USD/KG)
                            price_per_kg = float(re.search(r"(\d+\.\d+)\s*USD", quotation).group(1))
                            total_nolo_usd = price_per_kg * float(peso)  # Totale nolo in USD

                            # Definizione delle variabili
                            cambio_usd_chf = 0.86  # Tasso di cambio USD -> CHF
                            spese_exw_usd = 150.0  # Spese EXW in USD
                            spese_exw_chf = spese_exw_usd * cambio_usd_chf  # Conversione in CHF
                            transped_dogana_chf = 50.0  # Spese dogana Transped
                            spese_import_zrh_chf = 20.0  # Spese import ZRH
                            tax_zrh_chf = 7.4  # Tasse ZRH
                            ctt_donato_chf = 50.0  # Spese CTT o Donato
                            nostro_profit_percentuale = 0.10  # Profitto aziendale del 10%

                            # Totale nolo in CHF (USD convertiti in CHF)
                            total_nolo_chf = total_nolo_usd * cambio_usd_chf

                            # AF CHF (Totale nolo + spese varie)
                            af_chf = total_nolo_chf * float(peso)

                            # Totale delle spese
                            total_spese_chf = spese_exw_chf + transped_dogana_chf + spese_import_zrh_chf + tax_zrh_chf + ctt_donato_chf

                            # Calcolo del profitto (10%)
                            profitto = (af_chf + total_spese_chf) * nostro_profit_percentuale

                            # Calcolo del totale finale
                            total_chf = af_chf + total_spese_chf + profitto

                        except (AttributeError, ValueError):
                            logging.error("Errore nel calcolo del costo totale")
                            total_nolo_usd = total_nolo_chf = af_chf = total_spese_chf = profitto = total_chf = "Errore nei calcoli"

                    # Informazioni standard su una paletta europea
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
                            <li><strong>Totale nolo (CHF):</strong> {total_nolo_chf:.2f} CHF</li>
                            <li><strong>Spese EXW (CHF):</strong> {spese_exw_chf:.2f} CHF</li>
                            <li><strong>Spese dogana Transped (CHF):</strong> {transped_dogana_chf:.2f} CHF</li>
                            <li><strong>Spese import ZRH (CHF):</strong> {spese_import_zrh_chf:.2f} CHF</li>
                            <li><strong>Tasse ZRH (CHF):</strong> {tax_zrh_chf:.2f} CHF</li>
                            <li><strong>Profitto (CHF):</strong> {profitto:.2f} CHF</li>
                            <li><strong>Totale finale (CHF):</strong> {total_chf:.2f} CHF</li>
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
                    logging.error(f"Risultato AI non valido: {result}")
                except ValueError as ve:
                    logging.error(f"Errore: {str(ve)}")
                except Exception as e:
                    logging.error(f"Errore durante l'elaborazione del risultato AI: {str(e)}")

        # Esegui il task AI in un thread
        process_thread.callback = on_complete
        process_thread.start()

    except Exception as e:
        logging.error(f"Errore durante l'elaborazione dell'email di quotazione: {e}")
def generate_ai_prompt_for_quotation(email_content):
    """
    Genera un prompt per estrarre peso, dimensioni e quotazione dall'email.
    L'AI deve restituire solo il JSON come risultato, e dedurre le dimensioni in base al volume (CBM) se non specificate.
    """
    return f"""
    Please extract the following shipping and quotation details from the email below:

    1. Weight (in KG)
    2. Dimensions (Length, Width, Height in cm)
    3. Quotation (price with the currency, e.g., 3.69 USD, 200 EUR, etc.)
    4. Volume (in CBM)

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
        "volume": "value in CBM"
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

