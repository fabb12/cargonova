import os

class Config:
    DCSA_API_URL = os.getenv("DCSA_API_URL", "https://ovhweportalapim.azure-api.net/dpo/trackandtrace/v2.2/events")
    MSC_API_URL = os.getenv("MSC_API_URL", "https://ovhweportalapim.azure-api.net/dpo/ovconnectsch/routes/v1/sailingRoutes")