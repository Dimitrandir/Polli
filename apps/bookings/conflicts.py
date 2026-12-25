"""One place that answers "is this specialist already booked then?".

Used when a visit is moved or resized, when time is blocked and in the admin. The availability engine
loads a whole day at once instead, with the same `busy_intervals`.
"""

from itertools import combinations

from .models import OCCUPYING_STATUSES, BookingItem, busy_intervals, overlaps


def work_intervals(item):
    """When the specialist works on this service: without its pause and its preparation buffer."""
    return busy_intervals(item.start_at, item.end_at, item.pause_start, item.pause_end)


def find_clash(specialist_id, intervals, *, exclude_booking=None, statuses=OCCUPYING_STATUSES, with_buffer=True):
    """The first booked service of the specialist that overlaps any of `intervals`, or None.

    Someone booked in the pause of a colouring does not clash with it. `with_buffer=False` ignores
    the preparation time after the booked services.
    """
    first, last = min(a for a, _ in intervals), max(b for _, b in intervals)
    candidates = BookingItem.objects.filter(
        specialist_id=specialist_id, booking__status__in=statuses, start_at__lt=last, busy_until__gt=first
    )
    if exclude_booking is not None:
        candidates = candidates.exclude(booking_id=exclude_booking)
    for item in candidates.select_related("booking__client").order_by("start_at"):
        theirs = item.busy_intervals if with_buffer else work_intervals(item)
        if any(overlaps(theirs, a, b) for a, b in intervals):
            return item
    return None


def same_visit_clash(items):
    """Two services of one visit that the same specialist would have to do at once, or None.

    Like in the availability engine, the buffer of one service may run into the next.
    """
    for one, other in combinations(sorted(items, key=lambda i: i.start_at), 2):
        if one.specialist_id == other.specialist_id and any(
            overlaps(work_intervals(one), a, b) for a, b in work_intervals(other)
        ):
            return one, other
    return None
