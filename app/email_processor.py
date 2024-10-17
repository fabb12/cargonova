import os
import pickle
import imaplib
import email
import logging
from googleapiclient.discovery import build
from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request
from base64 import urlsafe_b64encode
from email.mime.text import MIMEText
from .process_ai import ProcessTextAI  # Importa la classe di elaborazione AI

# Gmail API scope
SCOPES = ['https://mail.google.com/']

class EmailProcessor:
    def __init__(self, imap_server, email_account, email_password):
        self.imap_server = imap_server
        self.email_account = email_account
        self.email_password = email_password
        self.service = self.gmail_authenticate()  # Autentica con l'API Gmail
        logging.basicConfig(filename='email_processor.log', level=logging.INFO, format='%(asctime)s - %(message)s')

    def gmail_authenticate(self):
        """Autenticazione e creazione del servizio Gmail API"""
        creds = None
        try:
            if os.path.exists('token.pickle'):
                with open('token.pickle', 'rb') as token:
                    creds = pickle.load(token)

            # Se non ci sono credenziali o sono scadute, effettua il login
            if not creds or not creds.valid:
                if creds and creds.expired and creds.refresh_token:
                    creds.refresh(Request())
                else:
                    flow = InstalledAppFlow.from_client_secrets_file('credentials.json', SCOPES)
                    creds = flow.run_local_server(port=0)  # Questo avvia il flusso di autenticazione OAuth2
                # Salva il token per le sessioni future
                with open('token.pickle', 'wb') as token:
                    pickle.dump(creds, token)

            logging.info("Autenticazione Gmail riuscita.")
            return build('gmail', 'v1', credentials=creds)
        except Exception as e:
            logging.error(f"Errore durante l'autenticazione: {str(e)}")
            raise e

    def check_email(self):
        """Controlla la casella email per nuovi messaggi."""
        try:
            mail = imaplib.IMAP4_SSL(self.imap_server)
            mail.login(self.email_account, self.email_password)
            mail.select("inbox")

            # Cerca email non lette
            status, messages = mail.search(None, 'UNSEEN')
            email_ids = messages[0].split()

            if not email_ids:
                return None, None

            # Prendi l'ultima email non letta
            latest_email_id = email_ids[-1]
            status, msg_data = mail.fetch(latest_email_id, "(RFC822)")
            raw_email = msg_data[0][1]

            msg = email.message_from_bytes(raw_email)
            sender = email.utils.parseaddr(msg["From"])[1]

            # Estrai il corpo dell'email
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
        """Invia una risposta al mittente tramite Gmail API."""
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
        """Crea un messaggio email MIME."""
        message = MIMEText(message_text)
        message['to'] = to
        message['from'] = sender
        message['subject'] = subject
        raw = urlsafe_b64encode(message.as_bytes()).decode()
        return {'raw': raw}

    def send_message(self, message):
        """Invia un'email utilizzando il servizio Gmail API."""
        try:
            sent_message = self.service.users().messages().send(userId="me", body=message).execute()
            logging.info(f"Messaggio inviato con ID: {sent_message['id']}")
            return sent_message
        except Exception as error:
            logging.error(f"Errore durante l'invio del messaggio: {error}")
            raise error

    def process_and_respond(self, sender, email_content):
        """Esegue l'elaborazione del contenuto dell'email e invia una risposta."""
        def ai_callback(result):
            """Callback chiamato quando l'elaborazione AI è completata."""
            logging.info(f"Risultato dell'elaborazione AI: {result}")
            self.send_response(sender, result)

        # Crea un'istanza del thread di elaborazione AI
        logging.info(f"Avvio dell'elaborazione AI per il mittente {sender}")
        ai_thread = ProcessTextAI(text=email_content, callback=ai_callback)
        ai_thread.start()
