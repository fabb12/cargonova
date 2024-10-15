import unittest
from app import app


class FlaskTestCase(unittest.TestCase):

    # Test per la home page
    def test_index(self):
        tester = app.test_client(self)
        response = tester.get('/')
        self.assertEqual(response.status_code, 200)

    # Aggiungi altri test per verificare altre route...


if __name__ == '__main__':
    unittest.main()
