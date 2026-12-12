import re

from rest_framework import serializers

INVALID_PHONE = "Невалиден телефонен номер. Въведете български номер, напр. 0888 123 456."
FOREIGN_PHONE = "Приемаме само български телефонни номера (+359 или започващи с 0)."

# Bulgarian mobile networks: 087, 088, 089, 098, 099. These numbers always have 9 digits after +359.
MOBILE_PREFIXES = ("87", "88", "89", "98", "99")


def normalize_phone(raw):
    """Normalise a phone number to E.164-like form, assuming Bulgaria for local numbers.

    "0888 123 456" -> "+359888123456", "00359888..." -> "+359888...".
    """
    if not raw:
        return ""
    raw = raw.strip()
    plus = raw.startswith("+")
    digits = re.sub(r"\D", "", raw)
    if plus:
        return f"+{digits}"
    if digits.startswith("00"):
        return f"+{digits[2:]}"
    if digits.startswith("359"):
        return f"+{digits}"
    if digits.startswith("0"):
        return f"+359{digits[1:]}"
    return f"+{digits}" if digits else ""


def phone_problem(raw):
    """Why `raw` is not a Bulgarian phone number the salon can call, or None when it is.

    Mobile numbers (087/088/089/098/099) must have exactly 10 digits with the leading 0, Sofia
    (02) 9, other landlines 9 or 10. Foreign numbers are not accepted.
    """
    raw = (raw or "").strip()
    if re.search(r"[^\d\s+()\-./]", raw) or raw.count("+") > 1 or ("+" in raw and not raw.startswith("+")):
        return INVALID_PHONE
    digits = re.sub(r"\D", "", raw)
    if raw.startswith("+") or digits.startswith("00"):
        international = digits[2:] if digits.startswith("00") else digits
        if not international.startswith("359"):
            return FOREIGN_PHONE
        national = international[3:]
    elif digits.startswith("359") and len(digits) > 10:
        national = digits[3:]
    elif digits.startswith("0"):
        national = digits[1:]
    else:
        return INVALID_PHONE
    if not national or national[0] == "0":
        return INVALID_PHONE
    if national.startswith(MOBILE_PREFIXES):
        ok = len(national) == 9
    elif national.startswith("2"):
        ok = len(national) == 8
    else:
        ok = len(national) in (8, 9)
    return None if ok else INVALID_PHONE


def clean_phone(raw):
    """The number as stored (+359...) or ValueError with a message for the person who typed it."""
    problem = phone_problem(raw)
    if problem:
        raise ValueError(problem)
    return "+359" + _national(raw)


def _national(raw):
    digits = re.sub(r"\D", "", raw)
    if digits.startswith("00359"):
        return digits[5:]
    if digits.startswith("359") and (raw.strip().startswith("+") or len(digits) > 10):
        return digits[3:]
    return digits[1:]


class PhoneField(serializers.CharField):
    """A Bulgarian phone number, checked and returned as +359..."""

    def __init__(self, **kwargs):
        kwargs.setdefault("max_length", 32)
        super().__init__(**kwargs)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        try:
            return clean_phone(value)
        except ValueError as e:
            raise serializers.ValidationError(str(e)) from e
