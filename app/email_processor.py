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

    def process_and_respond(self, sender, email_content):
        """Esegue il processo di elaborazione AI e invia la risposta."""

        def ai_callback(result):
            logging.info(f"Risultato dell'elaborazione AI: {result}")

            # Creazione della risposta personalizzata
            response_message = f"""
            Gentile {sender},

            Grazie per la tua richiesta. Ecco il riassunto dell'elaborazione:

            {result}

            Se hai ulteriori domande, non esitare a contattarci.

            Cordiali saluti,
            Cargonova - Innovation Shipping
            """

            # Invia la risposta via email
            self.send_response(sender, response_message)

        logging.info(f"Avvio dell'elaborazione AI per il mittente {sender}")

        # Creiamo un'istanza di ProcessTextAI per elaborare il contenuto dell'email ricevuta
        ai_thread = ProcessTextAI(text=email_content, callback=ai_callback)
        ai_thread.start()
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
