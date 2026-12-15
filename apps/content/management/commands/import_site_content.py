import json
from datetime import date, datetime, time
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.core.files import File
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.catalog.models import Service, ServiceCategory, ServiceGroup
from apps.content.models import Article, MediaArticle, Page
from apps.salon.models import OpeningHours, SalonInfo
from apps.staff.models import Specialist, SpecialistService, WorkingHours

DEFAULT_DATA_DIR = Path(settings.BASE_DIR) / "data" / "old-site"
DEFAULT_MEDIA_DIR = Path(settings.BASE_DIR) / "data" / "press"
OLD_SITE_UPLOADS = "https://sisesthetics.com/wp-content/uploads/"
MEDIA_TEXT_FIELDS = ["url", "summary", "cover_image_url", "article"]


def read_markdown(path):
    """Split a data file into its JSON header and Markdown body."""
    _, header, body = path.read_text(encoding="utf-8").split("---\n", 2)
    return json.loads(header), body.strip()


def parse_time(value):
    return time.fromisoformat(value)


class Command(BaseCommand):
    help = (
        "Зарежда съдържанието от стария сайт sisesthetics.com: услуги и цени, екип, контакти и работно време, "
        "статии и страници. Може да се пуска многократно: по подразбиране само добавя липсващото."
    )

    def add_arguments(self, parser):
        parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR, help="Папка с данните.")
        parser.add_argument("--media-dir", type=Path, default=DEFAULT_MEDIA_DIR, help="Папка с публикациите в медиите.")
        parser.add_argument(
            "--overwrite",
            action="store_true",
            help="Презаписва и вече съществуващите записи с данните от файловете (промените от админа се губят).",
        )

    @transaction.atomic
    def handle(self, *args, data_dir, media_dir, overwrite, **options):
        if not (data_dir / "catalog.json").exists():
            raise CommandError(f"Няма данни в {data_dir}.")
        self.data_dir = data_dir
        self.overwrite = overwrite
        self.created = {}
        self.hidden = 0
        self.updated = {}

        catalog = json.loads((data_dir / "catalog.json").read_text(encoding="utf-8"))
        specialists = self.load_specialists(catalog)
        self.load_services(catalog, specialists)
        self.load_salon(json.loads((data_dir / "salon.json").read_text(encoding="utf-8")))
        self.load_articles()
        self.load_pages()
        self.load_media_articles(media_dir)

        for label in {**self.created, **self.updated}:
            self.stdout.write(f"{label}: нови {self.created.get(label, 0)}, обновени {self.updated.get(label, 0)}")
        if self.hidden:
            self.stdout.write(f"скрити услуги, които вече ги няма в ценоразписа: {self.hidden}")
        self.stdout.write(self.style.SUCCESS("Съдържанието от стария сайт е заредено."))

    def upsert(self, model, lookup, values):
        obj, created = model.objects.get_or_create(**lookup, defaults=values)
        label = str(model._meta.verbose_name_plural)
        if created:
            self.created[label] = self.created.get(label, 0) + 1
        elif self.overwrite:
            for field, value in values.items():
                setattr(obj, field, value)
            obj.save()
            self.updated[label] = self.updated.get(label, 0) + 1
        return obj

    def load_specialists(self, catalog):
        hours = catalog["specialist_working_hours"]
        specialists = {}
        for order, row in enumerate(catalog["specialists"]):
            specialist = self.upsert(
                Specialist, {"name": row["name"]}, {"title": row["title"], "bio": row["bio"], "order": order}
            )
            if not specialist.photo and row.get("photo"):
                with (self.data_dir / "photos" / row["photo"]).open("rb") as photo:
                    specialist.photo.save(row["photo"], File(photo), save=True)
            # The salon's opening hours as a starting point; the real schedule is edited in the admin.
            if not specialist.working_hours.exists():
                WorkingHours.objects.bulk_create(
                    WorkingHours(
                        specialist=specialist,
                        weekday=h["weekday"],
                        start_time=parse_time(h["start"]),
                        end_time=parse_time(h["end"]),
                    )
                    for h in hours
                )
            specialists[row["name"]] = specialist
        return specialists

    def load_services(self, catalog, specialists):
        for c_order, cat in enumerate(catalog["categories"]):
            category = self.upsert(ServiceCategory, {"slug": cat["slug"]}, {"name": cat["name"], "order": c_order})
            group_ids, service_ids = [], []
            for g_order, grp in enumerate(cat["groups"]):
                group = self.upsert(
                    ServiceGroup,
                    {"category": category, "name": grp["name"]},
                    {"description": grp["description"], "order": g_order, "is_active": True},
                )
                group_ids.append(group.pk)
                for s_order, row in enumerate(grp["services"]):
                    service = self.upsert(
                        Service,
                        {"group": group, "name": row["name"], "option": row.get("option", "")},
                        {
                            "description": row["description"],
                            "price": Decimal(row["price"]),
                            "duration_minutes": row["duration_minutes"],
                            "pause_start_minutes": row.get("pause_start_minutes", 0),
                            "pause_minutes": row.get("pause_minutes", 0),
                            "order": s_order,
                            "is_active": True,
                            "is_online_bookable": row.get("is_online_bookable", True),
                        },
                    )
                    service_ids.append(service.pk)
                    for name in row["specialists"]:
                        own_price = row["price_by_specialist"].get(name)
                        self.upsert(
                            SpecialistService,
                            {"specialist": specialists[name], "service": service},
                            {"price_override": Decimal(own_price) if own_price else None},
                        )
            if self.overwrite:
                # Hide what is no longer on the price list. Kept, not deleted, because past bookings point to it.
                hidden = Service.objects.filter(group__category=category, is_active=True).exclude(pk__in=service_ids)
                hidden_groups = category.groups.filter(is_active=True).exclude(pk__in=group_ids)
                self.hidden += hidden.update(is_active=False)
                hidden_groups.update(is_active=False)

    def load_salon(self, data):
        values = {k: data[k] for k in ["name", "legal_name", "phone", "email", "address", "booking_policy"]}
        values.update({k: data[k] for k in ["facebook", "instagram", "tiktok"]})
        salon = SalonInfo.load()
        if salon is None:
            salon = SalonInfo.objects.create(**values)
            self.created["информация за салона"] = 1
        elif self.overwrite:
            SalonInfo.objects.filter(pk=salon.pk).update(**values)
            salon.opening_hours.all().delete()
            self.updated["информация за салона"] = 1
        else:
            return
        OpeningHours.objects.bulk_create(
            OpeningHours(
                salon=salon, weekday=h["weekday"], start_time=parse_time(h["start"]), end_time=parse_time(h["end"])
            )
            for h in data["opening_hours"]
        )

    def load_articles(self):
        for path in sorted((self.data_dir / "articles").glob("*.md")):
            meta, body = read_markdown(path)
            published_at = datetime.fromisoformat(meta["published_at"])
            if timezone.is_naive(published_at):
                published_at = timezone.make_aware(published_at)
            values = {
                "title": meta["title"],
                "excerpt": meta["excerpt"],
                "body": body,
                "cover_image_url": meta["cover_image_url"],
                "tags": meta["tags"],
                "published_at": published_at,
                "source_url": meta["source_url"],
            }
            article = self.upsert(Article, {"slug": meta["slug"]}, values)
            # Covers that still point to the old site move to the copies served by the new one, even without
            # --overwrite: the old site may go away. A cover chosen in the admin is left alone.
            if (
                not self.overwrite
                and article.cover_image_url.startswith(OLD_SITE_UPLOADS)
                and values["cover_image_url"].startswith("/")
            ):
                article.cover_image_url = values["cover_image_url"]
                article.save(update_fields=["cover_image_url"])
                label = str(Article._meta.verbose_name_plural)
                self.updated[label] = self.updated.get(label, 0) + 1
            # "sync": true in the header keeps the text in step with the file on every run, without --overwrite
            # (e.g. a summary later replaced by the full text the author sent).
            if meta.get("sync") and not self.overwrite:
                changed = [f for f in ("title", "excerpt", "body") if getattr(article, f) != values[f]]
                if changed:
                    for field in changed:
                        setattr(article, field, values[field])
                    article.save(update_fields=changed)
                    label = str(Article._meta.verbose_name_plural)
                    self.updated[label] = self.updated.get(label, 0) + 1

    def load_pages(self):
        for path in sorted((self.data_dir / "pages").glob("*.md")):
            meta, body = read_markdown(path)
            self.upsert(
                Page,
                {"slug": meta["slug"]},
                {"title": meta["title"], "body": body, "source_url": meta["source_url"]},
            )

    def load_media_articles(self, media_dir):
        if not media_dir.is_dir():
            return
        label = str(MediaArticle._meta.verbose_name_plural)
        for path in sorted(media_dir.glob("*.md")):
            if path.name == "README.md":
                continue
            meta, body = read_markdown(path)
            values = {
                "title": meta["title"],
                "outlet": meta["outlet"],
                "outlet_site": meta.get("outlet_site", ""),
                "url": meta.get("url", ""),
                "published_on": date.fromisoformat(meta["published_on"]) if meta.get("published_on") else None,
                "summary": meta.get("summary", ""),
                "cover_image_url": meta.get("cover_image_url", ""),
                "body": body,
                "article": Article.objects.filter(slug=meta.get("article_slug") or None).first(),
            }
            article = self.upsert(MediaArticle, {"slug": meta["slug"]}, values)
            if self.overwrite:
                continue
            # A link or summary found later fills in what is still empty, without touching admin edits. The notes for
            # the assistant are kept in the files, so they always follow them.
            missing = [f for f in MEDIA_TEXT_FIELDS if values[f] and not getattr(article, f)]
            if values["body"] != article.body:
                missing.append("body")
            if missing:
                for field in missing:
                    setattr(article, field, values[field])
                article.save(update_fields=missing)
                self.updated[label] = self.updated.get(label, 0) + 1
