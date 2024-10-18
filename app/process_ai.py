import logging
import threading
import anthropic  # o qualunque libreria tu stia usando per l'AI
from app import app
ANTHROPIC_API_KEY = app.config.get("ANTHROPIC_API_KEY")

class ProcessTextAI(threading.Thread):
    def __init__(self, text, language="English", callback=None):
        threading.Thread.__init__(self)
        self.text = text
        self.language = language
        self.callback = callback
        self.result = None
        self.sender_name = None  # Salva il nome del mittente qui

    def run(self):
        try:
            self.result, input_tokens, output_tokens = self.compute_text(self.text)
            # Estrai il nome dal testo se è firmata la mail
            self.sender_name = self.extract_sender_name(self.text)
            if self.callback:
                self.callback(self.result, self.sender_name)  # Passa anche il nome del mittente
            logging.info(f"Token di input utilizzati: {input_tokens}")
            logging.info(f"Token di output utilizzati: {output_tokens}")
        except Exception as e:
            logging.error(f"Errore durante la computazione del testo: {e}")

    @staticmethod
    def extract_sender_name(text):
        """Estrai il nome del mittente se l'email è firmata."""
        # Aggiungi un semplice algoritmo per trovare una firma, es: alla fine del testo
        lines = text.splitlines()
        for line in reversed(lines):
            if line.strip() and len(line.split()) <= 3:  # Supponiamo che il nome sia una breve linea alla fine
                return line.strip()
        return "Cliente"

    @staticmethod
    def generate_ai_prompt_for_shipping_data(email_content):
        return f"""
        Extract the following shipping details from the provided email content as a JSON object:
        1. Package weight in KG. If exact weight is not provided but an object of comparison is given (e.g., "car", "laptop"), 
           use the average weight of the object type.
        2. Package dimensions in CM (length, width, height). 
           If exact dimensions are not provided but an object of comparison is given (e.g., "car", "laptop"), 
           use the average dimensions of the object type.
        3. Shipper's postal code and address. If the postal code is not specified but the city is provided, 
           infer the postal code based on the city name.
        4. Receiver's postal code and address. If the postal code is not specified but the city is provided, 
           infer the postal code based on the city name.

        Email Content:
        {email_content}

        Return only the following JSON object with no additional text:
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
        """

    def compute_text(self, text):
        client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
        message = client.messages.create(
            model="claude-3-5-sonnet-20240620",
            max_tokens=8192,
            temperature=0.7,
            system=(
                f"You are an expert in text transcription and formatting. Your task is to process the following "
                f"transcribed text from an email. Format the text correctly, fix punctuation, and remove any "
                f"fillers or unclear words, ensuring the meaning is preserved. The final result should be in {self.language}, "
                f"divided into clear paragraphs where appropriate. Do not add any additional text or commentary, return only the formatted text."
            ),
            messages=[{
                "role": "user",
                "content": [{"type": "text", "text": f"{text}\n\nAssistant:"}]
            }]
        )

        testo_resultante = message.content[0].text
        input_tokens = message.usage.input_tokens
        output_tokens = message.usage.output_tokens

        return testo_resultante, input_tokens, output_tokens
