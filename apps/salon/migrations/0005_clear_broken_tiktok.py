from django.db import migrations

# The TikTok profile copied from the old site does not exist (reported 20.12.2026). Cleared until the
# salon sends the right one; the contacts page shows only the networks that have a link.
BROKEN = "https://www.tiktok.com/@sis_esthetics"


def clear(apps, schema_editor):
    apps.get_model("salon", "SalonInfo").objects.filter(tiktok=BROKEN).update(tiktok="")


class Migration(migrations.Migration):
    dependencies = [("salon", "0004_online_blocks")]
    operations = [migrations.RunPython(clear, migrations.RunPython.noop)]
