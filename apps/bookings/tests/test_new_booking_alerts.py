import json
from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.bookings.availability import ItemRequest
from apps.bookings.models import Booking, BookingSource, BookingStatus
from apps.bookings.services import create_booking
from apps.push.models import PushSubscription

from .factories import SalonTestCase, at

KEYS = {"PUBLIC_KEY": "BPublic", "PRIVATE_KEY": "private", "CONTACT": "info@sisesthetics.com"}


class NewBookingAlertTestCase(SalonTestCase):
    def setUp(self):
        super().setUp()
        self.staff = get_user_model().objects.create_user("poli", is_staff=True)
        self.api = APIClient()
        self.api.force_authenticate(self.staff)

    def book_online(self, hour=10, **kwargs):
        return create_booking(
            client=self.client_obj, requests=[ItemRequest(self.colour, self.poli)], start=at(self.day, hour), **kwargs
        )


@override_settings(PUSH=KEYS)
@mock.patch("apps.push.services.webpush")
class NewBookingPushTests(NewBookingAlertTestCase):
    def setUp(self):
        super().setUp()
        PushSubscription.objects.create(user=self.staff, endpoint="https://push.example.com/t", p256dh="p", auth="a")

    def test_online_booking_notifies_the_team(self, webpush):
        with self.captureOnCommitCallbacks(execute=True):
            self.book_online()
        payload = json.loads(webpush.call_args.kwargs["data"])
        self.assertEqual(payload["title"], "Нов онлайн час: Мария Иванова")
        self.assertIn("10:00", payload["body"])
        self.assertIn("Боядисване на корени", payload["body"])
        self.assertIn("Поли Ботева", payload["body"])
        self.assertEqual(payload["url"], f"/personal?d={self.day.isoformat()}")

    def test_booking_by_the_team_does_not_notify(self, webpush):
        with self.captureOnCommitCallbacks(execute=True):
            self.book_online(source=BookingSource.SALON, for_staff=True, by=self.staff)
        webpush.assert_not_called()


class NewBookingsApiTests(NewBookingAlertTestCase):
    def get(self, since=None):
        params = {"since": since} if since else {}
        return self.api.get(reverse("api:staff-new-bookings"), params)

    def test_without_since_only_the_time(self):
        self.book_online()
        data = self.get().json()
        self.assertEqual(data["bookings"], [])
        self.assertTrue(data["now"])

    def test_online_bookings_after_since(self):
        since = (timezone.now() - timedelta(seconds=1)).isoformat()
        booking = self.book_online()
        self.book_online(hour=14, source=BookingSource.SALON, for_staff=True, by=self.staff)
        cancelled = self.book_online(hour=16)
        Booking.objects.filter(pk=cancelled.pk).update(status=BookingStatus.CANCELLED)

        data = self.get(since).json()

        [found] = data["bookings"]
        self.assertEqual(found["id"], booking.pk)
        self.assertEqual(found["client"], "Мария Иванова")
        self.assertEqual(found["date"], self.day.isoformat())
        self.assertIn("Боядисване на корени", found["summary"])
        self.assertEqual(self.get(data["now"]).json()["bookings"], [])

    def test_bad_since(self):
        self.assertEqual(self.get("вчера").status_code, 400)

    def test_staff_only(self):
        self.api.force_authenticate(None)
        self.assertEqual(self.get().status_code, 403)
