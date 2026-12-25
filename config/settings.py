"""Django settings for the SIS Esthetics booking platform.

Configuration comes from environment variables so the same code runs locally,
in CI and in production.
"""

import os
import socket
from pathlib import Path
from urllib.parse import urlsplit

BASE_DIR = Path(__file__).resolve().parent.parent


def env_bool(name, default=False):
    return os.environ.get(name, str(default)).lower() in {"1", "true", "yes", "on"}


SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dev-only-insecure-key-change-me")
DEBUG = env_bool("DJANGO_DEBUG", True)
ALLOWED_HOSTS = [h for h in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",") if h]

# Origins allowed to send unsafe requests with the session cookie (the frontend).
_DEFAULT_FRONTEND = "http://localhost:3000,http://127.0.0.1:3000"
CSRF_TRUSTED_ORIGINS = [o for o in os.environ.get("DJANGO_CSRF_TRUSTED_ORIGINS", _DEFAULT_FRONTEND).split(",") if o]


def _local_network_ips():
    """This computer's IPv4 addresses in the local network (for testing from a phone)."""
    ips = set()
    try:
        ips.update(info[4][0] for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET))
    except OSError:
        pass
    try:
        # Connecting a UDP socket sends nothing; it only picks the interface used for the internet.
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(("10.255.255.255", 1))
            ips.add(probe.getsockname()[0])
    except OSError:
        pass
    return sorted(ip for ip in ips if not ip.startswith("127."))


INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "apps.catalog",
    "apps.staff",
    "apps.clients",
    "apps.bookings",
    "apps.salon",
    "apps.content",
    "apps.accounts",
    "apps.assistant",
    "apps.push",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# The Docker image (Dockerfile) adds WhiteNoise so the admin's CSS works without a separate web server.
try:
    import whitenoise  # noqa: F401
except ImportError:
    pass
else:
    MIDDLEWARE.insert(1, "whitenoise.middleware.WhiteNoiseMiddleware")

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("POSTGRES_DB", "sis"),
        "USER": os.environ.get("POSTGRES_USER", "sis"),
        "PASSWORD": os.environ.get("POSTGRES_PASSWORD", "sis"),
        "HOST": os.environ.get("POSTGRES_HOST", "localhost"),
        "PORT": os.environ.get("POSTGRES_PORT", "5432"),
    }
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "bg"
# 13.10.2026, 15:05 instead of Django's "3:05 след обяд" (config/formats/bg/formats.py).
FORMAT_MODULE_PATH = ["config.formats"]
TIME_ZONE = "Europe/Sofia"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# Uploaded files such as specialists' photos.
MEDIA_URL = "media/"
MEDIA_ROOT = Path(os.environ.get("DJANGO_MEDIA_ROOT", BASE_DIR / "media"))
# Django serves uploaded files itself (fine for a small salon server without nginx). Empty = only with DEBUG on.
SERVE_MEDIA = env_bool("DJANGO_SERVE_MEDIA", DEBUG)

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# The API limits (below) are counted in the database, so all gunicorn workers share one count.
# The table comes with a migration (apps/accounts).
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.db.DatabaseCache",
        "LOCATION": "cache_table",
        "OPTIONS": {"MAX_ENTRIES": 10000},
    }
}

# Cookies only over https. On by itself when the site's address is https; DJANGO_SECURE_COOKIES decides otherwise.
SECURE_COOKIES = env_bool("DJANGO_SECURE_COOKIES", os.environ.get("FRONTEND_URL", "").startswith("https://"))
SESSION_COOKIE_SECURE = SECURE_COOKIES
CSRF_COOKIE_SECURE = SECURE_COOKIES

REST_FRAMEWORK = {
    # Whose limit a request counts against: the last address in X-Forwarded-For, the one our own entry
    # point (Cloudflare or Caddy) wrote. Everything before it comes from the visitor and may be made up.
    "NUM_PROXIES": int(os.environ.get("TRUSTED_PROXIES", 1)),
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.AllowAny",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "bookings": os.environ.get("BOOKING_CREATE_RATE", "30/hour"),
        "staff_login": os.environ.get("STAFF_LOGIN_RATE", "10/minute"),
        "login_code": os.environ.get("LOGIN_CODE_RATE", "10/hour"),
        "login": os.environ.get("LOGIN_RATE", "20/hour"),
        "messages": os.environ.get("CLIENT_MESSAGE_RATE", "30/hour"),
        "assistant": os.environ.get("ASSISTANT_MESSAGE_RATE", "60/hour"),
    },
}

# --- Client accounts ---------------------------------------------------------
# Clients log in without a password: with Google or with a one-time code sent by email.
# The OAuth client ID comes from Google Cloud Console (APIs & Services → Credentials → Web client).
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "")
LOGIN_CODE_TTL_MINUTES = 10
LOGIN_CODE_MAX_ATTEMPTS = 5
# Testing only: client login accepts any 6-digit code (no email needed). Empty = on while DEBUG is on.
# Set LOGIN_ANY_CODE=false (or DJANGO_DEBUG=false) before going live.
_login_any_code = os.environ.get("LOGIN_ANY_CODE", "").strip()
LOGIN_ANY_CODE = env_bool("LOGIN_ANY_CODE") if _login_any_code else None
# Testing only: this one fixed code (6–8 digits) logs in with any email, next to the real emailed codes.
# Empty = off. Remove it from .env before going live.
LOGIN_TEST_CODE = os.environ.get("LOGIN_TEST_CODE", "").strip()
# Bump when the privacy policy changes; every consent records the version it was given for.
PRIVACY_POLICY_VERSION = os.environ.get("PRIVACY_POLICY_VERSION", "2026-10")
# Public address of the site, used in links inside emails.
FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:3000").rstrip("/")

# While testing, the site opened from a phone or another computer in the same network
# (http://192.168.x.x:3000) may also send forms. Live, list the site's address in
# DJANGO_CSRF_TRUSTED_ORIGINS instead.
if DEBUG:
    _frontend_port = urlsplit(FRONTEND_URL).port or 3000
    CSRF_TRUSTED_ORIGINS += [f"http://{ip}:{_frontend_port}" for ip in _local_network_ips()]

EMAIL_BACKEND = os.environ.get("DJANGO_EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
EMAIL_HOST = os.environ.get("EMAIL_HOST", "localhost")
EMAIL_PORT = int(os.environ.get("EMAIL_PORT", 587))
EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = env_bool("EMAIL_USE_TLS", True)
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "SIS Esthetics <no-reply@sisesthetics.com>")

# --- Booking rules -----------------------------------------------------------
# All durations are in minutes.
BOOKING = {
    # Granularity of the start times offered to clients: on the hour and the half hour, like the staff calendar.
    "SLOT_STEP_MINUTES": int(os.environ.get("BOOKING_SLOT_STEP_MINUTES", 30)),
    # Clients cannot book a start time sooner than this from now.
    "MIN_NOTICE_MINUTES": int(os.environ.get("BOOKING_MIN_NOTICE_MINUTES", 60)),
    # How far ahead the calendar is open.
    "MAX_DAYS_AHEAD": int(os.environ.get("BOOKING_MAX_DAYS_AHEAD", 60)),
    # Clients may cancel online only this many hours before the appointment.
    "CANCELLATION_HOURS": int(os.environ.get("BOOKING_CANCELLATION_HOURS", 24)),
    # The reminder email goes this many hours before the visit (`manage.py send_booking_reminders`).
    "REMINDER_HOURS": int(os.environ.get("BOOKING_REMINDER_HOURS", 24)),
    # Maximum number of days returned by one availability request (week view).
    "MAX_AVAILABILITY_DAYS": 14,
}

# --- Push notifications -----------------------------------------------------
# Notifications on the phone from the browser. Keys from `python manage.py generate_vapid_keys`;
# without them push is off. Changing the keys drops every device that subscribed with the old ones.
PUSH = {
    "PUBLIC_KEY": os.environ.get("VAPID_PUBLIC_KEY", ""),
    "PRIVATE_KEY": os.environ.get("VAPID_PRIVATE_KEY", ""),
    # Push services contact this address if something goes wrong with the notifications.
    "CONTACT": os.environ.get("VAPID_CONTACT", "info@sisesthetics.com"),
}

# --- AI assistant ------------------------------------------------------------
# The chat on the website answers from the salon's articles and books appointments through
# the Claude API. Without ANTHROPIC_API_KEY the chat button is simply not shown.
ASSISTANT = {
    "API_KEY": os.environ.get("ANTHROPIC_API_KEY", ""),
    "MODEL": os.environ.get("ASSISTANT_MODEL", "claude-opus-5-5"),
    # low | medium | high: how much the model thinks before answering (more = slower and dearer).
    "EFFORT": os.environ.get("ASSISTANT_EFFORT", "low"),
    "MAX_TOOL_ROUNDS": 8,
    "MAX_MESSAGE_CHARS": 1000,
    # Visitor messages per conversation; after that the visitor starts a new one.
    "MAX_TURNS": 30,
    # `purge_assistant_conversations` deletes conversations older than this.
    "RETENTION_DAYS": int(os.environ.get("ASSISTANT_RETENTION_DAYS", 90)),
}
