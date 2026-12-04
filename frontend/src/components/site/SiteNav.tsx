import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

export const NAV = [
  { href: "/uslugi", label: "Услуги" },
  { href: "/za-nas", label: "Екип" },
  { href: "/statii", label: "Статии" },
  { href: "/kontakti", label: "Контакти" },
];

/** The salon's own hair care line, sold in its online shop. */
export const PRODUCTS_LINK = { href: "https://innata-bg.com", label: "Продукти" };

const ITEM =
  "whitespace-nowrap rounded-full px-1.5 py-2 text-[13px] font-semibold sm:px-3 sm:text-sm text-ink-soft transition hover:bg-surface-2 hover:text-ink";

export function SiteNav({ className }: { className?: string }) {
  return (
    <nav aria-label="Основно меню" className={className}>
      {NAV.map(({ href, label }) => (
        <Link key={href} href={href} className={ITEM}>
          {label}
        </Link>
      ))}
      <a
        href={PRODUCTS_LINK.href}
        target="_blank"
        rel="noopener noreferrer"
        title="Козметиката за коса INNATA – отваря се в нов прозорец"
        className={`${ITEM} inline-flex items-center gap-1`}
      >
        {PRODUCTS_LINK.label}
        <ArrowUpRight aria-hidden className="size-3.5" />
      </a>
    </nav>
  );
}
