import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone
from django.utils.timezone import localtime


class BookingStatus(models.TextChoices):
    CONFIRMED = "confirmed", "потвърдена"
    COMPLETED = "completed", "изпълнена"
    NO_SHOW = "no_show", "неявяване"
    CANCELLED = "cancelled", "отказана"


class BookingSource(models.TextChoices):
    ONLINE = "online", "онлайн"
    SALON = "salon", "от салона"


class CancelledBy(models.TextChoices):
    CLIENT = "client", "клиент"
    SALON = "salon", "салон"


# Bookings in these states keep their time slots occupied.
OCCUPYING_STATUSES = [BookingStatus.CONFIRMED, BookingStatus.COMPLETED, BookingStatus.NO_SHOW]


class Booking(models.Model):
    """One visit of a client. It holds one or more services (items)."""

    client = models.ForeignKey(
        "clients.Client", on_delete=models.PROTECT, related_name="bookings", verbose_name="клиент"
    )
    status = models.CharField("статус", max_length=20, choices=BookingStatus.choices, default=BookingStatus.CONFIRMED)
    source = models.CharField("източник", max_length=20, choices=BookingSource.choices, default=BookingSource.ONLINE)
    start_at = models.DateTimeField("начало", db_index=True)
    end_at = models.DateTimeField("край")
    note = models.TextField("бележка от клиента", blank=True)
    internal_note = models.TextField("вътрешна бележка", blank=True)
    cancel_token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    cancelled_at = models.DateTimeField("отказана на", null=True, blank=True)
    cancelled_by = models.CharField("отказана от", max_length=20, choices=CancelledBy.choices, blank=True)
    cancellation_reason = models.CharField("причина за отказ", max_length=255, blank=True)
    reminder_sent_at = models.DateTimeField(
        "напомняне изпратено", null=True, blank=True, help_text="Празно = напомнянето по имейл още не е тръгнало."
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
        verbose_name="записана от",
        help_text="Служителят, който е записал часа. Празно = клиентът онлайн.",
    )
    # When the salon moves a visit, the client sees it in the profile until they tap "Разбрах".
    moved_from = models.DateTimeField(
        "предишен час", null=True, blank=True, help_text="Часът, който клиентът знаеше, преди салонът да го премести."
    )
    moved_at = models.DateTimeField("преместена на", null=True, blank=True)
    move_seen_at = models.DateTimeField("клиентът видя преместването", null=True, blank=True)
    created_at = models.DateTimeField("създадена", auto_now_add=True)
    updated_at = models.DateTimeField("обновена", auto_now=True)

    class Meta:
        ordering = ["-start_at"]
        verbose_name = "резервация"
        verbose_name_plural = "резервации"

    def __str__(self):
        return f"{self.client.full_name} – {self.start_at:%d.%m.%Y %H:%M}"

    @property
    def total_price(self):
        return sum((item.price for item in self.items.all()), start=0)

    @property
    def move_unseen(self):
        return bool(self.moved_at and not self.move_seen_at)

    def note_moved(self, old_start, now=None):
        """Remember a move by the salon. Until the client has seen it, keep the time they knew before the first move."""
        if self.start_at == old_start:
            return
        if not self.move_unseen:
            self.moved_from = old_start
        if self.moved_from == self.start_at:
            # Moved back to the time the client already knows: nothing to tell them.
            self.moved_from = self.moved_at = self.move_seen_at = None
        else:
            self.moved_at = now or timezone.now()
            self.move_seen_at = None
        self.save(update_fields=["moved_from", "moved_at", "move_seen_at", "updated_at"])

    def refresh_time_range(self):
        """Recompute start/end from the items (used after editing items in the admin)."""
        bounds = self.items.aggregate(start=models.Min("start_at"), end=models.Max("end_at"))
        if bounds["start"]:
            self.start_at, self.end_at = bounds["start"], bounds["end"]
            self.save(update_fields=["start_at", "end_at", "updated_at"])


def busy_intervals(start, busy_until, pause_start=None, pause_end=None):
    if pause_start and pause_end and start < pause_start < pause_end < busy_until:
        return [(start, pause_start), (pause_end, busy_until)]
    return [(start, busy_until)]


def overlaps(intervals, start, end):
    return any(a < end and start < b for a, b in intervals)


class BookingItem(models.Model):
    """One service inside a booking, done by one specialist at a specific time."""

    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name="items", verbose_name="резервация")
    service = models.ForeignKey("catalog.Service", on_delete=models.PROTECT, related_name="+", verbose_name="услуга")
    specialist = models.ForeignKey(
        "staff.Specialist", on_delete=models.PROTECT, related_name="booking_items", verbose_name="специалист"
    )
    start_at = models.DateTimeField("начало")
    end_at = models.DateTimeField("край")
    # The specialist stays busy until this time (end + preparation buffer).
    busy_until = models.DateTimeField("зает до")
    # A free gap inside the service (the colour is working): the specialist may take someone else.
    pause_start = models.DateTimeField("пауза от", null=True, blank=True)
    pause_end = models.DateTimeField("пауза до", null=True, blank=True)
    # Snapshots, so later price list changes do not alter past bookings.
    price = models.DecimalField("цена (EUR)", max_digits=8, decimal_places=2)
    duration_minutes = models.PositiveIntegerField("продължителност (мин.)")

    class Meta:
        ordering = ["start_at"]
        indexes = [models.Index(fields=["specialist", "start_at"])]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(end_at__gt=models.F("start_at")), name="booking_item_end_after_start"
            ),
            models.CheckConstraint(
                condition=models.Q(busy_until__gte=models.F("end_at")), name="booking_item_busy_after_end"
            ),
        ]
        verbose_name = "услуга в резервация"
        verbose_name_plural = "услуги в резервацията"

    def __str__(self):
        return f"{self.service} – {self.specialist} ({self.start_at:%H:%M})"

    @property
    def busy_intervals(self):
        """When the specialist is really busy: the whole item, or the two parts around its pause."""
        return busy_intervals(self.start_at, self.busy_until, self.pause_start, self.pause_end)

    def shift(self, delta):
        self.start_at += delta
        self.end_at += delta
        self.busy_until += delta
        if self.pause_start:
            self.pause_start += delta
            self.pause_end += delta

    def clean(self):
        """Admin-side guard against double-booking a specialist."""
        super().clean()
        if not (self.start_at and self.end_at and self.specialist_id):
            return
        if self.end_at <= self.start_at:
            raise ValidationError({"end_at": "Краят трябва да е след началото."})
        busy_until = self.busy_until or self.end_at
        mine = busy_intervals(self.start_at, busy_until, self.pause_start, self.pause_end)
        candidates = (
            BookingItem.objects.filter(
                specialist_id=self.specialist_id,
                booking__status__in=OCCUPYING_STATUSES,
                start_at__lt=busy_until,
                busy_until__gt=self.start_at,
            )
            .exclude(pk=self.pk)
            .exclude(booking_id=self.booking_id)
            .select_related("booking__client")
        )
        clash = next(
            (c for c in candidates if any(overlaps(c.busy_intervals, a, b) for a, b in mine)),
            None,
        )
        if clash:
            raise ValidationError(
                f"{self.specialist} вече е зает(а) в този интервал: {clash.booking.client.full_name}, "
                f"{localtime(clash.start_at):%H:%M}–{localtime(clash.end_at):%H:%M}."
            )


class BookingEvent(models.Model):
    """One line of a booking's history: who booked, moved, cancelled or changed it, and when."""

    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name="events", verbose_name="резервация")
    at = models.DateTimeField("кога", auto_now_add=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
        verbose_name="служител",
    )
    # The name at the time of the change, so the history survives renamed or deleted accounts.
    who = models.CharField("кой", max_length=150)
    text = models.CharField("какво", max_length=255)

    class Meta:
        ordering = ["at", "pk"]
        verbose_name = "промяна"
        verbose_name_plural = "история"

    def __str__(self):
        return f"{self.who}: {self.text}"
