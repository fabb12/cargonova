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

                    shipping_result, error = shipping_request(peso, length, width, height, shipper_postal, shipper_address, receiver_postal, receiver_address)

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
        time.sleep(120)  # Attendi 60 secondi prima di controllare di nuovo

# Inizia il thread per il controllo periodico delle email
email_check_thread = Thread(target=check_email_periodically)
email_check_thread.daemon = True  # Il thread si chiude quando l'app Flask viene terminata
email_check_thread.start()

