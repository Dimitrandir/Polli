from django.test import SimpleTestCase

from .phone import FOREIGN_PHONE, INVALID_PHONE, clean_phone, normalize_phone, phone_problem


class NormalizePhoneTests(SimpleTestCase):
    def test_bulgarian_formats(self):
        for raw in ["0888 123 456", "0888-123-456", "+359 888 123 456", "00359888123456", "359888123456"]:
            self.assertEqual(normalize_phone(raw), "+359888123456", raw)

    def test_foreign_number_keeps_country_code(self):
        self.assertEqual(normalize_phone("+44 20 7946 0958"), "+442079460958")

    def test_empty(self):
        self.assertEqual(normalize_phone(""), "")


class PhoneCheckTests(SimpleTestCase):
    """Only Bulgarian numbers the salon can call back: a mistyped digit is caught at booking time."""

    def test_valid_numbers(self):
        cases = {
            "0888 123 456": "+359888123456",
            "0888-123-456": "+359888123456",
            "(0888) 123 456": "+359888123456",
            "+359 888 123 456": "+359888123456",
            "00359888123456": "+359888123456",
            "359888123456": "+359888123456",
            "0899123456": "+359899123456",
            "02 123 4567": "+35921234567",
            "032 123 456": "+35932123456",
            "0700 12 345": "+35970012345",
        }
        for raw, stored in cases.items():
            self.assertIsNone(phone_problem(raw), raw)
            self.assertEqual(clean_phone(raw), stored, raw)

    def test_mobile_with_a_digit_too_many_or_too_few(self):
        for raw in ["0888 123 4567", "0888 12345", "+359 888 1234567", "+359 88 123 456"]:
            self.assertEqual(phone_problem(raw), INVALID_PHONE, raw)

    def test_landline_lengths(self):
        self.assertEqual(phone_problem("02 123 456"), INVALID_PHONE)
        self.assertEqual(phone_problem("032 12 345"), INVALID_PHONE)

    def test_garbage_and_missing_leading_zero(self):
        for raw in ["", "abc", "0888 12 34 5a", "888123456", "0+888123456"]:
            self.assertEqual(phone_problem(raw), INVALID_PHONE, raw)

    def test_foreign_numbers_are_refused(self):
        for raw in ["+44 20 7946 0958", "0049 151 2345 6789", "+1 212 555 0100"]:
            self.assertEqual(phone_problem(raw), FOREIGN_PHONE, raw)
