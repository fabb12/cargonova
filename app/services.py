from flask import render_template, request, jsonify
import requests
from app import app
import logging

# Configurazione delle API (puoi spostarle nel file config.py)
DCSA_API_URL = app.config.get("DCSA_API_URL")
MSC_API_URL = app.config.get("MSC_API_URL")

class ShipmentTracker:
    def track(self):
        carrier_booking_ref = request.form.get('carrierBookingReference').strip() or None
        transport_doc_ref = request.form.get('transportDocumentReference').strip() or None
        equipment_ref = request.form.get('equipmentReference').strip() or None

        # Validazione: deve essere presente uno e uno solo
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
            response.raise_for_status()  # Gestione di errori HTTP
            data = response.json()
            return render_template('results.html', data=data)
        except requests.exceptions.HTTPError as http_err:
            return render_template('error.html', error="Errore HTTP", details=str(http_err))
        except Exception as e:
            return render_template('error.html', error="Errore di connessione all'API", details=str(e))

class RouteFinder:
    def find_routes(self):
        from_port = request.form.get('fromPortUNCode').strip()
        to_port = request.form.get('toPortUNCode').strip()
        from_date = request.form.get('fromDate').strip()
        to_date = request.form.get('toDate').strip()
        include_live_port_calls = request.form.get('isIncludeLivePortCall', 'false')

        # Validazione dei parametri obbligatori
        if not (from_port and to_port and from_date and to_date):
            return render_template('error.html', error="Tutti i campi sono obbligatori per la ricerca delle rotte.")

        # Parametri per la query
        params = {
            'fromPortUNCode': from_port,
            'toPortUNCode': to_port,
            'fromDate': from_date,
            'toDate': to_date,
            'isIncludeLivePortCall': include_live_port_calls,
            'datesRelated': 'POL'  # 'POD' se necessario
        }

        try:
            response = requests.get(MSC_API_URL, params=params)
            response.raise_for_status()
            data = response.json()
            return render_template('routes.html', data=data)
        except requests.exceptions.HTTPError as http_err:
            return render_template('error.html', error="Errore HTTP", details=str(http_err))
        except Exception as e:
            return render_template('error.html', error="Errore di connessione all'API", details=str(e))

class MSCOfferHandler:
    def get_offer(self):
        offer_reference = request.form.get('offerReference').strip()
        rate_holder_code = request.form.get('rateHolderCode').strip()
        reason = request.form.get('reason').strip()

        # Validazione dei parametri obbligatori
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
            response.raise_for_status()
            data = response.json()
            return render_template('msc_offer_results.html', data=data)
        except requests.exceptions.HTTPError as http_err:
            return render_template('error.html', error="Errore HTTP", details=str(http_err))
        except Exception as e:
            return render_template('error.html', error="Errore di connessione all'API", details=str(e))

class ReportGenerator:
    def generate_report(self):
        report_date = request.form.get('reportDate').strip()

        # Validazione del campo obbligatorio
        if not report_date:
            return render_template('error.html', error="Il campo data è obbligatorio per ottenere il report MSC.")

        # URL dell'API di reporting MSC
        REPORT_API_URL = f"https://ovhweportalapim.azure-api.net/dpo/ovconnectstatistics/v1/report/{report_date}"

        try:
            response = requests.get(REPORT_API_URL)
            response.raise_for_status()
            data = response.json().get('data', [])
            return render_template('msc_report_results.html', data=data)
        except requests.exceptions.HTTPError as http_err:
            return render_template('error.html', error="Errore HTTP", details=str(http_err))
        except Exception as e:
            return render_template('error.html', error="Errore di connessione all'API", details=str(e))

class ShippingRequestHandler:
    def handle_request(self):
        # Raccogliere i dati dal form
        peso = request.form.get('peso')
        length = request.form.get('length')
        width = request.form.get('width')
        height = request.form.get('height')
        shipper_postal = request.form.get('shipper_postal')
        shipper_address = request.form.get('shipper_address')
        receiver_postal = request.form.get('receiver_postal')
        receiver_address = request.form.get('receiver_address')

        # Verifica se tutti i campi obbligatori sono presenti
        if not (peso and length and width and height and shipper_postal and shipper_address and receiver_postal and receiver_address):
            return render_template('error.html', error="Tutti i campi sono obbligatori per la richiesta di spedizione.")

        # Controlla se i valori numerici sono validi
        try:
            peso = float(peso)
            length = float(length)
            width = float(width)
            height = float(height)
        except ValueError:
            return render_template('error.html', error="Peso, lunghezza, larghezza e altezza devono essere numeri validi.")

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
            "Authorization": "Bearer eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJwcm9maWxlIjpudWxsLCJwbGF0Zm9ybSI6MSwibmFtZSI6IiIsImlzcyI6InNlYXJhdGVzLmNvbSIsImlhdCI6MTcyOTI3MTE1NSwiZXhwIjoxNzI5MzA3MTU1LCJ0b2tlbiI6bnVsbH0.9nWu7mm2Gmxb-iazpNDlZmHMnof_aqbr04i62iu5aDc",
            'Content-Type': 'application/json'
        }

        try:
            # Invio della richiesta all'API SeaRates
            response = requests.post(url, json={"query": query}, headers=headers)

            # Log dettagliato della risposta per il debug
            logging.info(f"Response Status: {response.status_code}")
            logging.info(f"Response Text: {response.text}")

            # Verifica se la risposta è stata ricevuta correttamente
            if response.status_code == 200:
                data = response.json().get('data', {}).get('calculateRates', [])
                logging.info(f"Dati della risposta API: {data}")  # Log dei dati API

                # Se non ci sono dati, inserisci dati fittizi
                if not data:
                    logging.warning("Nessun risultato dalla richiesta di spedizione. Inserisco dati fittizi.")
                    data = [{
                        'serviceName': 'DHL Express (Fittizio)',
                        'price': 99.99,
                        'priceCurrency': 'USD',
                        'serviceCode': 'EXPRESS_FITTIZIO'
                    }]

                return render_template('shipping_quotes.html', quotes=data)
            else:
                return render_template('error.html', error="Errore nella risposta dell'API SeaRates", details=response.text)

        except requests.exceptions.RequestException as e:
            logging.error(f"Errore durante la richiesta HTTP: {str(e)}")
            return render_template('error.html', error="Errore durante la richiesta all'API", details=str(e))

class OfferAcceptanceHandler:
    def accept_offer(self):
        """Endpoint per accettare l'offerta."""
        email = request.args.get('email')
        estimated_weight = request.args.get('weight')
        destination_city = request.args.get('destination')

        if email and estimated_weight and destination_city:
            # Gestisci l'accettazione dell'offerta qui, ad esempio salvando nel database o inviando email di conferma
            logging.info(f"L'offerta è stata accettata dall'utente con email: {email}, peso stimato: {estimated_weight}kg, destinazione: {destination_city}")

            # Renderizza la pagina di accettazione dell'offerta con i dettagli dell'utente
            return render_template('response_email_page.html', sender_email=email, estimated_weight=estimated_weight, destination_city=destination_city)
        else:
            logging.error("Email, peso o destinazione non forniti nella richiesta.")
            return render_template('error.html', error="Errore nell'accettazione dell'offerta: email, peso o destinazione non forniti.")

@app.route('/track', methods=['POST'])
def track():
    return ShipmentTracker().track()

@app.route('/routes', methods=['POST'])
def routes():
    return RouteFinder().find_routes()

@app.route('/mscOffer', methods=['POST'])
def msc_offer():
    return MSCOfferHandler().get_offer()

@app.route('/mscReport', methods=['POST'])
def msc_report():
    return ReportGenerator().generate_report()

@app.route('/shipping_request', methods=['POST'])
def shipping_request():
    return ShippingRequestHandler().handle_request()

@app.route('/accept_offer')
def accept_offer():
    return OfferAcceptanceHandler().accept_offer()