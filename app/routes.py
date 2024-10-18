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
        "Authorization": "Bearer eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJwcm9maWxlIjpudWxsLCJwbGF0Zm9ybSI6MSwibmFtZSI6IiIsImlzcyI6InNlYXJhdGVzLmNvbSIsImlhdCI6MTcyOTIzNDUzOCwiZXhwIjoxNzI5MjcwNTM4LCJ0b2tlbiI6bnVsbH0.2v1py32NaHsGd3oScXNLLkpEIkmVNQ9lq2vy3rNRaOw",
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

        ai_prompt = ProcessTextAI.generate_ai_prompt_for_shipping_data(email_content)
        process_thread = ProcessTextAI(text=ai_prompt, language="English")

        def on_complete(result):
            with app.app_context():
                try:
                    extracted_data = json.loads(result)
                    peso = extracted_data.get('weight')
                    dimensions = extracted_data.get('dimensions', {})
                    length = dimensions.get('length')
                    width = dimensions.get('width')
                    height = dimensions.get('height')
                    shipper_postal = extracted_data.get('shipper', {}).get('postalCode')
                    shipper_address = extracted_data.get('shipper', {}).get('address')
                    receiver_postal = extracted_data.get('receiver', {}).get('postalCode')
                    receiver_address = extracted_data.get('receiver', {}).get('address')

                    if not all([peso, length, width, height, shipper_postal, receiver_postal, shipper_address, receiver_address]):
                        logging.error("Dati incompleti per il preventivo di spedizione.")
                        return

                    # Chiamata alla funzione per inviare la richiesta di spedizione
                    shipping_result, error = send_shipping_request(
                        peso, length, width, height, shipper_postal, shipper_address, receiver_postal, receiver_address
                    )

                    if error:
                        logging.error(f"Errore nella richiesta di spedizione: {error}")
                        return

                    if not shipping_result:
                        logging.error("Nessun risultato dalla richiesta di spedizione.")
                        return

                    shipping_details = f"""
                    Servizio: {shipping_result[0]['serviceName']}
                    Prezzo: {shipping_result[0]['price']} {shipping_result[0]['priceCurrency']}
                    """

                    email_processor.process_and_respond(sender, shipping_details, result)

                except Exception as e:
                    logging.error(f"Errore durante l'elaborazione del risultato AI: {str(e)}")
                    email_processor.process_and_respond(sender, "Errore durante l'elaborazione della tua richiesta. Riprova più tardi.")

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
        time.sleep(120)  # Attendi 60 secondi prima di controllare di nuovo

# Inizia il thread per il controllo periodico delle email
email_check_thread = Thread(target=check_email_periodically)
email_check_thread.daemon = True  # Il thread si chiude quando l'app Flask viene terminata
email_check_thread.start()

