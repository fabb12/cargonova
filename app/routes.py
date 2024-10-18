from app import app
from flask import render_template, jsonify
import requests
from threading import Thread
import time, json
import logging
from .email_processor import EmailProcessor, ProcessTextAI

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

# Funzione per inviare una richiesta di spedizione e ottenere un preventivo
def calculate_shipping(peso, length, width, height, shipper_postal, shipper_address, receiver_postal, receiver_address):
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
        "Authorization": "Bearer eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJwcm9maWxlIjpudWxsLCJwbGF0Zm9ybSI6MSwibmFtZSI6IiIsImlzcyI6InNlYXJhdGVzLmNvbSIsImlhdCI6MTcyOTEwNTIzNSwiZXhwIjoxNzI5MTQxMjM1LCJ0b2tlbiI6bnVsbH0.3XtBsj3huIS2kc9gMfX9t4fxm2qp5kXD2mEpadTvn5g",
        'Content-Type': 'application/json'
    }

    try:
        response = requests.post(url, json={"query": query}, headers=headers)
        if response.status_code == 200:
            return response.json().get('data', {}).get('calculateRates', [])
        else:
            logging.error(f"Errore DHL API: {response.text}")
            return None, response.text
    except Exception as e:
        logging.error(f"Errore durante la richiesta DHL: {str(e)}")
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

                    shipping_result, error = calculate_shipping(peso, length, width, height, shipper_postal, shipper_address, receiver_postal, receiver_address)

                    if error:
                        logging.error(f"Errore nella richiesta DHL: {error}")
                        return

                    if not shipping_result:
                        logging.error("Nessun risultato dalla richiesta di spedizione.")
                        return

                    shipping_details = f"""
                    Servizio: {shipping_result[0]['serviceName']}
                    Prezzo: {shipping_result[0]['price']} {shipping_result[0]['priceCurrency']}
                    """

                    email_processor.send_response(sender, shipping_details)

                except Exception as e:
                    logging.error(f"Errore durante l'elaborazione del risultato AI: {str(e)}")
                    email_processor.send_response(sender, "Errore durante l'elaborazione della tua richiesta. Riprova più tardi.")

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

