"""API for the salon team: login and the daily calendar (the staff side of the booking system).

Everyone with "staff status" in the admin can use it. All specialists see the whole salon's day,
like in Studio24, and anyone may book a client with any colleague. Changing a booking is for an
administrator, the specialists in it and whoever booked it; blocking time is for an administrator
and the specialist themselves (see apps.staff.roles).
"""

from datetime import date, datetime, time, timedelta

from django.contrib.auth import authenticate, login, logout
from django.db import transaction
from django.db.models import Max, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.catalog.api import active_services
from apps.catalog.models import Service
from apps.clients.models import Client
from apps.clients.phone import PhoneField, normalize_phone
from apps.salon.blocks import DayBlocks, blocks_between
from apps.staff.models import Specialist, SpecialistService, TimeOff
from apps.staff.roles import can_manage_specialist, can_see_client_phones, is_salon_admin
from apps.staff.schedule import aware, working_intervals

from . import emails, visit_qr
from .availability import BookingError, ItemRequest
from .history import history, record, when
from .models import (
    OCCUPYING_STATUSES,
    Booking,
    BookingItem,
    BookingSource,
    BookingStatus,
    CancelledBy,
    busy_intervals,
    overlaps,
)
from .services import cancel_booking, create_booking, online_booking_summary, push_moved

CLIENT_SEARCH_LIMIT = 20
RECENT_CLIENTS = 30


class IsSalonStaff(permissions.BasePermission):
    message = "Нужен е вход като служител на салона."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_active and user.is_staff)


def _error(message, code=status.HTTP_400_BAD_REQUEST):
    return Response({"detail": message}, status=code)


def _user_payload(user):
    if not (user.is_authenticated and user.is_staff):
        return {"authenticated": False, "user": None}
    specialist = Specialist.objects.filter(user=user).first()
    return {
        "authenticated": True,
        "user": {
            "username": user.get_username(),
            "name": (specialist.name if specialist else user.get_full_name()) or user.get_username(),
            "specialist": specialist.pk if specialist else None,
            "is_admin": is_salon_admin(user),
            "can_see_phones": can_see_client_phones(user),
        },
    }


def can_manage_booking(user, booking):
    """An administrator, the specialists doing the visit and whoever booked it."""
    if is_salon_admin(user) or (booking.created_by_id and booking.created_by_id == user.pk):
        return True
    return any(can_manage_specialist(user, item.specialist_id) for item in booking.items.all())


def can_move_booking(user, booking):
    """Like `can_manage_booking`, but a client's own online booking may be moved by anyone on the team."""
    return booking.source == BookingSource.ONLINE or can_manage_booking(user, booking)


NOT_YOURS = "Можете да променяте само своите часове. Помолете администратор или колегата."


# --- serializers ---------------------------------------------------------------


class StaffClientSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="full_name")

    class Meta:
        model = Client
        fields = ["id", "name", "first_name", "last_name", "nickname", "phone", "email", "notes", "is_blocked"]

    def to_representation(self, client):
        # The phone goes out only to whom the salon lets see it (pass the user in the context).
        data = super().to_representation(client)
        if "can_see_phones" not in self.context:  # one check for a whole list of bookings
            self.context["can_see_phones"] = can_see_client_phones(self.context.get("user"))
        return hide_phone(data, visible=self.context["can_see_phones"])


def hide_phone(data, user=None, *, visible=None):
    """`data` with the client's phone taken out when the salon hides phones from this team member."""
    if visible is None:
        visible = can_see_client_phones(user)
    if visible:
        return {**data, "phone_hidden": False}
    return {**data, "phone": "", "phone_hidden": True}


class StaffItemSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    service = serializers.IntegerField(source="service_id")
    service_name = serializers.CharField(source="service.display_name")
    specialist = serializers.IntegerField(source="specialist_id")
    start = serializers.DateTimeField(source="start_at")
    end = serializers.DateTimeField(source="end_at")
    # The specialist is free in between (the colour is working): the calendar shows two parts.
    pause_start = serializers.DateTimeField(allow_null=True)
    pause_end = serializers.DateTimeField(allow_null=True)
    price = serializers.DecimalField(max_digits=8, decimal_places=2)


class StaffBookingSerializer(serializers.ModelSerializer):
    start = serializers.DateTimeField(source="start_at")
    end = serializers.DateTimeField(source="end_at")
    client = StaffClientSerializer()
    items = StaffItemSerializer(many=True)
    total_price = serializers.DecimalField(max_digits=10, decimal_places=2)
    history = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = [
            "id",
            "status",
            "source",
            "start",
            "end",
            "note",
            "internal_note",
            "client",
            "items",
            "total_price",
            "created_at",
            "history",
            "can_edit",
        ]

    def get_history(self, booking):
        return [{**e, "at": timezone.localtime(e["at"]).isoformat()} for e in history(booking)]

    def get_can_edit(self, booking):
        user = self.context.get("user")
        return bool(user and can_manage_booking(user, booking))


def _serialize(request, booking_or_list, many=False):
    return StaffBookingSerializer(booking_or_list, many=many, context={"user": request.user}).data


def _interval(start, end):
    return {"start": timezone.localtime(start).isoformat(), "end": timezone.localtime(end).isoformat()}


def _bookings():
    return Booking.objects.select_related("client", "created_by").prefetch_related("items__service", "events")


# --- session -------------------------------------------------------------------


@method_decorator(ensure_csrf_cookie, name="dispatch")
class StaffSessionView(APIView):
    """Who is logged in. Also sets the CSRF cookie the login form needs."""

    def get(self, request):
        return Response(_user_payload(request.user))


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(max_length=128, trim_whitespace=False)


class StaffLoginView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "staff_login"

    def post(self, request):
        data = LoginSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = authenticate(request, **data.validated_data)
        if user is None or not user.is_staff:
            return _error("Грешно потребителско име или парола.")
        login(request, user)
        return Response(_user_payload(user))


class StaffLogoutView(APIView):
    def post(self, request):
        logout(request)
        return Response({"authenticated": False, "user": None})


# --- calendar --------------------------------------------------------------------


def _date_param(request, name="date"):
    try:
        return date.fromisoformat(request.query_params.get(name, ""))
    except ValueError:
        return timezone.localdate()


def _day_bounds(day):
    start = aware(day, time.min)
    return start, aware(day + timedelta(days=1), time.min)


def _hours_and_time_off(specialist_ids, day):
    """Working intervals and time off (clamped to the day) per specialist for one date."""
    day_start, day_end = _day_bounds(day)
    hours = working_intervals(specialist_ids, day)
    result = {sid: {"working": [_interval(a, b) for a, b in hours[sid]], "time_off": []} for sid in specialist_ids}
    for t in TimeOff.objects.filter(specialist_id__in=specialist_ids, start__lt=day_end, end__gt=day_start):
        result[t.specialist_id]["time_off"].append(
            {"id": t.pk, **_interval(max(t.start, day_start), min(t.end, day_end)), "reason": t.reason}
        )
    return result


def _active_bookings(specialist_ids, start, end):
    return (
        _bookings()
        .filter(items__specialist_id__in=specialist_ids, items__start_at__lt=end, items__end_at__gt=start)
        .exclude(status=BookingStatus.CANCELLED)
        .distinct()
        .order_by("start_at")
    )


def _block(block):
    return {"id": block.pk, "message": block.message} if block else None


def _online_blocks(day_blocks):
    """Who cannot be booked online that day: {"salon": block|None, "specialists": {id: block}}."""
    return {
        "salon": _block(day_blocks.salon),
        "specialists": {str(sid): _block(b) for sid, b in day_blocks.specialists.items()},
    }


def _specialist_payload(s):
    return {"id": s.pk, "name": s.name, "color": s.color, "is_online_bookable": s.is_online_bookable}


class StaffDayView(APIView):
    """Everything the day calendar needs: a column per specialist with hours, time off and bookings."""

    permission_classes = [IsSalonStaff]

    def get(self, request):
        day = _date_param(request)
        specialists = list(Specialist.objects.filter(is_active=True))
        ids = [s.pk for s in specialists]
        per_specialist = _hours_and_time_off(ids, day)
        return Response(
            {
                "date": day.isoformat(),
                "timezone": str(timezone.get_current_timezone()),
                "online_blocks": _online_blocks(blocks_between(day, day).get(day, DayBlocks())),
                "specialists": [{**_specialist_payload(s), **per_specialist[s.pk]} for s in specialists],
                "bookings": _serialize(request, _active_bookings(ids, *_day_bounds(day)), many=True),
            }
        )


class StaffWeekView(APIView):
    """One specialist's week (Monday to Sunday): a column per day, like Studio24's week view."""

    permission_classes = [IsSalonStaff]

    def get(self, request):
        monday = _date_param(request)
        monday -= timedelta(days=monday.weekday())
        specialists = list(Specialist.objects.filter(is_active=True))
        if not specialists:
            return Response(
                {"start": monday.isoformat(), "specialist": None, "specialists": [], "days": [], "bookings": []}
            )
        wanted = request.query_params.get("specialist", "")
        specialist = next((s for s in specialists if str(s.pk) == wanted), specialists[0])
        days = [monday + timedelta(days=n) for n in range(7)]
        bookings = _active_bookings([specialist.pk], _day_bounds(days[0])[0], _day_bounds(days[-1])[1])
        blocks = blocks_between(days[0], days[-1])
        return Response(
            {
                "start": monday.isoformat(),
                "timezone": str(timezone.get_current_timezone()),
                "specialist": specialist.pk,
                "specialists": [_specialist_payload(s) for s in specialists],
                "days": [
                    {
                        "date": d.isoformat(),
                        **_hours_and_time_off([specialist.pk], d)[specialist.pk],
                        "online_blocked": blocks.get(d, DayBlocks()).is_blocked(specialist.pk),
                    }
                    for d in days
                ],
                "bookings": _serialize(request, bookings, many=True),
            }
        )


NEW_BOOKINGS_LIMIT = 20


class StaffNewBookingsView(APIView):
    """Visits clients booked online after `since`: the calendar on the salon tablet shows them as an alert.

    Without `since` it only returns the server time to start from, so an opened calendar does not
    announce old bookings.
    """

    permission_classes = [IsSalonStaff]

    def get(self, request):
        now = timezone.now()
        raw = request.query_params.get("since", "")
        since = None
        if raw:
            try:
                since = datetime.fromisoformat(raw)
            except ValueError:
                return _error("Невалидно време.")
            if timezone.is_naive(since):
                since = timezone.make_aware(since)
        bookings = []
        if since is not None:
            found = (
                Booking.objects.filter(
                    source=BookingSource.ONLINE,
                    created_by__isnull=True,
                    created_at__gt=since,
                    created_at__lte=now,
                    status__in=OCCUPYING_STATUSES,
                )
                .select_related("client")
                .order_by("created_at")[:NEW_BOOKINGS_LIMIT]
            )
            bookings = [
                {
                    "id": b.pk,
                    "client": b.client.full_name,
                    "date": timezone.localtime(b.start_at).date().isoformat(),
                    "start": timezone.localtime(b.start_at).isoformat(),
                    "summary": online_booking_summary(b),
                    "created_at": timezone.localtime(b.created_at).isoformat(),
                }
                for b in found
            ]
        return Response({"now": timezone.localtime(now).isoformat(), "bookings": bookings})


class StaffServicesView(APIView):
    """All active services (also the ones not offered online) with the specialists who do them."""

    permission_classes = [IsSalonStaff]

    def get(self, request):
        offers = (
            SpecialistService.objects.filter(specialist__is_active=True, service__in=active_services())
            .select_related("service__group")
            .order_by("service__group__category__order", "service__group__order", "service__order", "service__name")
        )
        services = {}
        for offer in offers:
            service = offer.service
            entry = services.setdefault(
                service.pk,
                {"id": service.pk, "name": service.display_name, "group": service.group.name, "specialists": []},
            )
            entry["specialists"].append(
                {"id": offer.specialist_id, "price": f"{offer.price:.2f}", "duration_minutes": offer.duration_minutes}
            )
        return Response(list(services.values()))


class StaffClientSearchView(APIView):
    """Find a client by name, nickname, phone or email (for a new booking).

    The nickname is what the team calls the client ("Митко" finds Петър Стайков).
    """

    permission_classes = [IsSalonStaff]

    def get(self, request):
        query = request.query_params.get("q", "").strip()
        if request.query_params.get("blocked") and not query:
            # The clients the salon blocked from booking online, most recent first.
            blocked = Client.objects.filter(is_blocked=True).order_by("-blocked_at", "first_name")
            return Response(StaffClientSerializer(blocked, many=True, context={"user": request.user}).data)
        if not query:
            # The clients page opens on the clients seen most recently.
            recent = (
                Client.objects.annotate(last_visit=Max("bookings__start_at"))
                .filter(last_visit__isnull=False)
                .order_by("-last_visit")[:RECENT_CLIENTS]
            )
            return Response(StaffClientSerializer(recent, many=True, context={"user": request.user}).data)
        if len(query) < 2:
            return Response([])
        condition = Q(email__icontains=query) | Q(nickname__icontains=query)
        for word in query.split():
            condition |= Q(first_name__icontains=word) | Q(last_name__icontains=word) | Q(nickname__icontains=word)
        digits = "".join(ch for ch in query if ch.isdigit())
        if not can_see_client_phones(request.user):
            # Phones are hidden from this team member: only a whole number finds its client, so that
            # searching part of a number cannot reveal it digit by digit.
            phone = normalize_phone(query)
            if len(digits) >= 8 and phone:
                condition |= Q(phone=phone)
        elif len(digits) >= 3:
            # Phones are stored as +359888123456; "0888 12" should match too.
            condition |= Q(phone__contains=digits.lstrip("0") or digits)
        clients = Client.objects.filter(condition)
        if request.query_params.get("blocked"):
            clients = clients.filter(is_blocked=True)
        clients = clients.order_by("first_name", "last_name")[:CLIENT_SEARCH_LIMIT]
        return Response(StaffClientSerializer(clients, many=True, context={"user": request.user}).data)

    def post(self, request):
        """A new client added from the clients page."""
        data = NewClientSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        phone = normalize_phone(v["phone"])
        if len(phone) < 8:
            return _error("Въведете валиден телефон.")
        existing = Client.objects.filter(phone=phone).first()
        if existing:
            return _error(f"Вече има клиент с този телефон: {existing.full_name}.")
        client = Client.objects.create(
            first_name=v["first_name"].strip(), last_name=v["last_name"].strip(), phone=phone, email=v["email"]
        )
        return Response(
            StaffClientSerializer(client, context={"user": request.user}).data, status=status.HTTP_201_CREATED
        )


MIN_ITEM_MINUTES = 5


class NewClientSerializer(serializers.Serializer):
    first_name = serializers.CharField(max_length=100)
    last_name = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    phone = PhoneField()
    email = serializers.EmailField(required=False, allow_blank=True, default="")


class StaffBookingCreateSerializer(serializers.Serializer):
    client = serializers.PrimaryKeyRelatedField(queryset=Client.objects.all(), required=False, allow_null=True)
    new_client = NewClientSerializer(required=False, allow_null=True)
    specialist = serializers.PrimaryKeyRelatedField(queryset=Specialist.objects.filter(is_active=True))
    services = serializers.PrimaryKeyRelatedField(queryset=Service.objects.all(), many=True, allow_empty=False)
    start = serializers.DateTimeField()
    note = serializers.CharField(required=False, allow_blank=True, default="", max_length=1000)
    internal_note = serializers.CharField(required=False, allow_blank=True, default="", max_length=1000)
    duration_minutes = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=MIN_ITEM_MINUTES,
        max_value=12 * 60,
        help_text="Колко да трае целият час, ако е различно от обичайното за услугите.",
    )

    def validate(self, data):
        if not data.get("client") and not data.get("new_client"):
            raise serializers.ValidationError("Изберете клиент или въведете нов.")
        total = data.get("duration_minutes")
        if total is not None and total < MIN_ITEM_MINUTES * len(data["services"]):
            raise serializers.ValidationError("Часът е твърде кратък за избраните услуги.")
        return data


def split_duration(total, usual):
    """Fit the services of a visit into `total` minutes.

    The last service takes any extra time; a shorter visit trims from the last service backwards,
    leaving each at least MIN_ITEM_MINUTES.
    """
    durations = list(usual)
    extra = total - sum(durations)
    if extra > 0:
        durations[-1] += extra
    for i in reversed(range(len(durations))):
        if extra >= 0:
            break
        cut = min(-extra, durations[i] - MIN_ITEM_MINUTES)
        durations[i] -= cut
        extra += cut
    return durations


def _item_requests(v):
    specialist, services = v["specialist"], v["services"]
    total = v.get("duration_minutes")
    usual = {
        ss.service_id: ss.duration_minutes
        for ss in SpecialistService.objects.filter(specialist=specialist, service__in=services).select_related(
            "service"
        )
    }
    if total is None or any(s.pk not in usual for s in services):
        # Without an offer the engine explains that the specialist does not do the service.
        return [ItemRequest(service=s, specialist=specialist) for s in services]
    durations = split_duration(total, [usual[s.pk] for s in services])
    return [
        ItemRequest(service=s, specialist=specialist, duration_minutes=d)
        for s, d in zip(services, durations, strict=True)
    ]


def _client_for(data):
    if data.get("client"):
        return data["client"]
    new = data["new_client"]
    phone = normalize_phone(new["phone"])
    if not phone:
        raise BookingError("Моля, въведете телефон.")
    client = Client.objects.filter(phone=phone).first()
    if client is None:
        client = Client.objects.create(
            first_name=new["first_name"], last_name=new["last_name"], phone=phone, email=new["email"]
        )
    elif not client.email and new["email"]:
        client.email = new["email"]
        client.save(update_fields=["email"])
    return client


class StaffBookingCreateView(APIView):
    """A booking made by the salon: the services follow each other at one specialist."""

    permission_classes = [IsSalonStaff]

    def post(self, request):
        data = StaffBookingCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        try:
            client = _client_for(v)
            booking = create_booking(
                client=client,
                requests=_item_requests(v),
                start=v["start"],
                note=v["note"],
                source=BookingSource.SALON,
                for_staff=True,
                by=request.user,
            )
        except BookingError as exc:
            return _error(str(exc))
        if v["internal_note"]:
            booking.internal_note = v["internal_note"]
            booking.save(update_fields=["internal_note", "updated_at"])
        booking = _bookings().get(pk=booking.pk)
        return Response(_serialize(request, booking), status=status.HTTP_201_CREATED)


class StaffBookingUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=[BookingStatus.CONFIRMED, BookingStatus.COMPLETED, BookingStatus.NO_SHOW], required=False
    )
    internal_note = serializers.CharField(required=False, allow_blank=True, max_length=1000)


STATUS_CHANGE = {
    BookingStatus.CONFIRMED: "Върна часа като потвърден",
    BookingStatus.COMPLETED: "Отбеляза като изпълнен",
    BookingStatus.NO_SHOW: "Отбеляза неявяване",
}


class StaffBookingDetailView(APIView):
    """Open a booking, mark it done / no-show, or edit the internal note."""

    permission_classes = [IsSalonStaff]

    def get(self, request, pk):
        return Response(_serialize(request, get_object_or_404(_bookings(), pk=pk)))

    def patch(self, request, pk):
        booking = get_object_or_404(_bookings(), pk=pk)
        data = StaffBookingUpdateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if not can_manage_booking(request.user, booking):
            return _error(NOT_YOURS, status.HTTP_403_FORBIDDEN)
        if "status" in v and booking.status == BookingStatus.CANCELLED:
            return _error("Резервацията е отказана.")
        changes = []
        if "status" in v and v["status"] != booking.status:
            changes.append(STATUS_CHANGE[v["status"]])
        if "internal_note" in v and v["internal_note"] != booking.internal_note:
            changes.append("Промени вътрешната бележка")
        for field in ("status", "internal_note"):
            if field in v:
                setattr(booking, field, v[field])
        booking.save()
        for text in changes:
            record(booking, text, user=request.user)
        return Response(_serialize(request, _bookings().get(pk=pk)))


class StaffCancelSerializer(serializers.Serializer):
    reason = serializers.CharField(required=False, allow_blank=True, default="", max_length=255)


class StaffBookingCancelView(APIView):
    permission_classes = [IsSalonStaff]

    def post(self, request, pk):
        booking = get_object_or_404(_bookings(), pk=pk)
        data = StaffCancelSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        if not can_manage_booking(request.user, booking):
            return _error(NOT_YOURS, status.HTTP_403_FORBIDDEN)
        try:
            cancel_booking(
                booking,
                by=CancelledBy.SALON,
                reason=data.validated_data["reason"] or "Отказана от салона",
                user=request.user,
            )
        except BookingError as exc:
            return _error(str(exc))
        return Response(_serialize(request, _bookings().get(pk=pk)))


class StaffMoveSerializer(serializers.Serializer):
    item = serializers.IntegerField(help_text="Услугата, която е хваната и преместена (първата в блока).")
    start = serializers.DateTimeField(help_text="Новото начало на тази услуга.")
    specialist = serializers.PrimaryKeyRelatedField(queryset=Specialist.objects.filter(is_active=True))


def _conflict(specialist, start, busy_until, booking_id, pause=(None, None)):
    """Why `specialist` cannot take [start, busy_until) (less a pause inside it), or None."""
    mine = busy_intervals(start, busy_until, *pause)
    candidates = (
        BookingItem.objects.filter(
            specialist=specialist,
            booking__status__in=OCCUPYING_STATUSES,
            start_at__lt=busy_until,
            busy_until__gt=start,
        )
        .exclude(booking_id=booking_id)
        .select_related("booking__client")
        .order_by("start_at")
    )
    # Someone booked in the pause of a colouring does not clash with it.
    clash = next((c for c in candidates if any(overlaps(c.busy_intervals, a, b) for a, b in mine)), None)
    if clash:
        return (
            f"{specialist.name} има час с {clash.booking.client.full_name} "
            f"{timezone.localtime(clash.start_at):%H:%M}–{timezone.localtime(clash.end_at):%H:%M}."
        )
    offs = TimeOff.objects.filter(specialist=specialist, start__lt=busy_until, end__gt=start)
    if any(overlaps(mine, off.start, off.end) for off in offs):
        return f"{specialist.name} отсъства по това време."
    # Outside working hours is allowed for the team: only online booking keeps to them.
    return None


class StaffBookingMoveView(APIView):
    """Drag and drop: shift a visit in time and optionally hand the dragged part to another specialist."""

    permission_classes = [IsSalonStaff]

    def post(self, request, pk):
        data = StaffMoveSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        with transaction.atomic():
            booking = get_object_or_404(Booking.objects.select_for_update(), pk=pk)
            if booking.status != BookingStatus.CONFIRMED:
                return _error("Може да се местят само потвърдени часове.")
            items = list(booking.items.select_related("service", "specialist"))
            if not can_move_booking(request.user, booking):
                return _error(NOT_YOURS, status.HTTP_403_FORBIDDEN)
            old_start = booking.start_at
            moved = next((i for i in items if i.pk == v["item"]), None)
            if moved is None:
                return _error("Услугата не е от тази резервация.")
            delta = v["start"] - moved.start_at
            source, target = moved.specialist, v["specialist"]
            specialist_ids = sorted({i.specialist_id for i in items} | {target.pk})
            list(Specialist.objects.select_for_update().filter(id__in=specialist_ids).order_by("id"))

            for item in items:
                if item.specialist_id == source.pk and target != source:
                    if not SpecialistService.objects.filter(specialist=target, service=item.service).exists():
                        return _error(f"{target.name} не извършва услугата „{item.service.display_name}“.")
                    item.specialist = target
                item.shift(delta)
            # Every service of the visit moves by the same amount, so they keep their order (and their pauses).
            for item in items:
                pause = (item.pause_start, item.pause_end)
                problem = _conflict(item.specialist, item.start_at, item.busy_until, booking.pk, pause)
                if problem:
                    return _error(problem)
            BookingItem.objects.bulk_update(
                items, ["specialist", "start_at", "end_at", "busy_until", "pause_start", "pause_end"]
            )
            booking.refresh_time_range()
            text = f"Премести часа от {when(old_start)} на {when(booking.start_at)}" if delta else "Премести часа"
            if target != source:
                text += f" (от {source.name} при {target.name})"
            record(booking, text, user=request.user)
            booking.note_moved(old_start)
            emails.booking_moved(booking, old_start)
            push_moved(booking)
        return Response(_serialize(request, _bookings().get(pk=pk)))


class StaffResizeSerializer(serializers.Serializer):
    item = serializers.IntegerField(help_text="Последната услуга в блока: нейният край се мести.")
    end = serializers.DateTimeField(help_text="Новият край на тази услуга.")


class StaffBookingResizeView(APIView):
    """Drag the bottom edge of a visit in the calendar: the visit gets longer or shorter, the price stays."""

    permission_classes = [IsSalonStaff]

    def post(self, request, pk):
        data = StaffResizeSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        with transaction.atomic():
            booking = get_object_or_404(Booking.objects.select_for_update(), pk=pk)
            if booking.status != BookingStatus.CONFIRMED:
                return _error("Може да се променят само потвърдени часове.")
            if not can_move_booking(request.user, booking):
                return _error(NOT_YOURS, status.HTTP_403_FORBIDDEN)
            items = list(booking.items.select_related("specialist"))
            item = next((i for i in items if i.pk == v["item"]), None)
            if item is None:
                return _error("Услугата не е от тази резервация.")
            end = v["end"]
            if end - item.start_at < timedelta(minutes=5):
                return _error("Часът трябва да е поне 5 минути.")
            old_end = item.end_at
            buffer = item.busy_until - item.end_at
            busy_until = end + buffer
            # The pause stays where it is while some work is left after it.
            pause = (item.pause_start, item.pause_end)
            if item.pause_end is None or end <= item.pause_end:
                pause = (None, None)
            Specialist.objects.select_for_update().filter(pk=item.specialist_id).first()
            for other in items:
                same = other.specialist_id == item.specialist_id
                if other.pk != item.pk and same and item.start_at <= other.start_at < busy_until:
                    return _error(
                        f"Следващата услуга от този час започва в {timezone.localtime(other.start_at):%H:%M}."
                    )
            problem = _conflict(item.specialist, item.start_at, busy_until, booking.pk, pause)
            if problem:
                return _error(problem)
            item.end_at, item.busy_until = end, busy_until
            item.pause_start, item.pause_end = pause
            item.duration_minutes = int((end - item.start_at).total_seconds() // 60)
            item.save(update_fields=["end_at", "busy_until", "pause_start", "pause_end", "duration_minutes"])
            booking.refresh_time_range()
            record(
                booking,
                f"Промени края на часа от {timezone.localtime(old_end):%H:%M} на {timezone.localtime(end):%H:%M}",
                user=request.user,
            )
        return Response(_serialize(request, _bookings().get(pk=pk)))


class StaffTimeOffSerializer(serializers.ModelSerializer):
    class Meta:
        model = TimeOff
        fields = ["id", "specialist", "start", "end", "reason"]

    def validate(self, data):
        user = self.context["request"].user
        if not can_manage_specialist(user, data["specialist"].pk):
            raise serializers.ValidationError("Можете да блокирате време само в своя график.")
        if data["end"] <= data["start"]:
            raise serializers.ValidationError("Краят трябва да е след началото.")
        candidates = BookingItem.objects.filter(
            specialist=data["specialist"],
            booking__status=BookingStatus.CONFIRMED,
            start_at__lt=data["end"],
            end_at__gt=data["start"],
        ).select_related("booking__client")
        work = lambda i: busy_intervals(i.start_at, i.end_at, i.pause_start, i.pause_end)  # noqa: E731
        clash = next((i for i in candidates if overlaps(work(i), data["start"], data["end"])), None)
        if clash:
            raise serializers.ValidationError(
                f"В този интервал има час с {clash.booking.client.full_name} "
                f"({timezone.localtime(clash.start_at):%H:%M}). Преместете го първо."
            )
        return data


class StaffTimeOffCreateView(APIView):
    """Block time in a specialist's column (a break, an errand, a day off)."""

    permission_classes = [IsSalonStaff]

    def post(self, request):
        data = StaffTimeOffSerializer(data=request.data, context={"request": request})
        data.is_valid(raise_exception=True)
        data.save()
        return Response(data.data, status=status.HTTP_201_CREATED)


class StaffTimeOffDetailView(APIView):
    permission_classes = [IsSalonStaff]

    def delete(self, request, pk):
        block = get_object_or_404(TimeOff, pk=pk)
        if not can_manage_specialist(request.user, block.specialist_id):
            return _error("Можете да махате само своите блокирани часове.", status.HTTP_403_FORBIDDEN)
        block.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class StaffMonthView(APIView):
    """The month picker: how busy each specialist is on each day (booked time / working time), like Studio24."""

    permission_classes = [IsSalonStaff]

    def get(self, request):
        first = _date_param(request).replace(day=1)
        next_month = (first + timedelta(days=32)).replace(day=1)
        days = [first + timedelta(days=n) for n in range((next_month - first).days)]
        specialists = list(Specialist.objects.filter(is_active=True))
        ids = [s.pk for s in specialists]
        booked = {}
        items = BookingItem.objects.filter(
            specialist_id__in=ids,
            booking__status__in=OCCUPYING_STATUSES,
            start_at__gte=_day_bounds(first)[0],
            start_at__lt=_day_bounds(next_month)[0],
        ).values_list("specialist_id", "start_at", "end_at", "pause_start", "pause_end")
        for specialist_id, start, end, pause_start, pause_end in items:
            key = (timezone.localtime(start).date(), specialist_id)
            parts = busy_intervals(start, end, pause_start, pause_end)
            booked[key] = booked.get(key, 0) + sum((b - a).total_seconds() / 60 for a, b in parts)
        result = {}
        for day in days:
            hours = working_intervals(ids, day)
            loads = {}
            for sid in ids:
                working = sum((b - a).total_seconds() / 60 for a, b in hours[sid])
                minutes = booked.get((day, sid), 0)
                if working or minutes:
                    # 0 = free, 1 = full; a day off with bookings counts as full.
                    loads[sid] = round(min(1, minutes / working), 2) if working else 1
            result[day.isoformat()] = loads
        blocks = blocks_between(first, next_month - timedelta(days=1))
        return Response(
            {
                "month": first.isoformat(),
                "specialists": [_specialist_payload(s) for s in specialists],
                "days": result,
                # date -> "salon" (the whole salon) or the ids of the specialists closed for online booking.
                "online_blocks": {
                    d.isoformat(): "salon" if b.salon else sorted(b.specialists) for d, b in sorted(blocks.items())
                },
            }
        )


class StaffBookingQrView(APIView):
    """A QR code the client scans from the tablet: add the visit to their calendar or to their profile."""

    permission_classes = [IsSalonStaff]

    def get(self, request, pk):
        booking = get_object_or_404(Booking, pk=pk)
        if booking.status == BookingStatus.CANCELLED:
            return _error("Часът е отказан.")
        return Response(visit_qr.qr_payload(booking, origin=request.query_params.get("origin")))
