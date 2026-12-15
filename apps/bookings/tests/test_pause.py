"""Colouring with a pause: 30 min busy, 30 min free (another client fits in), 30 min busy again."""

from django.urls import reverse

from apps.bookings.availability import AvailabilityEngine, ItemRequest
from apps.bookings.models import BookingItem
from apps.bookings.services import create_booking
from apps.catalog.models import Service
from apps.staff.models import TimeOff

from .factories import at
from .test_staff_api import StaffApiTestCase


class PauseTestCase(StaffApiTestCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        # The salon's colouring: 90 min with a free half hour in the middle.
        Service.objects.filter(pk=cls.colour.pk).update(pause_start_minutes=30, pause_minutes=30)
        cls.colour.refresh_from_db()

    def book_colour(self, start, for_staff=False):
        return create_booking(
            client=self.client_obj,
            requests=[ItemRequest(service=self.colour, specialist=self.poli)],
            start=start,
            for_staff=for_staff,
        )

    def starts(self, service):
        engine = AvailabilityEngine([ItemRequest(service=service, specialist=self.poli)])
        return [s.start for s in engine.slots_for_day(self.day)]


class PausedBookingTests(PauseTestCase):
    def test_booking_keeps_the_middle_half_hour_free(self):
        booking = self.book_colour(at(self.day, 10))
        item = booking.items.get()
        self.assertEqual((item.start_at, item.end_at), (at(self.day, 10), at(self.day, 11, 30)))
        self.assertEqual((item.pause_start, item.pause_end), (at(self.day, 10, 30), at(self.day, 11)))
        self.assertEqual(item.price, booking.total_price)

    def test_another_client_fits_in_the_pause(self):
        self.book_colour(at(self.day, 10))
        self.cut.duration_minutes, self.cut.buffer_minutes = 30, 0
        self.cut.save()
        starts = self.starts(self.cut)
        self.assertIn(at(self.day, 10, 30), starts)
        self.assertNotIn(at(self.day, 10), starts)
        self.assertNotIn(at(self.day, 11), starts)
        # A 45-minute cut does not fit in the 30-minute gap.
        self.cut.duration_minutes = 45
        self.cut.save()
        self.assertNotIn(at(self.day, 10, 30), self.starts(self.cut))

    def test_two_colourings_interleave(self):
        # 10:00 colour A (apply), 10:30 colour B (apply), 11:00 rinse A, 11:30 rinse B.
        self.book_colour(at(self.day, 10))
        self.assertIn(at(self.day, 10, 30), self.starts(self.colour))
        self.book_colour(at(self.day, 10, 30))
        self.assertNotIn(at(self.day, 11), self.starts(self.colour))
        self.assertIn(at(self.day, 12), self.starts(self.colour))

    def test_shortened_visit_loses_the_pause(self):
        booking = create_booking(
            client=self.client_obj,
            requests=[ItemRequest(service=self.colour, specialist=self.poli, duration_minutes=60)],
            start=at(self.day, 10),
            for_staff=True,
        )
        item = booking.items.get()
        self.assertIsNone(item.pause_start)


class PausedStaffApiTests(PauseTestCase):
    def setUp(self):
        super().setUp()
        self.login()

    def test_staff_books_in_the_pause_and_calendar_shows_it(self):
        colour = self.book_colour(at(self.day, 10), for_staff=True)
        self.cut.duration_minutes, self.cut.buffer_minutes = 30, 0
        self.cut.save()
        response = self.api.post(
            reverse("api:staff-booking-create"),
            {
                "client": self.client_obj.pk,
                "specialist": self.poli.pk,
                "services": [self.cut.pk],
                "start": at(self.day, 10, 30).isoformat(),
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.content)
        response = self.api.get(reverse("api:staff-day"), {"date": self.day.isoformat()})
        item = next(i for b in response.json()["bookings"] if b["id"] == colour.pk for i in b["items"])
        self.assertTrue(item["pause_start"].startswith(f"{self.day.isoformat()}T10:30"))
        self.assertTrue(item["pause_end"].startswith(f"{self.day.isoformat()}T11:00"))

    def test_move_keeps_the_pause_and_allows_a_visit_inside_it(self):
        colour = self.book_colour(at(self.day, 10), for_staff=True)
        other = self.book(self.poli, self.cut, at(self.day, 14, 30), minutes=30)
        response = self.api.post(
            reverse("api:staff-booking-move", args=[colour.pk]),
            {"item": colour.items.get().pk, "start": at(self.day, 14).isoformat(), "specialist": self.poli.pk},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        item = colour.items.get()
        self.assertEqual((item.pause_start, item.pause_end), (at(self.day, 14, 30), at(self.day, 15)))
        self.assertTrue(other.items.exists())

    def test_resize_into_the_pause_drops_it(self):
        colour = self.book_colour(at(self.day, 10), for_staff=True)
        item = colour.items.get()
        response = self.api.post(
            reverse("api:staff-booking-resize", args=[colour.pk]),
            {"item": item.pk, "end": at(self.day, 12).isoformat()},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        item.refresh_from_db()
        self.assertEqual(item.pause_end, at(self.day, 11))
        response = self.api.post(
            reverse("api:staff-booking-resize", args=[colour.pk]),
            {"item": item.pk, "end": at(self.day, 10, 45).isoformat()},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        item.refresh_from_db()
        self.assertIsNone(item.pause_start)

    def test_time_off_in_the_pause_is_allowed(self):
        self.book_colour(at(self.day, 10), for_staff=True)
        response = self.api.post(
            reverse("api:staff-time-off-create"),
            {
                "specialist": self.poli.pk,
                "start": at(self.day, 10, 30).isoformat(),
                "end": at(self.day, 11).isoformat(),
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.content)
        self.assertTrue(TimeOff.objects.exists())

    def test_service_pause_validation(self):
        self.user.is_superuser = True
        self.user.save()
        url = reverse("api:staff-service", args=[self.colour.pk])
        bad = self.api.patch(
            url, {"pause_start_minutes": 60, "pause_minutes": 30, "duration_minutes": 90}, format="json"
        )
        self.assertEqual(bad.status_code, 400, bad.content)
        self.assertEqual(BookingItem.objects.count(), 0)
