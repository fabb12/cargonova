import re

def is_valid_email(email):
    """
    Validate the email address using a regular expression.
    
    :param email: str - The email address to validate.
    :return: bool - True if the email is valid, False otherwise.
    """
    email_regex = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
    return re.match(email_regex, email) is not None

def is_valid_api_response(response, expected_keys):
    """
    Validate the API response to ensure it contains the expected keys.
    
    :param response: dict - The API response to validate.
    :param expected_keys: list - A list of keys expected to be in the response.
    :return: bool - True if the response contains all expected keys, False otherwise.
    """
    if not isinstance(response, dict):
        return False
    return all(key in response for key in expected_keys)

def is_valid_phone_number(phone_number):
    """
    Validate the phone number using a regular expression.
    
    :param phone_number: str - The phone number to validate.
    :return: bool - True if the phone number is valid, False otherwise.
    """
    phone_regex = r'^\+?1?\d{9,15}$'
    return re.match(phone_regex, phone_number) is not None

def is_valid_url(url):
    """
    Validate the URL using a regular expression.
    
    :param url: str - The URL to validate.
    :return: bool - True if the URL is valid, False otherwise.
    """
    url_regex = r'^(https?|ftp)://[^\s/$.?#].[^\s]*$'
    return re.match(url_regex, url) is not None