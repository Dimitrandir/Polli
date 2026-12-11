"""Nails: one group for the hands ("Маникюр") and one for the feet ("Педикюр").

The salon asked for this (11.12.2026): a client looking for a gel pedicure looks under "Педикюр", not under
"Гел лак". Services move with their prices, specialists and history; the emptied groups are removed.
"""

from django.db import migrations

OLD_GROUPS = ["Гел лак", "Ноктопластика", "Маникюр и педикюр", "Декорации на нокти"]
MANICURE, PEDICURE, OTHER = "Маникюр", "Педикюр", "Други услуги"


def split_nails(apps, schema_editor):
    ServiceCategory = apps.get_model("catalog", "ServiceCategory")
    ServiceGroup = apps.get_model("catalog", "ServiceGroup")
    Service = apps.get_model("catalog", "Service")

    category = ServiceCategory.objects.filter(slug="nokti").first()
    if category is None:
        return
    old = list(ServiceGroup.objects.filter(category=category, name__in=OLD_GROUPS))
    if not old:
        return
    old.sort(key=lambda g: (OLD_GROUPS.index(g.name), g.pk))
    description = next((g.description for g in old if g.description), "")

    def group(name, order):
        g, _ = ServiceGroup.objects.get_or_create(
            category=category, name=name, defaults={"description": description, "order": order}
        )
        g.order, g.is_active = order, True
        g.save(update_fields=["order", "is_active"])
        return g

    manicure, pedicure = group(MANICURE, 0), group(PEDICURE, 1)
    ServiceGroup.objects.filter(category=category, name=OTHER).update(order=2)

    counters = {manicure.pk: manicure.services.count(), pedicure.pk: pedicure.services.count()}
    for g in old:
        for service in Service.objects.filter(group=g).order_by("order", "name", "pk"):
            target = pedicure if "педикюр" in service.name.lower() else manicure
            service.group = target
            service.order = counters[target.pk]
            counters[target.pk] += 1
            service.save(update_fields=["group", "order"])
        g.delete()


class Migration(migrations.Migration):
    dependencies = [("catalog", "0003_service_option")]

    operations = [migrations.RunPython(split_nails, migrations.RunPython.noop)]
