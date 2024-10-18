from google_auth_oauthlib.flow import InstalledAppFlow
from google.oauth2.credentials import Credentials
from google.auth.transport.requests import Request
import os

# Scope per l'invio di email tramite API Gmail
SCOPES = ['https://www.googleapis.com/auth/gmail.send']


def main():
    # Controlla se esiste già un token salvato
    creds = None
    token_file = 'token.json'

    # Se esiste un token già salvato, caricalo
    if os.path.exists(token_file):
        creds = Credentials.from_authorized_user_file(token_file, SCOPES)

    # Se non ci sono credenziali o se il token è scaduto, avvia il flusso OAuth
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            # Avvia il flusso OAuth per generare un nuovo token
            flow = InstalledAppFlow.from_client_secrets_file('credentials.json', SCOPES)
            creds = flow.run_local_server(port=8080)

        # Salva il token per utilizzi futuri
        with open(token_file, 'w') as token:
            token.write(creds.to_json())

    print("Autenticazione avvenuta con successo e token salvato in token.json")


if __name__ == '__main__':
    main()
