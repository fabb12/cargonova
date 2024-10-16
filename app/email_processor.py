import imaplib
import email
import logging
from mailersend import emails  # Importa MailerSend per inviare email
from .process_ai import ProcessTextAI  # Importa la classe di elaborazione AI

# Carica le variabili d'ambiente
MAILERSEND_API_KEY="mlsn.5ddfc2318b997282b5ce607ceba97971f46aff35fa5f994bc785df29f3f265f0"


# Classe che gestisce le email
class EmailProcessor:
    def __init__(self, imap_server, email_account, email_password):
        self.imap_server = imap_server
        self.email_account = email_account
        self.email_password = email_password
        logging.basicConfig(filename='email_processor.log', level=logging.INFO, format='%(asctime)s - %(message)s')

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
        """Invia una risposta al mittente con il riassunto dell'offerta e i link per accettare o rifiutare utilizzando MailerSend."""
        try:
            mailer = emails.NewEmail(MAILERSEND_API_KEY)

            mail_body = {}

            mail_from = {
                "name": "Cargonova Support",
                "email": self.email_account,  # Il tuo indirizzo email configurato su MailerSend
            }

            recipients = [
                {
                    "name": "Cliente",
                    "email": recipient_email,
                }
            ]

            reply_to = {
                "name": "Cargonova Support",
                "email": self.email_account,
            }

            # Link per accettare o rifiutare l'offerta
            accept_link = f"https://cargonova.onrender.com/response?status=accepted&email={recipient_email}"
            reject_link = f"https://cargonova.onrender.com/response?status=rejected&email={recipient_email}"

            # Corpo dell'email
            html_content = f"""
            <p>Riassunto dell'offerta:</p><p>{response_message}</p>
            <p>Accetti l'offerta per procedere?</p>
            <p><a href="{accept_link}">Accetta</a> | <a href="{reject_link}">Rifiuta</a></p>
            """

            # Configurazione del corpo dell'email
            mailer.set_mail_from(mail_from, mail_body)
            mailer.set_mail_to(recipients, mail_body)
            mailer.set_subject("Riassunto dell'Offerta - Conferma Richiesta", mail_body)
            mailer.set_html_content(html_content, mail_body)
            mailer.set_reply_to(reply_to, mail_body)

            # Invio dell'email
            mailer.send(mail_body)
            logging.info(f"Email inviata a {recipient_email} tramite MailerSend")

        except Exception as e:
            logging.error(f"Errore durante l'invio dell'email tramite MailerSend: {str(e)}")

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
