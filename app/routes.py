from flask import render_template, request, jsonify
import requests
from app import app

# DCSA e MSC API URLs (opzionalmente puoi spostarli nel file config.py)
DCSA_API_URL = app.config.get("DCSA_API_URL")
MSC_API_URL = app.config.get("MSC_API_URL")

# Home page
@app.route('/')
def index():
    return render_template('index.html')

# Funzione di tracking per DCSA Track and Trace
@app.route('/track', methods=['POST'])
def track():
    carrier_booking_ref = request.form.get('carrierBookingReference').strip() or None
    transport_doc_ref = request.form.get('transportDocumentReference').strip() or None
    equipment_ref = request.form.get('equipmentReference').strip() or None

    # Parametri di query: deve essere presente uno e uno solo
    params = {}
    provided_params = [ref for ref in [carrier_booking_ref, transport_doc_ref, equipment_ref] if ref]

    if len(provided_params) != 1:
        return render_template('error.html', error="Devi fornire solo uno dei riferimenti richiesti.")

    if carrier_booking_ref:
        params['carrierBookingReference'] = carrier_booking_ref
    elif transport_doc_ref:
        params['transportDocumentReference'] = transport_doc_ref
    elif equipment_ref:
        params['equipmentReference'] = equipment_ref

    try:
        response = requests.get(DCSA_API_URL, params=params)
        if response.status_code == 200:
            data = response.json()
            return render_template('results.html', data=data)
        else:
            return render_template('error.html', error="Errore nella risposta dell'API DCSA", details=response.text)
    except Exception as e:
        return render_template('error.html', error="Errore di connessione all'API", details=str(e))

# Funzione per cercare le rotte di navigazione MSC Routing Sailings
@app.route('/routes', methods=['POST'])
def routes():
    from_port = request.form.get('fromPortUNCode').strip()
    to_port = request.form.get('toPortUNCode').strip()
    from_date = request.form.get('fromDate').strip()
    to_date = request.form.get('toDate').strip()
    include_live_port_calls = request.form.get('isIncludeLivePortCall', 'false')

    # Verifica che tutti i parametri obbligatori siano presenti
    if not (from_port and to_port and from_date and to_date):
        return render_template('error.html', error="Tutti i campi sono obbligatori per la ricerca delle rotte.")

    # Parametri per la query
    params = {
        'fromPortUNCode': from_port,
        'toPortUNCode': to_port,
        'fromDate': from_date,
        'toDate': to_date,
        'isIncludeLivePortCall': include_live_port_calls,
        'datesRelated': 'POL'  # Puoi cambiare a 'POD' se necessario
    }

    try:
        response = requests.get(MSC_API_URL, params=params)
        if response.status_code == 200:
            data = response.json()
            return render_template('routes.html', data=data)
        else:
            return render_template('error.html', error="Errore nella risposta dell'API MSC Routing Sailings", details=response.text)
    except Exception as e:
        return render_template('error.html', error="Errore di connessione all'API", details=str(e))

# Funzione per cercare le offerte MSC Rate Integration
@app.route('/mscOffer', methods=['POST'])
def msc_offer():
    offer_reference = request.form.get('offerReference').strip()
    rate_holder_code = request.form.get('rateHolderCode').strip()
    reason = request.form.get('reason').strip()

    # Verifica che tutti i parametri obbligatori siano presenti
    if not (offer_reference and rate_holder_code and reason):
        return render_template('error.html', error="Tutti i campi sono obbligatori per cercare le offerte MSC.")

    # Parametri per la query
    params = {
        'offerReference': offer_reference,
        'rateHolderCode': rate_holder_code,
        'reason': reason
    }

    try:
        response = requests.get("https://ovhweportalapim.azure-api.net/dpo/quooffer/v1/mscOffer", params=params)
        if response.status_code == 200:
            data = response.json()
            return render_template('msc_offer_results.html', data=data)
        else:
            return render_template('error.html', error="Errore nella risposta dell'API MSC Rate Integration", details=response.text)
    except Exception as e:
        return render_template('error.html', error="Errore di connessione all'API", details=str(e))

# Funzione per ottenere il report delle API MSC
@app.route('/mscReport', methods=['POST'])
def msc_report():
    report_date = request.form.get('reportDate').strip()

    # Verifica che il campo reportDate sia fornito
    if not report_date:
        return render_template('error.html', error="Il campo data è obbligatorio per ottenere il report MSC.")

    # URL dell'API di reporting MSC
    REPORT_API_URL = f"https://ovhweportalapim.azure-api.net/dpo/ovconnectstatistics/v1/report/{report_date}"

    try:
        response = requests.get(REPORT_API_URL)
        if response.status_code == 200:
            data = response.json().get('data', [])
            return render_template('msc_report_results.html', data=data)
        else:
            return render_template('error.html', error="Errore nella risposta dell'API MSC Reporting", details=response.text)
    except Exception as e:
        return render_template('error.html', error="Errore di connessione all'API", details=str(e))

# Route per visualizzare i codici di attività degli equipaggiamenti
@app.route('/equipment-activity-codes')
def equipment_activity_codes():
    api_url = "https://ovhweportalapim.azure-api.net/dpo/referential/v1/equipment-activity-codes"

    try:
        # Effettua la richiesta GET all'API
        response = requests.get(api_url)

        # Verifica che la richiesta sia stata completata con successo
        if response.status_code == 200:
            data = response.json()  # Ottieni il JSON della risposta
            return render_template('equipment_codes.html', data=data)
        else:
            return f"Errore nell'ottenere i dati dall'API. Status code: {response.status_code}", response.status_code
    except Exception as e:
        return f"Errore durante la connessione all'API: {str(e)}"

@app.route('/shipping_request', methods=['POST'])
def shipping_request():
    # Raccogliere i dati dal form (valori già preimpostati)
    peso = request.form.get('peso')
    length = request.form.get('length')
    width = request.form.get('width')
    height = request.form.get('height')
    shipper_postal = request.form.get('shipper_postal')
    shipper_address = request.form.get('shipper_address')
    receiver_postal = request.form.get('receiver_postal')
    receiver_address = request.form.get('receiver_address')

    # Dati per la richiesta API di SeaRates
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

    # Header con autorizzazione Bearer
    headers = {
        'Authorization': 'Bearer eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJwcm9maWxlIjpudWxsLCJwbGF0Zm9ybSI6MSwibmFtZSI6IiIsImlzcyI6InNlYXJhdGVzLmNvbSIsImlhdCI6MTcyODk5MjU0MiwiZXhwIjoxNzI5MDI4NTQyLCJ0b2tlbiI6bnVsbH0.0BOSZxJv84FxepQaOxAvOEFCQGuAxpPUnnUAndjHvKU',
        'Content-Type': 'application/json'
    }

    # Effettua la richiesta all'API SeaRates
    try:
        response = requests.post(url, json={"query": query}, headers=headers)
        if response.status_code == 200:
            data = response.json().get('data', {}).get('calculateRates', [])
            # Restituisce la pagina con i risultati delle tariffe
            return render_template('shipping_quotes.html', quotes=data)
        else:
            return render_template('error.html', error="Errore nella risposta dell'API SeaRates", details=response.text)
    except Exception as e:
        return render_template('error.html', error="Errore di connessione all'API", details=str(e))
