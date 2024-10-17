# This is a new file

import logging

# Configure logging
logging.basicConfig(level=logging.ERROR, format='%(asctime)s - %(levelname)s - %(message)s')

def api_call():
    try:
        # Simulate an API call
        response = simulate_api_call()
        return response
    except Exception as e:
        logging.error(f"An error occurred during the API call: {e}")
        return None

def simulate_api_call():
    # Simulate a successful API call
    return {"status": "success", "data": "Sample data"}

# Example usage
if __name__ == "__main__":
    result = api_call()
    if result:
        print("API call successful:", result)
    else:
        print("API call failed.")