from django.core.validators import MinValueValidator
from django.db import models


class ServiceCategory(models.Model):
    """Top level of the menu, e.g. "Коса" or "Нокти"."""

    name = models.CharField("име", max_length=100)
    slug = models.SlugField("slug", max_length=100, unique=True)
    order = models.PositiveIntegerField("подредба", default=0)
    is_active = models.BooleanField("активна", default=True)

    class Meta:
        ordering = ["order", "name"]
        verbose_name = "категория"
        verbose_name_plural = "категории"

    def __str__(self):
        return self.name


class ServiceGroup(models.Model):
    """A group of related services inside a category, e.g. "Гел лак"."""

    category = models.ForeignKey(
        ServiceCategory, on_delete=models.CASCADE, related_name="groups", verbose_name="категория"
    )
    name = models.CharField("име", max_length=100)
    description = models.TextField("описание", blank=True)
    order = models.PositiveIntegerField("подредба", default=0)
    is_active = models.BooleanField("активна", default=True)

    class Meta:
        ordering = ["category__order", "order", "name"]
        verbose_name = "група услуги"
        verbose_name_plural = "групи услуги"

    def __str__(self):
        return f"{self.category} / {self.name}"


class Service(models.Model):
    group = models.ForeignKey(ServiceGroup, on_delete=models.PROTECT, related_name="services", verbose_name="група")
    name = models.CharField("име", max_length=200)
    option = models.CharField(
        "опция",
        max_length=100,
        blank=True,
        help_text="Вариант на услугата, напр. „на дълга коса“. Услугите с едно и също име в групата "
        "се показват като една услуга с избор на опция.",
    )
    description = models.TextField("описание", blank=True)
    price = models.DecimalField("цена (EUR)", max_digits=8, decimal_places=2, validators=[MinValueValidator(0)])
    duration_minutes = models.PositiveIntegerField("продължителност (мин.)", validators=[MinValueValidator(5)])
    buffer_minutes = models.PositiveIntegerField(
        "време за подготовка след услугата (мин.)",
        default=0,
        help_text="Време, в което специалистът остава зает след края на услугата (почистване, подготовка).",
    )
    pause_start_minutes = models.PositiveIntegerField(
        "пауза от минута",
        default=0,
        help_text="След колко минути от началото започва паузата (напр. 30 при боядисване). 0 = без пауза.",
    )
    pause_minutes = models.PositiveIntegerField(
        "пауза (мин.)",
        default=0,
        help_text="Колко минути в средата на услугата специалистът е свободен (докато боята действа) "
        "и може да поеме друг клиент. Продължителността включва паузата.",
    )
    resources = models.ManyToManyField(
        "staff.Resource",
        blank=True,
        related_name="services",
        verbose_name="необходими ресурси",
        help_text="Работни места или уреди, които услугата заема (напр. мивка, маникюрна маса).",
    )
    order = models.PositiveIntegerField("подредба", default=0)
    is_active = models.BooleanField("активна", default=True)
    is_online_bookable = models.BooleanField(
        "онлайн резервация", default=True, help_text="Ако е изключено, услугата се записва само от салона."
    )

    class Meta:
        ordering = ["group__category__order", "group__order", "order", "name"]
        verbose_name = "услуга"
        verbose_name_plural = "услуги"

    def __str__(self):
        return self.display_name

    def pause_for(self, duration):
        """(offset, length) of the free gap inside a visit of `duration` minutes, or None.

        The gap is kept only when some work is left after it (a shortened visit loses it).
        """
        start, length = self.pause_start_minutes, self.pause_minutes
        if not (start and length) or start + length >= duration:
            return None
        return start, length

    @property
    def display_name(self):
        """Name and option, e.g. "Кичури - на цялата коса"; just the name when there is no option."""
        return f"{self.name} - {self.option}" if self.option else self.name
