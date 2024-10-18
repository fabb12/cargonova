from flask import Flask

# Inizializzazione dell'app Flask
app = Flask(__name__)

# Carica la configurazione
app.config.from_object('config.Config')

# Importa le route definite in routes.py
from app import routes
from app import services