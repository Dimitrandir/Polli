from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.bookings import visit_qr
from apps.clients.models import Client

from .factories import SalonTestCase, at


@override_settings(FRONTEND_URL="https://sisesthetics.com")
class VisitQrTests(SalonTestCase):
    def setUp(self):
        super().setUp()
        self.staff = get_user_model().objects.create_user("poli", password="x", is_staff=True)
        self.booking = self.book(self.poli, self.cut, at(self.day, 10))
        self.api = APIClient()

    def qr(self):
        self.api.force_authenticate(self.staff)
        response = self.api.get(reverse("api:staff-booking-qr", args=[self.booking.pk]))
        self.api.force_authenticate(None)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def token(self):
        return self.qr()["url"].rsplit("/", 1)[1]

    def client_user(self, email="maria@example.com"):
        return get_user_model().objects.create_user(email, email=email)

    def test_staff_get_a_qr_code_for_the_visit(self):
        data = self.qr()
        self.assertTrue(data["url"].startswith("https://sisesthetics.com/chas/"))
        self.assertIn("<svg", data["svg"])
        # Scales with its box instead of being cropped (a fixed width/height cut the code off).
        self.assertIn("viewBox", data["svg"])
        self.assertNotIn('width="', data["svg"])
        self.assertIn("expires_at", data)

    def test_only_staff_get_the_code(self):
        response = self.api.get(reverse("api:staff-booking-qr", args=[self.booking.pk]))
        self.assertIn(response.status_code, (401, 403))

    def test_the_page_shows_the_visit_without_personal_data(self):
        response = self.api.get(reverse("api:visit", args=[self.token()]))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["items"][0]["service_name"], "Подстригване")
        self.assertEqual(data["link"], "free")
        self.assertNotIn("Мария", response.content.decode())
        self.assertNotIn("0888", response.content.decode())

    def test_forged_and_expired_tokens(self):
        self.assertEqual(self.api.get(reverse("api:visit", args=["nonsense"])).status_code, 404)
        token = self.token()
        later = timezone.now() + visit_qr.MAX_AGE + timedelta(minutes=1)
        with mock.patch("django.core.signing.time.time", return_value=later.timestamp()):
            self.assertEqual(self.api.get(reverse("api:visit", args=[token])).status_code, 404)

    def test_calendar_file(self):
        response = self.api.get(reverse("api:visit-ics", args=[self.token()]))
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response["Content-Type"].startswith("text/calendar"))
        body = response.content.decode()
        self.assertIn("BEGIN:VEVENT", body)
        self.assertIn("Подстригване", body)

    def test_link_needs_login(self):
        response = self.api.post(reverse("api:visit-link", args=[self.token()]))
        self.assertIn(response.status_code, (401, 403))

    def test_new_account_takes_over_the_salon_record(self):
        token = self.token()
        user = self.client_user()
        self.api.force_authenticate(user)
        response = self.api.post(reverse("api:visit-link", args=[token]))
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["link"], "mine")
        self.client_obj.refresh_from_db()
        self.assertEqual(self.client_obj.user, user)
        self.assertEqual(self.client_obj.email, "maria@example.com")
        mine = self.api.get(reverse("api:my-bookings")).json()
        self.assertEqual([b["id"] for b in mine], [self.booking.pk])

    def test_existing_profile_gets_only_this_visit(self):
        token = self.token()
        user = self.client_user()
        own = Client.objects.create(user=user, first_name="Мария", phone="0877 111 222", email=user.email)
        self.api.force_authenticate(user)
        self.assertEqual(self.api.post(reverse("api:visit-link", args=[token])).status_code, 200)
        self.booking.refresh_from_db()
        self.assertEqual(self.booking.client, own)
        self.client_obj.refresh_from_db()
        self.assertIsNone(self.client_obj.user)

    def test_someone_elses_visit_is_refused(self):
        token = self.token()
        owner = self.client_user("owner@example.com")
        self.client_obj.user = owner
        self.client_obj.save()
        self.api.force_authenticate(self.client_user("other@example.com"))
        self.assertEqual(self.api.get(reverse("api:visit", args=[token])).json()["link"], "other")
        response = self.api.post(reverse("api:visit-link", args=[token]))
        self.assertEqual(response.status_code, 400)
        self.booking.refresh_from_db()
        self.assertEqual(self.booking.client, self.client_obj)

    def test_staff_account_cannot_link(self):
        token = self.token()
        self.api.force_authenticate(self.staff)
        self.assertEqual(self.api.post(reverse("api:visit-link", args=[token])).status_code, 400)

    def test_token_is_safe_in_a_url_path(self):
        token = self.token()
        self.assertRegex(token, r"^[A-Za-z0-9_\-.~]+$")

    def test_code_opens_the_address_the_tablet_uses(self):
        self.api.force_authenticate(self.staff)
        url = reverse("api:staff-booking-qr", args=[self.booking.pk])
        data = self.api.get(url, {"origin": "https://abc.trycloudflare.com"}).json()
        self.assertTrue(data["url"].startswith("https://abc.trycloudflare.com/chas/"))
        data = self.api.get(url, {"origin": "javascript:alert(1)"}).json()
        self.assertTrue(data["url"].startswith("https://sisesthetics.com/chas/"))
