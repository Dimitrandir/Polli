import { ArrowRight, ArrowUpRight, Leaf, MapPin, Palette, Phone, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { content } from "@/lib/content";
import { PhotoMarquee } from "@/components/site/PhotoMarquee";
import { LOOKS, POLI_PORTRAIT, SERVICE_TILES, STRIP_PHOTOS } from "@/lib/photos";
import { openNowLabel } from "@/lib/site";

const HIGHLIGHTS = [
  { icon: Palette, title: "Колористика", text: "Балеаж, кичури и цвят, създаден за вас от колорист с 25+ години опит." },
  { icon: Leaf, title: "Трихология", text: "Диагностика и терапии за здрава коса и скалп." },
  { icon: Sparkles, title: "Маникюр и педикюр", text: "Гел лак и грижа – дори едновременно с услуга за коса." },
];

function SectionTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-[0.35em] text-accent">{eyebrow}</p>
      <h2 className="mt-4 font-display text-5xl font-semibold leading-[0.95] text-ink sm:text-6xl">{title}</h2>
    </>
  );
}

export default async function Home() {
  const salon = await content.salon();
  const openNow = salon ? openNowLabel(salon.opening_hours) : null;
  return (
    <main className="mx-auto max-w-7xl px-4 sm:px-8">
      {/* The first screen: what the salon is, how to book or call, whether it is open, and its work. */}
      <section className="pb-14 pt-8 sm:pb-20 sm:pt-16">
        <p className="text-xs font-semibold uppercase tracking-[0.35em] text-accent">Салон за красота · София</p>
        <div className="mt-4 grid gap-6 md:mt-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:items-end md:gap-14">
          <div>
            <h1 className="max-w-4xl font-display text-5xl font-semibold leading-[0.95] text-ink sm:text-7xl lg:text-8xl">
              Красотата е в <em className="text-accent">детайла</em>.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-soft sm:mt-6 sm:text-lg">
              Колористика, трихология и маникюр. Изберете услуга, специалист и удобен час – резервацията отнема по-малко
              от минута.
            </p>
          </div>
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-3">
              <Link
                href="/rezervacia"
                className="group inline-flex flex-auto items-center justify-center gap-3 whitespace-nowrap rounded-full bg-ink px-6 py-3.5 font-semibold text-bg shadow-[0_20px_50px_-20px_rgba(34,27,23,0.7)] transition hover:bg-accent hover:text-accent-ink sm:flex-none"
              >
                Запази час
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </Link>
              {salon?.phone && (
                <a
                  href={`tel:${salon.phone.replace(/\s/g, "")}`}
                  className="inline-flex flex-auto items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 py-3.5 font-semibold text-ink ring-1 ring-line transition hover:bg-surface-2 sm:flex-none"
                >
                  <Phone className="size-4" />
                  Обади се
                </a>
              )}
            </div>
            {salon && (
              <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-soft">
                {openNow && (
                  <li className="inline-flex items-center gap-2">
                    <span
                      aria-hidden
                      className={`size-2 rounded-full ${openNow.open ? "bg-success" : "bg-ink-soft/50"}`}
                    />
                    <span className={openNow.open ? "font-semibold text-ink" : undefined}>{openNow.text}</span>
                  </li>
                )}
                <li>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(salon.address)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 hover:text-ink"
                  >
                    <MapPin className="size-4 shrink-0" />
                    {salon.address.replace(/^София\s*\d*,\s*/, "")}
                  </a>
                </li>
                <li>
                  <Link href="/uslugi" className="inline-flex items-center gap-2 font-semibold text-ink hover:text-accent">
                    Услуги и цени
                    <ArrowRight className="size-3.5" />
                  </Link>
                </li>
              </ul>
            )}
          </div>
        </div>
        <div className="mt-6 sm:mt-10">
          <PhotoMarquee
            photos={STRIP_PHOTOS}
            size="sm"
            href={salon?.instagram || undefined}
            label="Още снимки в Instagram – отваря се в нов прозорец"
          />
        </div>
      </section>

      <section className="grid gap-4 pb-24 md:grid-cols-3">
        {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-[2rem] bg-surface/70 p-8 ring-1 ring-line backdrop-blur">
            <Icon className="size-6 text-accent" />
            <h2 className="mt-6 font-display text-3xl font-semibold text-ink">{title}</h2>
            <p className="mt-3 leading-relaxed text-ink-soft">{text}</p>
          </div>
        ))}
      </section>

      <section aria-labelledby="home-services" className="pb-24">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div id="home-services">
            <SectionTitle eyebrow="Услуги" title="Какво правим" />
          </div>
          <Link href="/uslugi" className="group inline-flex items-center gap-2 font-semibold text-ink hover:text-accent">
            Всички услуги и цени
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
        <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {SERVICE_TILES.map((tile) => (
            <Link
              key={tile.title}
              href="/uslugi"
              className="group relative aspect-[3/4] overflow-hidden rounded-[1.5rem] bg-surface-2 ring-1 ring-line sm:rounded-[2rem]"
            >
              <Image
                src={tile.src}
                alt={tile.alt}
                fill
                unoptimized
                sizes="(min-width: 1024px) 33vw, 50vw"
                className="object-cover transition duration-700 group-hover:scale-[1.04]"
              />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent p-4 pt-16 font-display text-2xl font-semibold leading-tight text-white sm:p-6 sm:pt-20 sm:text-3xl">
                {tile.title}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid items-center gap-10 pb-24 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-16">
        <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] bg-surface-2 ring-1 ring-line">
          <Image
            src={POLI_PORTRAIT.src}
            alt={POLI_PORTRAIT.alt}
            fill
            unoptimized
            sizes="(min-width: 768px) 40vw, 100vw"
            className="object-cover object-top"
          />
        </div>
        <div>
          <SectionTitle eyebrow="Колорист · трихолог" title="Павлинка Ботева" />
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-soft">
            Над 25 години в професионалната грижа за косата. Поли създава цвят, който подчертава естествената
            красота, и като сертифициран трихолог мисли за здравето на косата и скалпа.
          </p>
          <div className="mt-8 flex flex-wrap gap-x-8 gap-y-3">
            <Link href="/za-nas" className="group inline-flex items-center gap-2 font-semibold text-ink hover:text-accent">
              Нашият екип
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link href="/statii" className="group inline-flex items-center gap-2 font-semibold text-ink hover:text-accent">
              Статиите на Поли
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="home-looks" className="pb-24">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div id="home-looks">
            <SectionTitle eyebrow="Галерия" title="Визии от салона" />
          </div>
          {salon?.instagram && (
            <a
              href={salon.instagram}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex items-center gap-2 font-semibold text-ink hover:text-accent"
            >
              Още в Instagram
              <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </a>
          )}
        </div>
        <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
          {LOOKS.map((photo, i) => (
            <div
              key={photo.src}
              // The first photo is large; the rest fill the grid around it.
              className={`relative overflow-hidden rounded-[1.5rem] bg-surface-2 ring-1 ring-line ${
                i === 0 ? "col-span-2 row-span-2 aspect-[4/5] md:aspect-auto" : "aspect-[4/5]"
              }`}
            >
              <Image
                src={photo.src}
                alt={photo.alt}
                fill
                unoptimized
                sizes={i === 0 ? "(min-width: 768px) 50vw, 100vw" : "(min-width: 768px) 25vw, 50vw"}
                className="object-cover"
              />
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
