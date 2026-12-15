"""Colouring: 30 min applying the colour, 30 min free while it works, 30 min rinsing (15.12.2026).

The salon asked for this: the specialist may take another client in the middle half hour.
The visit is 1 h 30 min (the half hour of waiting included); only services still at the old 1 h are changed.
"""

from django.db import migrations

COLOURING = ["Боядисване с амонячна боя", "Боядисване с безамонячна боя"]
OLD, NEW = 60, 90


def add_pause(apps, schema_editor):
    Service = apps.get_model("catalog", "Service")
    SpecialistService = apps.get_model("staff", "SpecialistService")
    services = Service.objects.filter(name__in=COLOURING, pause_minutes=0)
    for service in services:
        if service.duration_minutes == OLD:
            service.duration_minutes = NEW
        if service.duration_minutes < NEW:
            continue
        service.pause_start_minutes, service.pause_minutes = 30, 30
        service.save(update_fields=["duration_minutes", "pause_start_minutes", "pause_minutes"])
        SpecialistService.objects.filter(service=service, duration_override=OLD).update(duration_override=NEW)


def remove_pause(apps, schema_editor):
    Service = apps.get_model("catalog", "Service")
    Service.objects.filter(name__in=COLOURING, pause_start_minutes=30, pause_minutes=30).update(
        pause_start_minutes=0, pause_minutes=0
    )


class Migration(migrations.Migration):
    dependencies = [
        ("catalog", "0005_service_pause"),
        ("staff", "0003_specialist_color"),
    ]

    operations = [migrations.RunPython(add_pause, remove_pause)]
