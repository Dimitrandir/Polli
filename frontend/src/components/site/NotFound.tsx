import { ArrowRight, Phone } from "lucide-react";
import Link from "next/link";

import { content } from "@/lib/content";

/** Shown for an address that does not exist: what happened and the ways to go on. */
export async function NotFound() {
  const salon = await content.salon();
  return (
    <main className="mx-auto max-w-3xl px-4 py-20 sm:px-8 sm:py-28">
      <h1 className="font-display text-5xl font-semibold leading-tight text-ink sm:text-6xl">Няма такава страница</h1>
      <p className="mt-4 max-w-xl text-lg text-ink-soft">
        Адресът е сгрешен или страницата е преместена. Можете да запазите час или да разгледате услугите.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/rezervacia"
          className="inline-flex items-center gap-3 rounded-full bg-ink px-6 py-3.5 font-semibold text-bg transition hover:bg-accent hover:text-accent-ink"
        >
          Запази час <ArrowRight className="size-4" />
        </Link>
        <Link
          href="/uslugi"
          className="inline-flex items-center rounded-full px-6 py-3.5 font-semibold text-ink ring-1 ring-line transition hover:bg-surface-2"
        >
          Услуги и цени
        </Link>
        {salon?.phone && (
          <a
            href={`tel:${salon.phone.replace(/\s/g, "")}`}
            className="inline-flex items-center gap-2 rounded-full px-6 py-3.5 font-semibold text-ink ring-1 ring-line transition hover:bg-surface-2"
          >
            <Phone className="size-4" /> {salon.phone}
          </a>
        )}
      </div>
    </main>
  );
}
