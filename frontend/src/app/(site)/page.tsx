import { ArrowRight, ArrowUpRight, Leaf, Palette, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { content } from "@/lib/content";
import { LOOKS, MORE_LOOKS, POLI_PORTRAIT, SALON_MOMENTS, SALON_VIDEO, SERVICE_TILES } from "@/lib/photos";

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
  return (
    <main className="mx-auto max-w-7xl px-4 sm:px-8">
      <section className="grid items-center gap-10 py-14 sm:py-20 md:min-h-[78dvh] md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:gap-14">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.35em] text-accent">Салон за красота · София</p>
          <h1 className="mt-6 max-w-4xl font-display text-6xl font-semibold leading-[0.95] text-ink sm:text-8xl">
            Красотата е в <em className="text-accent">детайла</em>.
          </h1>
          <p className="mt-8 max-w-xl text-lg leading-relaxed text-ink-soft">
            Изберете услуга, специалист и удобен час – резервацията отнема по-малко от минута.
          </p>
          <div className="mt-10 flex flex-wrap gap-4">
            <Link
              href="/rezervacia"
              className="group inline-flex items-center gap-3 rounded-full bg-ink px-8 py-4 font-semibold text-bg shadow-[0_20px_50px_-20px_rgba(34,27,23,0.7)] transition hover:bg-accent hover:text-accent-ink"
            >
              Запази час
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link
              href="/uslugi"
              className="inline-flex items-center gap-3 rounded-full px-8 py-4 font-semibold text-ink ring-1 ring-line transition hover:bg-surface-2"
            >
              Услуги и цени
            </Link>
          </div>
        </div>
        <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] bg-surface-2 ring-1 ring-line shadow-[0_40px_80px_-40px_rgba(34,27,23,0.6)]">
          {/* A still frame for people who prefer less motion; the video plays for everyone else. */}
          <Image
            src={SALON_VIDEO.poster}
            alt="Грижа за косата в салона"
            fill
            unoptimized
            priority
            sizes="(min-width: 768px) 40vw, 100vw"
            className="object-cover"
          />
          <video
            className="absolute inset-0 size-full object-cover motion-reduce:hidden"
            src={SALON_VIDEO.src}
            poster={SALON_VIDEO.poster}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-hidden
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
        <div className="-mx-4 mt-3 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:-mx-8 sm:mt-4 sm:gap-4 sm:px-8">
          {[...MORE_LOOKS, ...SALON_MOMENTS].map((photo) => (
            <div
              key={photo.src}
              className="relative aspect-[3/4] w-40 shrink-0 snap-start overflow-hidden rounded-[1.5rem] bg-surface-2 ring-1 ring-line sm:w-56"
            >
              <Image src={photo.src} alt={photo.alt} fill unoptimized sizes="224px" className="object-cover" />
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
