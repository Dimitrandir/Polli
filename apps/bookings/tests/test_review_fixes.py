"""Regressions from the code review of 25.12.2026."""

from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.db.models import ProtectedError
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import LoginCode
from apps.bookings import visit_qr
from apps.bookings.availability import AvailabilityEngine, ItemRequest
from apps.bookings.history import record
from apps.bookings.models import BookingEvent, BookingItem
from apps.clients.models import Client, ClientNote
from apps.clients.services import delete_account
from apps.salon.models import SalonInfo
from apps.staff.models import SpecialistService
from apps.staff.roles import ADMIN_GROUP

from .factories import SalonTestCase, at

User = get_user_model()


class ReviewTestCase(SalonTestCase):
    def setUp(self):
        super().setUp()
        self.staff = User.objects.create_user("poli", password="tajna-parola-1", is_staff=True)
        self.poli.user = self.staff
        self.poli.save()
        self.api = APIClient()
        self.api.force_authenticate(self.staff)
        self.anon = APIClient()

    def add_item(self, booking, specialist, service, start, minutes):
        end = start + timedelta(minutes=minutes)
        return BookingItem.objects.create(
            booking=booking,
            service=service,
            specialist=specialist,
            start_at=start,
            end_at=end,
            busy_until=end,
            price=service.price,
            duration_minutes=minutes,
        )

    def post(self, name, *args, **data):
        return self.api.post(reverse(f"api:{name}", args=args), data, format="json")

    def patch(self, name, *args, **data):
        return self.api.patch(reverse(f"api:{name}", args=args), data, format="json")


class SameVisitTests(ReviewTestCase):
    def test_parallel_service_cannot_move_onto_the_colleague_in_the_visit(self):
        booking = self.book(self.poli, self.colour, at(self.day, 10))
        cut = self.add_item(booking, self.ivan, self.cut, at(self.day, 10), 45)
        start = at(self.day, 10).isoformat()
        response = self.post("staff-booking-move", booking.pk, item=cut.pk, start=start, specialist=self.poli.pk)
        self.assertEqual(response.status_code, 400)
        self.assertIn("по едно и също време", response.json()["detail"])
        cut.refresh_from_db()
        self.assertEqual(cut.specialist, self.ivan)

    def test_service_after_the_colleague_can_move_onto_them(self):
        booking = self.book(self.poli, self.colour, at(self.day, 10))
        cut = self.add_item(booking, self.ivan, self.cut, at(self.day, 11, 30), 45)
        start = at(self.day, 11, 30).isoformat()
        response = self.post("staff-booking-move", booking.pk, item=cut.pk, start=start, specialist=self.poli.pk)
        self.assertEqual(response.status_code, 200, response.content)

    def test_resize_stops_at_the_next_service_of_the_visit(self):
        booking = self.book(self.poli, self.colour, at(self.day, 10), buffer=15)
        first = booking.items.get()
        self.add_item(booking, self.poli, self.cut, at(self.day, 11, 45), 45)
        end = at(self.day, 12).isoformat()
        response = self.post("staff-booking-resize", booking.pk, item=first.pk, end=end)
        self.assertEqual(response.status_code, 400)
        self.assertIn("11:45", response.json()["detail"])
        end = at(self.day, 11, 45).isoformat()
        self.assertEqual(self.post("staff-booking-resize", booking.pk, item=first.pk, end=end).status_code, 200)

    def test_a_visit_on_a_later_day_is_not_done_yet(self):
        booking = self.book(self.poli, self.cut, at(self.day, 10))
        self.assertEqual(self.patch("staff-booking-detail", booking.pk, status="completed").status_code, 400)
        today = self.book(self.poli, self.cut, at(timezone.localdate(), 23))
        self.assertEqual(self.patch("staff-booking-detail", today.pk, status="completed").status_code, 200)


class SequentialPlanTests(ReviewTestCase):
    def test_tries_the_next_specialist_when_the_first_leaves_no_room(self):
        SpecialistService.objects.filter(specialist=self.poli, service=self.colour).update(duration_override=60)
        SpecialistService.objects.create(specialist=self.nadia, service=self.colour)
        self.book(self.ivan, self.cut, at(self.day, 11), minutes=30)
        engine = AvailabilityEngine(
            [ItemRequest(self.colour), ItemRequest(self.cut, self.ivan)], now=at(self.day, 6) - timedelta(days=1)
        )
        slot = engine.plan_at(at(self.day, 10))
        self.assertEqual([i.specialist for i in slot.items], [self.nadia, self.ivan])

    def test_failed_search_does_not_grow_with_the_combinations(self):
        engine = AvailabilityEngine([ItemRequest(self.cut)] * 6, now=at(self.day, 6) - timedelta(days=1))
        with mock.patch.object(engine, "_try", wraps=engine._try) as tried:
            self.assertIsNone(engine.plan_at(at(self.day, 15)))  # does not fit before 18:00
        self.assertLessEqual(tried.call_count, 12)


class ThrottleTests(ReviewTestCase):
    def verify(self, forwarded):
        return self.anon.post(
            reverse("api:auth-email-verify"),
            {"email": "x@example.com", "code": "123456"},
            format="json",
            HTTP_X_FORWARDED_FOR=forwarded,
        ).status_code

    def test_made_up_address_does_not_reset_the_limit(self):
        codes = [self.verify(f"10.0.0.{i}, 203.0.113.7") for i in range(21)]
        self.assertEqual((codes[19], codes[20]), (400, 429))
        # Another visitor has their own limit.
        self.assertEqual(self.verify("203.0.113.8"), 400)


class RightsTests(ReviewTestCase):
    def test_salon_admin_cannot_change_a_superusers_login(self):
        boss = User.objects.create_superuser("boss", password="Boss-pass-123!")
        self.ivan.user = boss
        self.ivan.save()
        Group.objects.get_or_create(name=ADMIN_GROUP)[0].user_set.add(self.staff)
        for change in ({"password": "Hacked-pass-987!"}, {"username": "mine"}):
            self.assertEqual(self.patch("staff-team-member", self.ivan.pk, **change).status_code, 403)
        boss.refresh_from_db()
        self.assertTrue(boss.check_password("Boss-pass-123!"))
        # The rest of the profile stays editable, and the page knows not to offer the login.
        response = self.patch("staff-team-member", self.ivan.pk, title="Стилист")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["login"]["locked"])

    def test_hidden_phones_lock_the_email_too(self):
        SalonInfo.objects.update_or_create(pk=1, defaults={"name": "SIS", "hide_client_phones": True})
        self.assertEqual(self.patch("staff-client", self.client_obj.pk, email="me@example.com").status_code, 403)
        self.assertEqual(self.patch("staff-client", self.client_obj.pk, first_name="Мая", email="").status_code, 200)
        SalonInfo.objects.update(hide_client_phones=False)
        self.assertEqual(self.patch("staff-client", self.client_obj.pk, email="me@example.com").status_code, 200)

    def test_deleting_an_account_keeps_its_notes(self):
        ClientNote.objects.create(client=self.client_obj, author=self.staff, text="къдрава")
        with self.assertRaises(ProtectedError):
            self.staff.delete()


class VisitLinkTests(ReviewTestCase):
    def setUp(self):
        super().setUp()
        self.booking = self.book(self.poli, self.cut, at(self.day, 10))
        self.url = reverse("api:visit-link", args=[visit_qr.make_token(self.booking)])
        self.anon.force_authenticate(User.objects.create_user("maria", email="maria@example.com"))

    def test_too_late_to_link_but_still_visible(self):
        later = timezone.now() + visit_qr.LINK_MAX_AGE + timedelta(minutes=1)
        with mock.patch("django.core.signing.time.time", return_value=later.timestamp()):
            self.assertEqual(self.anon.post(self.url).status_code, 400)
            visit = self.anon.get(self.url.removesuffix("link/"))
        self.assertEqual((visit.status_code, visit.json()["link"]), (200, "expired"))
        self.client_obj.refresh_from_db()
        self.assertIsNone(self.client_obj.user)

    def test_record_with_another_email_is_not_given_away(self):
        self.client_obj.email = "other@example.com"
        self.client_obj.save()
        response = self.anon.post(self.url)
        self.assertEqual(response.status_code, 400)
        self.assertIn("друг имейл", response.json()["detail"])

    def test_the_salon_sees_who_linked_the_visit(self):
        self.assertEqual(self.anon.post(self.url).status_code, 200)
        self.assertIn("maria@example.com", BookingEvent.objects.get(booking=self.booking).text)


class PersonalDataTests(ReviewTestCase):
    def test_taken_time_leaves_no_client_behind(self):
        self.book(self.ivan, self.cut, at(self.day, 10))
        response = self.anon.post(
            reverse("api:booking-create"),
            {
                "items": [{"service": self.cut.pk, "specialist": self.ivan.pk}],
                "start": at(self.day, 10).isoformat(),
                "client": {"first_name": "Нова", "phone": "0899 111 222"},
                "consent": True,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(Client.objects.filter(phone="+359899111222").exists())

    def test_deleted_profile_leaves_no_name_or_email(self):
        user = User.objects.create_user("maria", email="maria@example.com")
        self.client_obj.user = user
        self.client_obj.save()
        booking = self.book(self.poli, self.cut, at(self.day, 10))
        record(booking, "Видя преместването в профила си", who=self.client_obj.full_name)
        record(booking, f"{visit_qr.LINKED_EVENT} {user.email}", who="клиентът")
        LoginCode.objects.create(email=user.email, code_hash="x")
        delete_account(user)
        self.assertFalse(LoginCode.objects.exists())
        for event in booking.events.all():
            self.assertNotIn("Мария", event.who)
            self.assertNotIn("maria@", event.text)

    def test_failed_email_says_so_and_does_not_block_the_next_try(self):
        with mock.patch("apps.accounts.services.send_mail", side_effect=OSError("smtp")):
            response = self.anon.post(reverse("api:auth-email"), {"email": "a@example.com"}, format="json")
        self.assertEqual(response.status_code, 503)
        self.assertFalse(LoginCode.objects.exists())
