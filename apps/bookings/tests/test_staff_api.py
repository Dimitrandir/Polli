from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APIClient

from apps.bookings.models import Booking, BookingItem, BookingSource, BookingStatus, CancelledBy
from apps.clients.models import Client
from apps.staff.models import TimeOff

from .factories import SalonTestCase, at


class StaffApiTestCase(SalonTestCase):
    def setUp(self):
        super().setUp()
        self.api = APIClient()
        self.user = get_user_model().objects.create_user("poli", password="tajna-parola-1", is_staff=True)
        self.poli.user = self.user
        self.poli.save()

    def login(self):
        self.api.force_authenticate(self.user)


class StaffAuthTests(StaffApiTestCase):
    def test_login_and_session(self):
        response = self.api.get(reverse("api:staff-session"))
        self.assertEqual(response.json(), {"authenticated": False, "user": None})
        self.assertIn("csrftoken", response.cookies)

        response = self.api.post(
            reverse("api:staff-login"), {"username": "poli", "password": "tajna-parola-1"}, format="json"
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["user"]["name"], "Поли Ботева")
        self.assertEqual(response.json()["user"]["specialist"], self.poli.pk)

        response = self.api.get(reverse("api:staff-session"))
        self.assertTrue(response.json()["authenticated"])

        self.api.post(reverse("api:staff-logout"))
        self.assertFalse(self.api.get(reverse("api:staff-session")).json()["authenticated"])

    def test_wrong_password(self):
        response = self.api.post(reverse("api:staff-login"), {"username": "poli", "password": "x"}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("Грешно", response.json()["detail"])

    def test_non_staff_user_cannot_log_in(self):
        get_user_model().objects.create_user("klient", password="tajna-parola-1")
        response = self.api.post(
            reverse("api:staff-login"), {"username": "klient", "password": "tajna-parola-1"}, format="json"
        )
        self.assertEqual(response.status_code, 400)

    def test_calendar_requires_staff(self):
        self.assertEqual(self.api.get(reverse("api:staff-day")).status_code, 403)
        self.api.force_authenticate(get_user_model().objects.create_user("klient"))
        self.assertEqual(self.api.get(reverse("api:staff-day")).status_code, 403)


class StaffDayTests(StaffApiTestCase):
    def test_day_has_columns_hours_time_off_and_bookings(self):
        self.poli.color = "#7cb342"
        self.poli.save()
        self.book(self.poli, self.colour, at(self.day, 10))
        self.book(self.ivan, self.cut, at(self.day, 12), status=BookingStatus.CANCELLED)
        self.book(self.ivan, self.cut, at(self.day + timedelta(days=1), 12))
        TimeOff.objects.create(specialist=self.nadia, start=at(self.day, 13), end=at(self.day, 14), reason="Лекар")
        self.login()

        data = self.api.get(reverse("api:staff-day"), {"date": self.day.isoformat()}).json()

        self.assertEqual(data["date"], self.day.isoformat())
        self.assertEqual([s["name"] for s in data["specialists"]], ["Поли Ботева", "Иван", "Надя"])
        poli = data["specialists"][0]
        self.assertEqual(poli["color"], "#7cb342")
        self.assertEqual(len(poli["working"]), 1)
        self.assertTrue(poli["working"][0]["start"].startswith(f"{self.day.isoformat()}T09:00"))
        self.assertEqual(data["specialists"][2]["time_off"][0]["reason"], "Лекар")

        self.assertEqual(len(data["bookings"]), 1)  # the cancelled one and the next day are left out
        booking = data["bookings"][0]
        self.assertEqual(booking["client"]["name"], "Мария Иванова")
        self.assertEqual(booking["client"]["phone"], "+359888123456")
        self.assertEqual(booking["items"][0]["service_name"], "Боядисване на корени")
        self.assertEqual(booking["items"][0]["specialist"], self.poli.pk)

    def test_service_options_are_shown_with_the_name(self):
        self.colour.option = "къса коса"
        self.colour.save()
        self.book(self.poli, self.colour, at(self.day, 10))
        self.login()
        day = self.api.get(reverse("api:staff-day"), {"date": self.day.isoformat()}).json()
        self.assertEqual(day["bookings"][0]["items"][0]["service_name"], "Боядисване на корени - къса коса")
        services = self.api.get(reverse("api:staff-services")).json()
        self.assertIn("Боядисване на корени - къса коса", [s["name"] for s in services])

    def test_services_list_includes_specialists_prices(self):
        self.login()
        data = self.api.get(reverse("api:staff-services")).json()
        colour = next(s for s in data if s["id"] == self.colour.pk)
        self.assertEqual(colour["group"], "Боядисване")
        prices = {s["id"]: s["price"] for s in colour["specialists"]}
        self.assertEqual(prices, {self.poli.pk: "80.00", self.ivan.pk: "60.00"})

    def test_client_search(self):
        Client.objects.create(first_name="Ана", last_name="Петрова", phone="0899 111 222")
        self.login()
        url = reverse("api:staff-clients")
        self.assertEqual([c["name"] for c in self.api.get(url, {"q": "мария"}).json()], ["Мария Иванова"])
        self.assertEqual([c["name"] for c in self.api.get(url, {"q": "0899 111"}).json()], ["Ана Петрова"])
        self.assertEqual(self.api.get(url, {"q": "а"}).json(), [])


class StaffBookingTests(StaffApiTestCase):
    def test_create_for_existing_client(self):
        self.login()
        response = self.api.post(
            reverse("api:staff-booking-create"),
            {
                "client": self.client_obj.pk,
                "specialist": self.poli.pk,
                "services": [self.cut.pk, self.colour.pk],
                "start": at(self.day, 10, 10).isoformat(),
                "internal_note": "Иска по-тъмен нюанс",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.content)
        booking = Booking.objects.get(pk=response.json()["id"])
        self.assertEqual(booking.source, BookingSource.SALON)
        self.assertEqual(booking.internal_note, "Иска по-тъмен нюанс")
        self.assertEqual(booking.start_at, at(self.day, 10, 10))  # staff are not tied to the 15-minute grid
        self.assertEqual(booking.end_at, at(self.day, 12, 25))  # 45 min cut + 90 min colour
        self.assertEqual([i.specialist_id for i in booking.items.all()], [self.poli.pk, self.poli.pk])

    def test_create_with_new_client_reuses_existing_phone(self):
        self.login()
        payload = {
            "new_client": {"first_name": "Мими", "phone": "0888123456"},
            "specialist": self.poli.pk,
            "services": [self.cut.pk],
            "start": at(self.day, 15).isoformat(),
        }
        response = self.api.post(reverse("api:staff-booking-create"), payload, format="json")
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()["client"]["id"], self.client_obj.pk)

        payload["new_client"] = {"first_name": "Ана", "last_name": "Петрова", "phone": "0899 111 222"}
        payload["start"] = at(self.day, 16).isoformat()
        response = self.api.post(reverse("api:staff-booking-create"), payload, format="json")
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(Client.objects.get(phone="+359899111222").full_name, "Ана Петрова")

    def test_create_outside_working_hours(self):
        # Working hours are 9–18: staff can book at 8:00 and 18:30, online clients cannot.
        self.login()
        for hour, minute in ((8, 0), (18, 30)):
            response = self.api.post(
                reverse("api:staff-booking-create"),
                {
                    "client": self.client_obj.pk,
                    "specialist": self.poli.pk,
                    "services": [self.cut.pk],
                    "start": at(self.day, hour, minute).isoformat(),
                },
                format="json",
            )
            self.assertEqual(response.status_code, 201, response.content)
        sunday = self.day + timedelta(days=6 - self.day.weekday())
        response = self.api.post(
            reverse("api:staff-booking-create"),
            {
                "client": self.client_obj.pk,
                "specialist": self.poli.pk,
                "services": [self.cut.pk],
                "start": at(sunday, 11).isoformat(),
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.content)

    def test_create_rejects_clash(self):
        self.book(self.poli, self.colour, at(self.day, 10))
        self.login()
        response = self.api.post(
            reverse("api:staff-booking-create"),
            {
                "client": self.client_obj.pk,
                "specialist": self.poli.pk,
                "services": [self.cut.pk],
                "start": at(self.day, 11).isoformat(),
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("не е свободен", response.json()["detail"])

    def test_create_with_longer_duration(self):
        self.login()
        payload = {
            "client": self.client_obj.pk,
            "specialist": self.poli.pk,
            "services": [self.cut.pk],
            "start": at(self.day, 10).isoformat(),
            "duration_minutes": 60,
        }
        response = self.api.post(reverse("api:staff-booking-create"), payload, format="json")
        self.assertEqual(response.status_code, 201, response.content)
        booking = Booking.objects.get(pk=response.json()["id"])
        self.assertEqual(booking.end_at, at(self.day, 11))  # 1 h instead of the usual 45 min
        item = booking.items.get()
        self.assertEqual(item.duration_minutes, 60)
        self.assertEqual(item.price, Decimal("30.00"))  # the price does not change

        # The longer visit (plus the 15-minute buffer) occupies the calendar until 11:15.
        payload["start"] = at(self.day, 11, 10).isoformat()
        payload["duration_minutes"] = None
        response = self.api.post(reverse("api:staff-booking-create"), payload, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("не е свободен", response.json()["detail"])

    def test_create_with_duration_spread_over_services(self):
        self.login()
        response = self.api.post(
            reverse("api:staff-booking-create"),
            {
                "client": self.client_obj.pk,
                "specialist": self.poli.pk,
                "services": [self.cut.pk, self.colour.pk],
                "start": at(self.day, 10).isoformat(),
                "duration_minutes": 180,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.content)
        booking = Booking.objects.get(pk=response.json()["id"])
        self.assertEqual(booking.end_at, at(self.day, 13))
        self.assertEqual([i.duration_minutes for i in booking.items.order_by("start_at")], [45, 135])

    def test_split_duration(self):
        from apps.bookings.staff_api import split_duration

        self.assertEqual(split_duration(60, [30]), [60])
        self.assertEqual(split_duration(20, [30]), [20])
        self.assertEqual(split_duration(180, [45, 90]), [45, 135])
        self.assertEqual(split_duration(60, [45, 90]), [45, 15])
        self.assertEqual(split_duration(20, [45, 90]), [15, 5])

    def test_create_rejects_too_short_duration(self):
        self.login()
        response = self.api.post(
            reverse("api:staff-booking-create"),
            {
                "client": self.client_obj.pk,
                "specialist": self.poli.pk,
                "services": [self.cut.pk, self.colour.pk],
                "start": at(self.day, 10).isoformat(),
                "duration_minutes": 5,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_create_requires_a_client(self):
        self.login()
        response = self.api.post(
            reverse("api:staff-booking-create"),
            {"specialist": self.poli.pk, "services": [self.cut.pk], "start": at(self.day, 11).isoformat()},
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_mark_completed_and_edit_note(self):
        booking = self.book(self.poli, self.colour, at(self.day, 10) - timedelta(days=28))
        self.login()
        url = reverse("api:staff-booking-detail", args=[booking.pk])
        response = self.api.patch(url, {"status": "completed", "internal_note": "Платено"}, format="json")
        self.assertEqual(response.status_code, 200, response.content)
        booking.refresh_from_db()
        self.assertEqual(booking.status, BookingStatus.COMPLETED)
        self.assertEqual(booking.internal_note, "Платено")
        self.assertEqual(self.api.patch(url, {"status": "cancelled"}, format="json").status_code, 400)

    def test_cancel_by_salon(self):
        booking = self.book(self.poli, self.colour, at(self.day, 10))
        self.login()
        response = self.api.post(reverse("api:staff-booking-cancel", args=[booking.pk]), {}, format="json")
        self.assertEqual(response.status_code, 200, response.content)
        booking.refresh_from_db()
        self.assertEqual(booking.status, BookingStatus.CANCELLED)
        self.assertEqual(booking.cancelled_by, CancelledBy.SALON)


class StaffWeekTests(StaffApiTestCase):
    def test_week_of_one_specialist(self):
        self.book(self.poli, self.colour, at(self.day, 10))
        self.book(self.poli, self.cut, at(self.day + timedelta(days=2), 15))
        self.book(self.ivan, self.cut, at(self.day, 10))
        self.login()

        wednesday = self.day + timedelta(days=2)
        data = self.api.get(
            reverse("api:staff-week"), {"date": wednesday.isoformat(), "specialist": self.poli.pk}
        ).json()

        self.assertEqual(data["start"], self.day.isoformat())  # always starts on Monday
        self.assertEqual(data["specialist"], self.poli.pk)
        self.assertEqual(len(data["specialists"]), 3)
        self.assertEqual(len(data["days"]), 7)
        self.assertEqual(len(data["days"][0]["working"]), 1)
        self.assertEqual(data["days"][5]["working"], [])  # Saturday off
        self.assertEqual(len(data["bookings"]), 2)  # Ivan's visit is not in Poli's week


class StaffMoveTests(StaffApiTestCase):
    def move(self, booking, start, specialist):
        return self.api.post(
            reverse("api:staff-booking-move", args=[booking.pk]),
            {"item": booking.items.first().pk, "start": start.isoformat(), "specialist": specialist.pk},
            format="json",
        )

    def test_drag_to_another_time_and_specialist(self):
        booking = self.book(self.poli, self.cut, at(self.day, 10), buffer=15)
        self.login()
        response = self.move(booking, at(self.day + timedelta(days=1), 14, 5), self.ivan)
        self.assertEqual(response.status_code, 200, response.content)
        booking.refresh_from_db()
        item = booking.items.get()
        self.assertEqual(item.specialist, self.ivan)
        self.assertEqual(item.start_at, at(self.day + timedelta(days=1), 14, 5))
        self.assertEqual(item.end_at, at(self.day + timedelta(days=1), 14, 50))
        self.assertEqual(item.busy_until, at(self.day + timedelta(days=1), 15, 5))
        self.assertEqual(booking.start_at, item.start_at)
        self.assertEqual(booking.end_at, item.end_at)

    def test_whole_visit_moves_together(self):
        booking = self.book(self.poli, self.cut, at(self.day, 10))
        BookingItem.objects.create(
            booking=booking,
            service=self.colour,
            specialist=self.poli,
            start_at=at(self.day, 10, 45),
            end_at=at(self.day, 12, 15),
            busy_until=at(self.day, 12, 15),
            price=self.colour.price,
            duration_minutes=90,
        )
        self.login()
        self.assertEqual(self.move(booking, at(self.day, 13), self.poli).status_code, 200)
        self.assertEqual(
            [i.start_at for i in booking.items.order_by("start_at")], [at(self.day, 13), at(self.day, 13, 45)]
        )

    def test_rejects_clash_and_time_off(self):
        booking = self.book(self.poli, self.cut, at(self.day, 10))
        self.book(self.ivan, self.cut, at(self.day, 12))
        TimeOff.objects.create(specialist=self.poli, start=at(self.day, 14), end=at(self.day, 15))
        self.login()
        self.assertIn("има час", self.move(booking, at(self.day, 12, 15), self.ivan).json()["detail"])
        self.assertIn("отсъства", self.move(booking, at(self.day, 14, 30), self.poli).json()["detail"])
        booking.refresh_from_db()
        self.assertEqual(booking.start_at, at(self.day, 10))

    def test_moves_outside_working_hours(self):
        # Working hours are 9–18; the team may still use the grey part of the calendar.
        booking = self.book(self.poli, self.cut, at(self.day, 10))
        self.login()
        self.assertEqual(self.move(booking, at(self.day, 17, 30), self.poli).status_code, 200)
        booking.refresh_from_db()
        self.assertEqual(booking.end_at, at(self.day, 18, 15))

    def test_rejects_specialist_who_does_not_do_the_service(self):
        booking = self.book(self.poli, self.cut, at(self.day, 10))
        self.login()
        response = self.move(booking, at(self.day, 10), self.nadia)
        self.assertEqual(response.status_code, 400)
        self.assertIn("не извършва", response.json()["detail"])


class MovedBookingInProfileTests(StaffApiTestCase):
    """Поли moves a visit: the client sees the old and the new time in the profile until "Разбрах"."""

    def setUp(self):
        super().setUp()
        self.client_user = get_user_model().objects.create_user("petya", email="petya@example.com")
        self.client_obj.user = self.client_user
        self.client_obj.save()
        self.visit = self.book(self.poli, self.cut, at(self.day, 10))
        self.guest = APIClient()
        self.guest.force_authenticate(self.client_user)

    def move(self, start):
        self.login()
        return self.api.post(
            reverse("api:staff-booking-move", args=[self.visit.pk]),
            {"item": self.visit.items.first().pk, "start": start.isoformat(), "specialist": self.poli.pk},
            format="json",
        )

    def my_visit(self):
        return self.guest.get(reverse("api:my-bookings")).json()[0]

    def test_client_sees_the_move_until_they_confirm(self):
        self.assertIsNone(self.my_visit()["moved"])
        self.assertEqual(self.move(at(self.day, 13)).status_code, 200)
        # A second move before the client looked keeps the time they knew.
        self.assertEqual(self.move(at(self.day, 14)).status_code, 200)

        moved = self.my_visit()["moved"]
        self.assertEqual(moved["from"][:16], at(self.day, 10).astimezone().isoformat()[:16])
        self.assertFalse(moved["seen"])
        self.assertEqual(self.guest.get(reverse("api:auth-session")).json()["user"]["moved_bookings"], 1)

        response = self.guest.post(reverse("api:my-booking-move-seen", args=[self.visit.pk]))
        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(self.my_visit()["moved"]["seen"])
        self.assertEqual(self.guest.get(reverse("api:auth-session")).json()["user"]["moved_bookings"], 0)
        texts = [e.text for e in self.visit.events.all()]
        self.assertIn("Видя преместването в профила си", texts)

    def test_moving_back_clears_the_notice(self):
        self.move(at(self.day, 13))
        self.move(at(self.day, 10))
        self.assertIsNone(self.my_visit()["moved"])

    def test_only_the_clients_own_visit(self):
        other = get_user_model().objects.create_user("ivan-client", email="ivan@example.com")
        self.guest.force_authenticate(other)
        self.move(at(self.day, 13))
        response = self.guest.post(reverse("api:my-booking-move-seen", args=[self.visit.pk]))
        self.assertEqual(response.status_code, 404)


class StaffTimeOffTests(StaffApiTestCase):
    def test_block_time_and_remove_it(self):
        self.login()
        response = self.api.post(
            reverse("api:staff-time-off-create"),
            {
                "specialist": self.poli.pk,
                "start": at(self.day, 13).isoformat(),
                "end": at(self.day, 14).isoformat(),
                "reason": "Обедна почивка",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.content)
        day = self.api.get(reverse("api:staff-day"), {"date": self.day.isoformat()}).json()
        blocked = day["specialists"][0]["time_off"][0]
        self.assertEqual(blocked["reason"], "Обедна почивка")

        response = self.api.delete(reverse("api:staff-time-off-detail", args=[blocked["id"]]))
        self.assertEqual(response.status_code, 204)
        self.assertFalse(TimeOff.objects.exists())

    def test_cannot_block_over_a_booking(self):
        self.book(self.poli, self.colour, at(self.day, 10))
        self.login()
        response = self.api.post(
            reverse("api:staff-time-off-create"),
            {"specialist": self.poli.pk, "start": at(self.day, 11).isoformat(), "end": at(self.day, 12).isoformat()},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("Мария Иванова", str(response.json()))


class StaffResizeTests(StaffApiTestCase):
    def resize(self, booking, end):
        return self.api.post(
            reverse("api:staff-booking-resize", args=[booking.pk]),
            {"item": booking.items.order_by("start_at").last().pk, "end": end.isoformat()},
            format="json",
        )

    def test_drag_the_bottom_edge(self):
        booking = self.book(self.poli, self.cut, at(self.day, 10), minutes=15, buffer=10)
        self.login()
        response = self.resize(booking, at(self.day, 11, 30))
        self.assertEqual(response.status_code, 200, response.content)
        booking.refresh_from_db()
        item = booking.items.get()
        self.assertEqual(item.end_at, at(self.day, 11, 30))
        self.assertEqual(item.busy_until, at(self.day, 11, 40))  # the preparation time stays
        self.assertEqual(item.duration_minutes, 90)
        self.assertEqual(item.price, self.cut.price)
        self.assertEqual(booking.end_at, at(self.day, 11, 30))
        history = self.api.get(reverse("api:staff-booking-detail", args=[booking.pk])).json()["history"]
        self.assertIn("10:15 на 11:30", history[-1]["text"])

    def test_cannot_grow_into_another_visit(self):
        booking = self.book(self.poli, self.cut, at(self.day, 10), minutes=30)
        self.book(self.poli, self.cut, at(self.day, 11))
        self.login()
        response = self.resize(booking, at(self.day, 11, 15))
        self.assertEqual(response.status_code, 400)
        booking.refresh_from_db()
        self.assertEqual(booking.end_at, at(self.day, 10, 30))

        self.assertEqual(self.resize(booking, at(self.day, 10, 2)).status_code, 400)  # too short
        self.assertEqual(self.resize(booking, at(self.day, 10, 15)).status_code, 200)  # shorter is fine
