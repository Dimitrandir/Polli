import shutil
import tempfile
from decimal import Decimal
from io import StringIO

from django.core.management import call_command
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from apps.catalog.models import Service, ServiceCategory, ServiceGroup
from apps.content.models import Article, MediaArticle, Page
from apps.salon.models import SalonInfo
from apps.staff.models import Specialist, SpecialistService


class ImportSiteContentTests(TestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.media_root = tempfile.mkdtemp()
        cls.media = override_settings(MEDIA_ROOT=cls.media_root)
        cls.media.enable()

    @classmethod
    def tearDownClass(cls):
        cls.media.disable()
        shutil.rmtree(cls.media_root, ignore_errors=True)
        super().tearDownClass()

    def run_import(self, *args):
        call_command("import_site_content", *args, stdout=StringIO())

    def counts(self):
        return [
            m.objects.count()
            for m in [ServiceCategory, ServiceGroup, Service, Specialist, SpecialistService, Article, Page, SalonInfo]
        ]

    def test_loads_the_whole_site(self):
        self.run_import()
        self.assertEqual(self.counts(), [2, 7, 67, 3, 103, 40, 3, 1])

        poli = Specialist.objects.get(name="Павлинка Ботева")
        self.assertEqual(poli.title, "Колорист, трихолог")
        self.assertTrue(poli.photo.name.startswith("specialists/"))
        self.assertEqual(poli.working_hours.count(), 6)

        cut = Service.objects.get(name="Дамско подстригване + сешоар")
        self.assertEqual(cut.price, Decimal("40.00"))
        self.assertEqual(cut.duration_minutes, 60)
        prices = {ss.specialist.name: ss.price for ss in cut.specialist_services.all()}
        self.assertEqual(prices, {"Павлинка Ботева": Decimal("40.00"), "Радослав Матев": Decimal("40.00")})
        long_colour = Service.objects.get(name="Боядисване с амонячна боя", option="на дълга коса")
        self.assertEqual(long_colour.display_name, "Боядисване с амонячна боя - на дълга коса")
        self.assertEqual(Service.objects.filter(name="Боядисване с амонячна боя").count(), 3)
        decorations = Service.objects.get(name="Базови декорации", option="на 6 нокътя")
        self.assertEqual((decorations.price, decorations.duration_minutes), (Decimal("3.07"), 10))
        self.assertTrue(decorations.is_online_bookable)

        salon = SalonInfo.load()
        self.assertEqual(salon.phone, "+359 896 034 640")
        self.assertEqual([h.weekday for h in salon.opening_hours.all()], [0, 1, 2, 3, 4, 5])

    def test_running_again_keeps_admin_changes(self):
        self.run_import()
        Service.objects.filter(name="Мъжко подстригване").update(price=Decimal("25.00"))
        self.run_import()
        self.assertEqual(self.counts(), [2, 7, 67, 3, 103, 40, 3, 1])
        self.assertEqual(Service.objects.get(name="Мъжко подстригване").price, Decimal("25.00"))

        self.run_import("--overwrite")
        self.assertEqual(self.counts(), [2, 7, 67, 3, 103, 40, 3, 1])
        self.assertEqual(Service.objects.get(name="Мъжко подстригване").price, Decimal("20.00"))
        self.assertEqual(SalonInfo.load().opening_hours.count(), 6)

    def test_overwrite_hides_services_that_are_no_longer_offered(self):
        self.run_import()
        old = Service.objects.create(
            group=ServiceGroup.objects.get(name="Терапии за коса"), name="Стара терапия", price=10, duration_minutes=30
        )
        old_group = ServiceGroup.objects.create(category=ServiceCategory.objects.get(slug="kosa"), name="Стара група")
        self.run_import()
        old.refresh_from_db()
        self.assertTrue(old.is_active)

        self.run_import("--overwrite")
        old.refresh_from_db()
        old_group.refresh_from_db()
        self.assertFalse(old.is_active)
        self.assertFalse(old_group.is_active)
        self.assertTrue(Service.objects.get(name="Мъжко подстригване").is_active)

    def test_api_serves_the_content(self):
        self.run_import()
        api = APIClient()

        salon = api.get(reverse("api:salon")).json()
        self.assertEqual(salon["address"], "София 1000, ж.к. Стрелбище, ул. Тулча 37")
        self.assertEqual(salon["opening_hours"][5], {"weekday": 5, "start_time": "10:00", "end_time": "17:00"})

        articles = api.get(reverse("api:article-list")).json()
        self.assertEqual(len(articles), 40)
        self.assertNotIn("body", articles[0])
        self.assertGreaterEqual(articles[0]["published_at"], articles[-1]["published_at"])

        slug = "8-ekspertni-nachina-za-zashtita-na-kosata-ot-presa-masha-seshoar"
        article = api.get(reverse("api:article-detail", args=[slug])).json()
        self.assertIn("## Какво е топлинно увреждане?", article["body"])
        tagged = api.get(reverse("api:article-list"), {"tag": "термозащита"}).json()
        self.assertIn(slug, [a["slug"] for a in tagged])

        page = api.get(reverse("api:page-detail", args=["obshti-usloviya"])).json()
        self.assertEqual(page["title"], "Общи условия")

        team = api.get(reverse("api:specialist-list")).json()
        self.assertEqual([s["name"] for s in team], ["Павлинка Ботева", "Радослав Матев", "Бела Тодорова"])
        self.assertIn("/media/specialists/", team[0]["photo"])

    def test_covers_on_the_old_site_move_to_local_copies_on_rerun(self):
        self.run_import()
        slug = "8-ekspertni-nachina-za-zashtita-na-kosata-ot-presa-masha-seshoar"
        article = Article.objects.get(slug=slug)
        self.assertTrue(article.cover_image_url.startswith("/articles/"))
        self.assertFalse(Article.objects.filter(cover_image_url__contains="sisesthetics.com").exists())

        # A database filled before the copies existed still points to the old site.
        old_cover = "https://sisesthetics.com/wp-content/uploads/2025/09/poli-boteva-blog-images-12.09-3.jpg"
        Article.objects.filter(slug=slug).update(cover_image_url=old_cover)
        Article.objects.filter(slug="как-да-обичаме-косата-си-правилно").update(cover_image_url="/media/moya.jpg")
        self.run_import()
        self.assertEqual(Article.objects.get(slug=slug).cover_image_url, article.cover_image_url)
        # A cover chosen in the admin stays.
        self.assertEqual(
            Article.objects.get(slug="как-да-обичаме-косата-си-правилно").cover_image_url, "/media/moya.jpg"
        )

    def test_full_text_from_the_author_replaces_the_summary_on_rerun(self):
        self.run_import()
        # An article marked "sync" follows its file: the server picks up the full text without --overwrite.
        Article.objects.filter(slug="poli-boteva-fitwell-omaznyavane-prez-lyatoto").update(body="кратък преразказ")
        Article.objects.filter(slug="8-ekspertni-nachina-za-zashtita-na-kosata-ot-presa-masha-seshoar").update(
            body="редакция в админа"
        )
        self.run_import()
        fitwell = Article.objects.get(slug="poli-boteva-fitwell-omaznyavane-prez-lyatoto")
        self.assertIn("Остани със здрава и красива коса", fitwell.body)
        # Articles without the flag keep what was edited in the admin.
        plain = Article.objects.get(slug="8-ekspertni-nachina-za-zashtita-na-kosata-ot-presa-masha-seshoar")
        self.assertEqual(plain.body, "редакция в админа")

    def test_unpublished_article_is_hidden(self):
        self.run_import()
        Article.objects.update(is_published=False)
        self.assertEqual(APIClient().get(reverse("api:article-list")).json(), [])

    def test_loads_poli_in_the_media(self):
        self.run_import()
        self.assertEqual(MediaArticle.objects.count(), 19)
        # Every link to one of our own articles resolves: those interviews are already written up in /statii.
        self.assertEqual(MediaArticle.objects.exclude(article=None).count(), 19)
        vibes = MediaArticle.objects.get(slug="vibes-pricheskata-e-brand")
        self.assertEqual(vibes.article.slug, "поли-ботева-във-vibes-прическата-е-истинск")
        profit = MediaArticle.objects.get(slug="profit-izvan-klisheto")
        self.assertEqual(profit.article.slug, "poli-boteva-profit-izvan-klisheto")
        self.assertTrue(profit.body.startswith("## "))
        self.assertEqual(str(profit.published_on), "2024-10-26")
        self.assertEqual(profit.cover_image_url, "/press/profit.jpg")

        media = APIClient().get(reverse("api:media-article-list")).json()
        self.assertEqual(len(media), 19)
        # A publication without a link stays off the site; the notes never leave the backend.
        MediaArticle.objects.filter(slug="profit-izvan-klisheto").update(url="")
        slugs = [m["slug"] for m in APIClient().get(reverse("api:media-article-list")).json()]
        self.assertEqual(len(slugs), 18)
        self.assertNotIn("profit-izvan-klisheto", slugs)
        self.assertNotIn("body", media[0])
        self.assertEqual(media[0]["published_on"], "2026-10-08")  # newest first
        self.assertEqual(media[0]["article_slug"], "poli-boteva-inews-maska-ili-balsam")

    def test_media_found_later_fills_in_without_touching_admin_edits(self):
        self.run_import()
        MediaArticle.objects.filter(slug="profit-izvan-klisheto").update(
            url="", summary="Редактирано в админа", body="стари бележки"
        )
        self.run_import()
        profit = MediaArticle.objects.get(slug="profit-izvan-klisheto")
        self.assertEqual(profit.url, "https://profit.bg/article/2024102419063827405")
        self.assertEqual(profit.summary, "Редактирано в админа")
        # The assistant's notes live in data/press and follow the files.
        self.assertIn("Hair Academy", profit.body)
