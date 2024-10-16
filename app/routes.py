from app import app
from flask import render_template, jsonify
import requests
from .email_processor import EmailProcessor, ProcessTextAI
from threading import Thread
import time, json


# Configurazione delle API e dell'email
imap_server = 'imap.gmail.com'
email_account = 'cargonova2024@gmail.com'
email_password = 'cogitoErgoSum'  # Password per app generata



# Home page
@app.route('/')
def index():
    return render_template('index.html')


# Inizializza l'oggetto EmailProcessor
email_processor = EmailProcessor(imap_server, email_account, email_password)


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
            return None, response.text
    except Exception as e:
        return None, str(e)


# Funzione per processare l'email ricevuta e generare un preventivo
@app.route('/process_email', methods=['POST'])
def process_email():
    # Controlla la casella email per nuovi messaggi
    sender, email_content = email_processor.check_email()

    if not email_content:
        return jsonify({'error': 'Nessun nuovo messaggio o errore durante la lettura delle email.'}), 500

    # Crea il prompt per estrarre i dati di spedizione dall'email
    ai_prompt = ProcessTextAI.generate_ai_prompt_for_shipping_data(email_content)

    # Inizializza il thread di AI per elaborare il testo ricevuto
    process_thread = ProcessTextAI(text=ai_prompt, language="English")

    def on_complete(result):
        try:
            # Converte il risultato JSON ottenuto dall'AI in un dizionario Python
            extracted_data = json.loads(result)
            # Ottieni i dati estratti
            peso = extracted_data.get('weight')
            dimensions = extracted_data.get('dimensions', {})
            length = dimensions.get('length')
            width = dimensions.get('width')
            height = dimensions.get('height')
            shipper_postal = extracted_data.get('shipper', {}).get('postalCode')
            shipper_address = extracted_data.get('shipper', {}).get('address')
            receiver_postal = extracted_data.get('receiver', {}).get('postalCode')
            receiver_address = extracted_data.get('receiver', {}).get('address')

            # Verifica che tutti i dati necessari siano stati estratti
            if not (peso and length and width and height and shipper_postal and receiver_postal and shipper_address and receiver_address):
                return jsonify({'error': 'Dati di spedizione incompleti.'}), 400

            # Calcola il preventivo di spedizione
            shipping_result, error = calculate_shipping(peso, length, width, height, shipper_postal, shipper_address, receiver_postal, receiver_address)

            if error:
                return jsonify({'error': 'Errore nella richiesta di spedizione: ' + error}), 500

            if not shipping_result:
                return jsonify({'error': 'Nessun risultato di spedizione disponibile.'}), 500

            # Prepara la risposta via email
            shipping_details = f"""
            Servizio: {shipping_result[0]['serviceName']}
            Prezzo: {shipping_result[0]['price']} {shipping_result[0]['priceCurrency']}
            """

            # Invia la risposta al mittente
            email_processor.send_response(sender, shipping_details)

        except Exception as e:
            print(f"Errore durante l'elaborazione del risultato AI: {str(e)}")
            email_processor.send_response(sender, "Errore durante l'elaborazione della tua richiesta. Riprova più tardi.")

    def on_error(error):
        print(f"Errore AI: {error}")
        email_processor.send_response(sender, "Errore durante l'elaborazione della tua richiesta. Riprova più tardi.")

    # Collegare i callback di completamento o errore
    process_thread.callback = on_complete
    process_thread.start()

    return jsonify({'message': 'Email in elaborazione, invieremo una risposta una volta completato.'})


# Periodic email checking function
def periodic_email_check():
    while True:
        print("Checking for new emails...")
        sender, email_content = email_processor.check_email()

        if email_content:
            print(f"New email received from {sender}. Processing...")

            # Inizializza il thread di AI per elaborare il testo ricevuto
            ai_prompt = ProcessTextAI.generate_ai_prompt_for_shipping_data(email_content)
            process_thread = ProcessTextAI(text=ai_prompt, language="Italian")

            def on_complete(result):
                email_processor.send_response(sender, result)

            def on_error(error):
                print(f"Error during email processing: {error}")

            # Set callbacks
            process_thread.callback = on_complete
            process_thread.start()

        time.sleep(5)


# Avvia il thread per il controllo periodico delle email
email_check_thread = Thread(target=periodic_email_check)
email_check_thread.daemon = True  # Il thread si chiude quando l'app Flask viene terminata
email_check_thread.start()

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5050, debug=True)