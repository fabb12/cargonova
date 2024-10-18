from app import app
from flask import render_template, jsonify
import requests
from threading import Thread
import time, json
import logging
from .email_processor import EmailProcessor, ProcessTextAI
from .services import shipping_request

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

        # Genera il prompt per l'AI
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

                    # Verifica i campi mancanti e logga un avviso
                    missing_fields = []
                    if peso == 'Dato mancante': missing_fields.append('peso')
                    if length == 'Dato mancante': missing_fields.append('length')
                    if width == 'Dato mancante': missing_fields.append('width')
                    if height == 'Dato mancante': missing_fields.append('height')
                    if shipper_postal == 'Dato mancante': missing_fields.append('shipper_postal')
                    if receiver_postal == 'Dato mancante': missing_fields.append('receiver_postal')
                    if shipper_address == 'Dato mancante': missing_fields.append('shipper_address')
                    if receiver_address == 'Dato mancante': missing_fields.append('receiver_address')

                    if missing_fields:
                        logging.warning(f"I seguenti campi sono mancanti: {', '.join(missing_fields)}")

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
                except Exception as e:
                    logging.error(f"Errore durante l'elaborazione del risultato AI: {str(e)}")
                    # Invia una risposta con dati fittizi in caso di errore generico
                    shipping_result = [{
                        'serviceName': 'DHL Express Fittizio',
                        'price': 99.99,
                        'priceCurrency': 'USD'
                    }]
                    shipping_details = f"""
                    Servizio: {shipping_result[0]['serviceName']}<br>
                    Prezzo: {shipping_result[0]['price']} {shipping_result[0]['priceCurrency']}
                    """
                    ai_summary = f"<p>Errore nell'elaborazione. Dati fittizi utilizzati.</p>"
                    email_processor.process_and_respond(sender, f"{shipping_details}<br>{ai_summary}", result)

        process_thread.callback = on_complete
        process_thread.start()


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

