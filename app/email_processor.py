import os
import imaplib
import email
import logging
from googleapiclient.discovery import build
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request
from base64 import urlsafe_b64encode
from email.mime.text import MIMEText
from .process_ai import ProcessTextAI  # Nessun ciclo qui!
import json
SCOPES = ['https://www.googleapis.com/auth/gmail.send']


class EmailProcessor:
    def __init__(self, imap_server, email_account, email_password, creds_file='credentials.json',
                 token_file='token.json'):
        self.imap_server = imap_server
        self.email_account = email_account
        self.email_password = email_password
        self.creds_file = creds_file
        self.token_file = token_file
        self.service = self.gmail_authenticate()  # Autentica con l'API Gmail
        logging.basicConfig(filename='email_processor.log', level=logging.INFO, format='%(asctime)s - %(message)s')

    def gmail_authenticate(self):
        """Autentica tramite OAuth 2.0 con il file token.json o esegui il flusso OAuth se il token è scaduto."""
        creds = None
        if os.path.exists(self.token_file):
            creds = Credentials.from_authorized_user_file(self.token_file, SCOPES)

        # Se non ci sono credenziali o sono scadute, avvia il flusso OAuth 2.0
        if not creds or not creds.valid:
            if creds and creds.expired and creds.refresh_token:
                creds.refresh(Request())
            else:
                # Avvia il flusso OAuth utilizzando una porta fissa (es. 8080)
                flow = InstalledAppFlow.from_client_secrets_file(self.creds_file, SCOPES)
                creds = flow.run_local_server(port=8080)  # Porta fissa specificata

            # Salva le credenziali per futuri utilizzi
            with open(self.token_file, 'w') as token:
                token.write(creds.to_json())

        logging.info("Autenticazione Gmail riuscita tramite OAuth 2.0.")
        return build('gmail', 'v1', credentials=creds)

    def check_email(self):
        """Controlla la casella email tramite IMAP."""
        try:
            mail = imaplib.IMAP4_SSL(self.imap_server)
            mail.login(self.email_account, self.email_password)
            mail.select("inbox")

            status, messages = mail.search(None, 'UNSEEN')
            email_ids = messages[0].split()

            if not email_ids:
                return None, None

            latest_email_id = email_ids[-1]
            status, msg_data = mail.fetch(latest_email_id, "(RFC822)")
            raw_email = msg_data[0][1]

            msg = email.message_from_bytes(raw_email)
            sender = email.utils.parseaddr(msg["From"])[1]

            if msg.is_multipart():
                for part in msg.walk():
                    if part.get_content_type() == "text/plain":
                        body = part.get_payload(decode=True).decode()
                        break
            else:
                body = msg.get_payload(decode=True).decode()

            return sender, body

        except Exception as e:
            logging.error(f"Errore durante il controllo della posta: {str(e)}")
            return None, None

    def send_response(self, recipient_email, response_message):
        """Invia una risposta email."""
        try:
            message = self.create_message(
                sender=self.email_account,
                to=recipient_email,
                subject="Riassunto dell'Offerta - Conferma Richiesta",
                message_text=response_message
            )
            self.send_message(message)
            logging.info(f"Email inviata a {recipient_email} tramite Gmail API")
        except Exception as e:
            logging.error(f"Errore durante l'invio dell'email tramite Gmail API: {str(e)}")

    def create_message(self, sender, to, subject, message_text):
        """Crea un messaggio MIME e lo codifica in base64 per l'API Gmail."""
        message = MIMEText(message_text)
        message['to'] = to
        message['from'] = sender
        message['subject'] = subject
        raw = urlsafe_b64encode(message.as_bytes()).decode()
        return {'raw': raw}

    def send_message(self, message):
        """Invia il messaggio tramite Gmail API."""
        try:
            sent_message = self.service.users().messages().send(userId="me", body=message).execute()
            logging.info(f"Messaggio inviato con ID: {sent_message['id']}")
            return sent_message
        except Exception as error:
            logging.error(f"Errore durante l'invio del messaggio: {error}")
            raise error

    def process_and_respond(self, sender, email_content, result_from):
        """Esegue il processo di elaborazione AI e invia una risposta con formattazione HTML, un riassunto dettagliato dei dati e il risultato dell'elaborazione AI."""

        def ai_callback(result):
            logging.info(f"Risultato dell'elaborazione AI: {result}")

            # Verifica e log del risultato prima di tentare il parsing JSON
            if not result:
                logging.error("Risultato AI vuoto o nullo.")
                extracted_data_summary = "<p>Errore: il risultato dell'elaborazione è vuoto.</p>"
            else:
                try:
                    # Usa 'result_from' per il parsing JSON
                    extracted_data = json.loads(
                        result_from)  # Se 'result_from' è una stringa JSON, la convertiamo in un dizionario

                    # Estrai i dati per il riassunto
                    peso = extracted_data.get('weight', 'N/A')
                    dimensions = extracted_data.get('dimensions', {})
                    length = dimensions.get('length', 'N/A')
                    width = dimensions.get('width', 'N/A')
                    height = dimensions.get('height', 'N/A')
                    shipper_postal = extracted_data.get('shipper', {}).get('postalCode', 'N/A')
                    shipper_address = extracted_data.get('shipper', {}).get('address', 'N/A')
                    receiver_postal = extracted_data.get('receiver', {}).get('postalCode', 'N/A')
                    receiver_address = extracted_data.get('receiver', {}).get('address', 'N/A')

                    # Creazione del riassunto con i dati estratti
                    extracted_data_summary = f"""
                    <ul>
                        <li><strong>Peso:</strong> {peso} kg</li>
                        <li><strong>Dimensioni:</strong> {length} x {width} x {height} cm</li>
                        <li><strong>Indirizzo del mittente:</strong> {shipper_address}, CAP: {shipper_postal}</li>
                        <li><strong>Indirizzo del destinatario:</strong> {receiver_address}, CAP: {receiver_postal}</li>
                    </ul>
                    """

                except json.JSONDecodeError as e:
                    logging.error(f"Errore nel parsing dei dati JSON: {str(e)}")
                    extracted_data_summary = f"<p>Errore nell'elaborazione dei dati: il formato JSON è invalido.</p>"
                except Exception as e:
                    logging.error(f"Errore inatteso nell'elaborazione dei dati: {str(e)}")
                    extracted_data_summary = f"<p>Errore inatteso: {str(e)}</p>"

            # Link o pulsante per accettare l'offerta
            accept_offer_link = f"""
            <p>
                <a href="https://cargonova.onrender.com/" 
                   style="background-color: #4CAF50; color: white; padding: 10px 20px; text-align: center; text-decoration: none; display: inline-block; font-size: 16px; border-radius: 5px;">
                   Accetta Offerta
                </a>
            </p>
            """

            # Aggiunta del risultato completo dell'elaborazione
            result_content = f"""
            <h3>Risultato dell'elaborazione della tua richiesta di spedizione:</h3>
            <pre>{result}</pre>
            """

            # Creazione della risposta HTML con formattazione
            response_message = f"""
            <html>
            <body>
                <p>Gentile {sender},</p>

                <p>Grazie per la tua richiesta. Ecco il riassunto dei dati elaborati:</p>

                {extracted_data_summary}

                <p>Se desideri accettare l'offerta, clicca sul pulsante qui sotto:</p>

                {accept_offer_link}

                {result_content}

                <p>Se hai ulteriori domande, non esitare a contattarci.</p>

                <p>Cordiali saluti,</p>
                <p><strong>Cargonova - Innovation Shipping</strong></p>
            </body>
            </html>
            """

            # Invia la risposta via email
            self.send_response(sender, response_message, html=True)

        logging.info(f"Avvio dell'elaborazione AI per il mittente {sender}")

        # Creiamo un'istanza di ProcessTextAI per elaborare il contenuto dell'email ricevuta
        ai_thread = ProcessTextAI(text=email_content, callback=ai_callback)
        ai_thread.start()

    def send_response(self, recipient_email, response_message, html=False):
        """Invia una risposta email. Il parametro html permette di inviare email HTML."""
        try:
            if html:
                message = self.create_html_message(
                    sender=self.email_account,
                    to=recipient_email,
                    subject="Riassunto dell'Offerta - Conferma Richiesta",
                    message_html=response_message
                )
            else:
                message = self.create_message(
                    sender=self.email_account,
                    to=recipient_email,
                    subject="Riassunto dell'Offerta - Conferma Richiesta",
                    message_text=response_message
                )
            self.send_message(message)
            logging.info(f"Email inviata a {recipient_email} tramite Gmail API")
        except Exception as e:
            logging.error(f"Errore durante l'invio dell'email tramite Gmail API: {str(e)}")

    def create_html_message(self, sender, to, subject, message_html):
        """Crea un messaggio MIME HTML e lo codifica in base64 per l'API Gmail."""
        message = MIMEText(message_html, 'html')
        message['to'] = to
        message['from'] = sender
        message['subject'] = subject
        raw = urlsafe_b64encode(message.as_bytes()).decode()
        return {'raw': raw}
"""
# Aggiungi una funzione main per testare sia la lettura che l'invio dell'email
def main():
    email_processor = EmailProcessor(
        imap_server="imap.gmail.com",
        email_account="cargonova2024@gmail.com",
        email_password="rpws nxbx zwsd kunm"  # Usa la password per app
    )

    # ---- Test di Lettura Email ----
    print("Eseguo il test di lettura email...")
    sender, email_body = email_processor.check_email()
    if sender and email_body:
        print(f"Nuova email da: {sender}")
        print(f"Contenuto: {email_body}")
    else:
        print("Nessuna nuova email trovata o errore nella lettura delle email.")

    # ---- Test di Invio Email ----
    print("Eseguo il test di invio email...")
    subject = "Test di invio email tramite API Gmail"
    body = "Questo è un test per verificare l'invio di email tramite API Gmail utilizzando OAuth 2.0."
    recipient_email = "chatgpt6644@gmail.com"  # Inserisci qui un'email valida per il test

    # Creazione del messaggio
    message = email_processor.create_message(
        sender="cargonova2024@gmail.com",
        to=recipient_email,
        subject=subject,
        message_text=body
    )

    # Invio del messaggio
    try:
        email_processor.send_message(message)
        print(f"Email inviata con successo a {recipient_email}")
    except Exception as e:
        print(f"Errore durante l'invio dell'email: {str(e)}")


if __name__ == "__main__":
    main()
    """
