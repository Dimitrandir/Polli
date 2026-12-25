"""A QR code for a visit the salon booked on the tablet.

The client scans it with their phone and gets a page for that one visit: they can add it to their
phone's calendar (no account needed) or attach it to their profile on the site by logging in, so the
salon doesn't have to type their email.

The code carries a signed, short-lived token for one booking. Anyone holding it can see the visit's
time and services (never the client's name, phone or notes) and, while it is valid, attach the visit
to their own account — so it is shown only on the salon's screen and expires soon.
"""

from datetime import UTC, timedelta
from urllib.parse import urlsplit

import segno
from django.conf import settings
from django.core import signing
from django.utils import timezone

from apps.clients.models import Client
from apps.salon.models import SalonInfo

from .history import record as log_event
from .models import Booking, BookingStatus

SALT = "bookings.visit-qr"
MAX_AGE = timedelta(hours=3)
# Attaching the visit to a profile opens the client's whole record, so that works only while the
# client is still at the desk.
LINK_MAX_AGE = timedelta(minutes=30)
LINKED_EVENT = "Свърза часа през QR кода с профил"
LINK_EXPIRED = "Кодът вече не може да се свърже с профил. Помолете салона да ви покаже нов."


class VisitLinkError(Exception):
    """The visit can't be attached to this account; the message is shown to the client."""


def _signer():
    # "~" instead of the usual ":" keeps the token clean in a URL path (":" gets escaped twice on the way).
    return signing.TimestampSigner(salt=SALT, sep="~")


def make_token(booking):
    return _signer().sign_object({"b": booking.pk}, compress=True)


def booking_for_token(token):
    """The booking a token names, or None when it is forged, expired or the booking is gone."""
    try:
        data = _signer().unsign_object(token, max_age=MAX_AGE)
    except signing.BadSignature:  # also SignatureExpired
        return None
    return (
        Booking.objects.select_related("client")
        .prefetch_related("items__service", "items__specialist")
        .filter(pk=data.get("b"))
        .first()
    )


def can_still_link(token):
    try:
        _signer().unsign_object(token, max_age=LINK_MAX_AGE)
    except signing.BadSignature:
        return False
    return True


def site_origin(origin=None):
    """The address the client's phone should open.

    The tablet sends the address it has the site open on, so the code works behind a tunnel whose
    address changes; anything that isn't a plain http(s) origin falls back to FRONTEND_URL.
    """
    parts = urlsplit(origin or "")
    if parts.scheme in ("http", "https") and parts.netloc and not (parts.path.strip("/") or parts.query):
        return f"{parts.scheme}://{parts.netloc}"
    return settings.FRONTEND_URL


def visit_url(token, origin=None):
    return f"{site_origin(origin)}/chas/{token}"


def qr_payload(booking, now=None, origin=None):
    """What the tablet shows: the link, the code as SVG and until when it works."""
    now = now or timezone.now()
    token = make_token(booking)
    url = visit_url(token, origin)
    # Only a viewBox (no fixed size), so the code scales to its box without being cut off; the
    # standard 4-module white border lets phone cameras find it.
    svg = segno.make(url, error="m").svg_inline(omitsize=True, border=4, dark="#000000", light="#ffffff")
    return {"url": url, "svg": svg, "expires_at": timezone.localtime(now + MAX_AGE).isoformat()}


def link_state(booking, user):
    """How the visit relates to the logged-in client: "mine", "other" (someone else's account) or "free"."""
    if user is not None and user.is_authenticated and booking.client.user_id == user.pk:
        return "mine"
    if booking.client.user_id:
        return "other"
    return "free"


def link_visit(booking, user):
    """Attach the visit to the client account of `user`.

    - The salon's client record has no account yet and the user has no record: the record becomes
      theirs (with all past visits), and gets the account's email if it had none, so reminders reach them.
    - The user already has a record: only this visit moves to it.
    - The record already belongs to another account, or the salon has another email on it: refused.
    """
    if user is None or not user.is_authenticated:
        raise VisitLinkError("Влезте в профила си, за да свържете часа.")
    if user.is_staff:
        raise VisitLinkError("Това е акаунт на салона. Клиентът трябва да влезе със своя имейл.")
    if booking.status == BookingStatus.CANCELLED:
        raise VisitLinkError("Този час е отказан.")
    record = booking.client
    if record.user_id == user.pk:
        return record
    if record.user_id:
        raise VisitLinkError("Този час вече е свързан с друг профил.")

    own = Client.objects.filter(user=user).first()
    if own is None:
        if record.email and record.email != user.email.strip().lower():
            raise VisitLinkError(
                "Салонът има друг имейл за вас. Влезте с него или помолете салона да го смени, и опитайте пак."
            )
        record.user = user
        fields = ["user"]
        if not record.email and user.email:
            record.email = user.email.strip().lower()
            fields.append("email")
        record.save(update_fields=fields)
        log_event(booking, f"{LINKED_EVENT} {user.email}", who="клиентът")
        return record
    booking.client = own
    booking.save(update_fields=["client", "updated_at"])
    log_event(booking, f"{LINKED_EVENT} {user.email}", who="клиентът")
    return own


def _ics_escape(text):
    return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def booking_ics(booking):
    """A calendar file with the visit, for the phone's calendar app."""
    salon = SalonInfo.load()
    name = salon.name if salon else "SIS Esthetics Hair"
    items = list(booking.items.all())
    services = ", ".join(item.service.display_name for item in items)
    details = "\n".join(f"{item.service.display_name} – {item.specialist.name}" for item in items)
    if salon and salon.phone:
        details += f"\nТелефон на салона: {salon.phone}"

    def stamp(dt):
        return dt.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//SIS Esthetics//Booking//BG",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        f"UID:booking-{booking.pk}@sisesthetics.com",
        f"DTSTAMP:{stamp(timezone.now())}",
        f"DTSTART:{stamp(booking.start_at)}",
        f"DTEND:{stamp(booking.end_at)}",
        f"SUMMARY:{_ics_escape(f'{name}: {services}')}",
        f"DESCRIPTION:{_ics_escape(details)}",
        f"LOCATION:{_ics_escape(salon.address if salon and salon.address else name)}",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        "DESCRIPTION:Час в салона",
        "TRIGGER:-PT2H",
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR",
    ]
    return "\r\n".join(lines) + "\r\n"
