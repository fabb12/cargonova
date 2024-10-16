import logging
import threading
import anthropic
from app import app

# Estrai la chiave API di Claude 3.5 (Anthropic) dal file di configurazione
antrophic_key = app.config.get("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")
model_3_5_sonnet = "claude-3-5-sonnet-20240620"

# Classe per gestire l'elaborazione asincrona del testo con AI
class ProcessTextAI(threading.Thread):
    def __init__(self, text, language="English", callback=None):
        threading.Thread.__init__(self)
        self.text = text
        self.language = language
        self.callback = callback
        self.result = None

    def run(self):
        try:
            self.result, input_tokens, output_tokens = self.compute_text(self.text)
            if self.callback:
                self.callback(self.result)
            logging.info(f"Token di input utilizzati: {input_tokens}")
            logging.info(f"Token di output utilizzati: {output_tokens}")
        except Exception as e:
            logging.error(f"Errore durante la computazione del testo: {e}")

    # Prompt per estrarre i dati di spedizione dalla mail
    @staticmethod
    def generate_ai_prompt_for_shipping_data(email_content):
        return f"""
        You are an expert shipping assistant. Extract the following shipping details from the provided email content:
        1. Package weight in KG
        2. Package dimensions in CM (length, width, height)
        3. Shipper's postal code and address
        4. Receiver's postal code and address

        Email Content:
        {email_content}

        Format the output as a JSON object like this:
        {{
            "weight": "value",
            "dimensions": {{
                "length": "value",
                "width": "value",
                "height": "value"
            }},
            "shipper": {{
                "postalCode": "value",
                "address": "value"
            }},
            "receiver": {{
                "postalCode": "value",
                "address": "value"
            }}
        }}

        Only extract the data if available, otherwise leave the field empty.
        """

    def compute_text(self, text):
        client = anthropic.Anthropic(api_key=antrophic_key)
        message = client.messages.create(
            model=model_3_5_sonnet,
            max_tokens=8192,
            temperature=0.7,
            system=(
                f"You are an expert in text transcription and formatting. Your task is to process the following "
                f"transcribed text from an email. Format the text correctly, fix punctuation, and remove any "
                f"fillers or unclear words, ensuring the meaning is preserved. The final result should be in {self.language}, "
                f"divided into clear paragraphs where appropriate. Do not add any additional text or commentary, return only the formatted text."
            ),
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "text",
                            "text": f"{text}\n\nAssistant:"
                        }
                    ]
                }
            ]
        )

        # Estrai il testo risultante e i token utilizzati
        testo_resultante = message.content[0].text
        input_tokens = message.usage.input_tokens
        output_tokens = message.usage.output_tokens

        return testo_resultante, input_tokens, output_tokens
