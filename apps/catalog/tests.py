from importlib import import_module

from django.apps import apps
from django.test import TestCase

from .models import Service, ServiceCategory, ServiceGroup

split_nails = import_module("apps.catalog.migrations.0004_nails_manicure_pedicure").split_nails


class SplitNailsMigrationTests(TestCase):
    """The nails groups as they were in Studio24 become "Маникюр" and "Педикюр"."""

    def test_services_move_and_old_groups_go(self):
        nails = ServiceCategory.objects.create(name="Нокти", slug="nokti")
        gel = ServiceGroup.objects.create(category=nails, name="Гел лак", description="Красотата", order=0)
        both = ServiceGroup.objects.create(category=nails, name="Маникюр и педикюр", order=1)
        deco = ServiceGroup.objects.create(category=nails, name="Декорации на нокти", order=2)
        other = ServiceGroup.objects.create(category=nails, name="Други услуги", order=5)

        def add(group, name):
            return Service.objects.create(group=group, name=name, price=10, duration_minutes=30)

        gel_manicure = add(gel, "Маникюр с гел лак")
        gel_pedicure = add(gel, "Педикюр с гел лак")
        add(gel, "Сваляне на гел лак")
        classic_pedicure = add(both, "Класически педикюр")
        add(deco, "Базови декорации")
        massage = add(other, "Добавка точков масаж на ходила")

        split_nails(apps, None)

        groups = {g.name: g for g in ServiceGroup.objects.filter(category=nails)}
        self.assertEqual(sorted(groups), ["Други услуги", "Маникюр", "Педикюр"])
        self.assertEqual([groups[n].order for n in ["Маникюр", "Педикюр", "Други услуги"]], [0, 1, 2])
        self.assertEqual(groups["Маникюр"].description, "Красотата")
        self.assertEqual(
            list(groups["Маникюр"].services.values_list("name", flat=True)),
            ["Маникюр с гел лак", "Сваляне на гел лак", "Базови декорации"],
        )
        self.assertEqual(
            list(groups["Педикюр"].services.values_list("name", flat=True)),
            ["Педикюр с гел лак", "Класически педикюр"],
        )
        # The same rows move, so prices, specialists and past visits stay with them.
        self.assertEqual(Service.objects.get(pk=gel_manicure.pk).group, groups["Маникюр"])
        self.assertEqual(Service.objects.get(pk=gel_pedicure.pk).group, groups["Педикюр"])
        self.assertEqual(Service.objects.get(pk=classic_pedicure.pk).group, groups["Педикюр"])
        self.assertEqual(Service.objects.get(pk=massage.pk).group, other)

    def test_nothing_to_do_without_the_old_groups(self):
        split_nails(apps, None)
        self.assertFalse(ServiceGroup.objects.exists())
