import Link from "next/link";

import { content } from "@/lib/content";
import { mapsHref, openingHoursRows } from "@/lib/site";

import { Logo } from "./Logo";
import { NAV, PRODUCTS_LINK } from "./SiteNav";

/** Rows at least 40px tall, so a finger hits the right one. */
const LINK = "inline-flex min-h-10 items-center hover:text-ink";

export async function SiteFooter() {
  const salon = await content.salon();
  return (
    <footer className="mt-24 border-t border-line/60">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 text-sm text-ink-soft sm:grid-cols-3 sm:px-8">
        <div>
          <Logo className="h-auto w-24 text-ink" title={salon?.name ?? "SIS Esthetics Hair"} />
          {salon && (
            <address className="mt-2 not-italic">
              <p>
                <a href={mapsHref(salon)} target="_blank" rel="noopener noreferrer" className={LINK}>
                  {salon.address}
                </a>
              </p>
              <p>
                <a href={`tel:${salon.phone.replace(/\s/g, "")}`} className={LINK}>
                  {salon.phone}
                </a>
              </p>
              {salon.email && (
                <p>
                  <a href={`mailto:${salon.email}`} className={LINK}>
                    {salon.email}
                  </a>
                </p>
              )}
            </address>
          )}
        </div>
        {salon && (
          <div>
            <p className="font-semibold text-ink">Работно време</p>
            <dl className="mt-4 space-y-1">
              {openingHoursRows(salon.opening_hours).map(({ days, time }) => (
                <div key={days} className="flex gap-2">
                  <dt>{days}:</dt>
                  <dd>{time}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        <div className="flex flex-col items-start">
          {NAV.map(({ href, label }) => (
            <Link key={href} href={href} className={LINK}>
              {label}
            </Link>
          ))}
          <a href={PRODUCTS_LINK.href} target="_blank" rel="noopener noreferrer" className={LINK}>
            {PRODUCTS_LINK.label} INNATA
          </a>
          <Link href="/obshti-usloviya" className={LINK}>
            Общи условия
          </Link>
          <Link href="/poveritelnost" className={LINK}>
            Поверителност
          </Link>
        </div>
      </div>
    </footer>
  );
}
