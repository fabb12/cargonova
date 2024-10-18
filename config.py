import os

class Config:
    DCSA_API_URL = os.getenv("DCSA_API_URL", "https://ovhweportalapim.azure-api.net/dpo/trackandtrace/v2.2/events")
    MSC_API_URL = os.getenv("MSC_API_URL", "https://ovhweportalapim.azure-api.net/dpo/ovconnectsch/routes/v1/sailingRoutes")
    ANTHROPIC_API_KEY = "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"
