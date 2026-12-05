"use client";

import { ArrowRight, X } from "lucide-react";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import type { Category } from "@/lib/api";
import type { SERVICE_TILES } from "@/lib/photos";
import { tileMenu } from "@/lib/services";

import { ServiceRow } from "./ServicesCatalog";

type Tile = (typeof SERVICE_TILES)[number];

const TILE =
  "group relative block aspect-[3/4] w-full overflow-hidden rounded-[1.5rem] bg-surface-2 text-left ring-1 ring-line sm:rounded-[2rem]";

function TileFace({ tile }: { tile: Tile }) {
  return (
    <>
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
    </>
  );
}

/**
 * The photo tiles of the home page. A tile opens a panel with its services and prices, each with its booking
 * button, so visitors stay on the page: a sheet from the bottom on phones, a window in the middle on computers.
 * Without the price list (the API is down) the tiles link to /uslugi as before.
 */
export function ServiceTiles({ tiles, categories }: { tiles: Tile[]; categories: Category[] | null }) {
  const [open, setOpen] = useState<Tile | null>(null);
  return (
    <>
      <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {tiles.map((tile) =>
          categories ? (
            <button
              key={tile.title}
              type="button"
              onClick={() => setOpen(tile)}
              aria-haspopup="dialog"
              className={TILE}
            >
              <TileFace tile={tile} />
            </button>
          ) : (
            <Link key={tile.title} href="/uslugi" className={TILE}>
              <TileFace tile={tile} />
            </Link>
          ),
        )}
      </div>
      <AnimatePresence>
        {open && categories && <TilePanel tile={open} categories={categories} onClose={() => setOpen(null)} />}
      </AnimatePresence>
    </>
  );
}

function TilePanel({ tile, categories, onClose }: { tile: Tile; categories: Category[]; onClose: () => void }) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const drag = useDragControls();
  const groups = tileMenu(categories, tile.sources);

  // Esc closes; the page behind does not scroll; focus starts on the close button and returns to the tile.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-[2rem] bg-bg shadow-2xl ring-1 ring-line sm:max-h-[85vh] sm:max-w-2xl sm:rounded-[2rem]"
        initial={{ y: "100%", opacity: 0.6 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: "100%", opacity: 0 }}
        transition={{ type: "spring", damping: 32, stiffness: 320 }}
        // Pull the sheet down by its top to close it, as on a phone.
        drag="y"
        dragListener={false}
        dragControls={drag}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => (info.offset.y > 110 || info.velocity.y > 600) && onClose()}
      >
        <div
          onPointerDown={(e) => drag.start(e)}
          className="relative h-36 shrink-0 touch-none sm:h-44"
        >
          <Image src={tile.src} alt="" fill unoptimized sizes="(min-width: 640px) 42rem, 100vw" className="object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/10" />
          <span aria-hidden className="absolute left-1/2 top-2.5 h-1.5 w-12 -translate-x-1/2 rounded-full bg-white/70 sm:hidden" />
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Затвори"
            className="absolute right-4 top-4 grid size-10 place-items-center rounded-full bg-black/40 text-white backdrop-blur transition hover:bg-black/60"
          >
            <X className="size-5" />
          </button>
          <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
            <h2 id={titleId} className="font-display text-3xl font-semibold leading-tight text-white sm:text-4xl">
              {tile.title}
            </h2>
          </div>
        </div>

        <div className="overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-8">
          {groups.length === 0 && <p className="py-6 text-ink-soft">В момента няма услуги в тази група.</p>}
          {groups.map(({ group, items }) => (
            <section key={group.id} className="pt-5">
              {groups.length > 1 && (
                <h3 className="text-xs font-semibold uppercase tracking-[0.25em] text-accent">{group.name}</h3>
              )}
              <ul className="divide-y divide-line">
                {items.map((item) => (
                  <ServiceRow key={item.key} item={item} />
                ))}
              </ul>
            </section>
          ))}
          <Link
            href="/uslugi"
            className="group mt-4 inline-flex items-center gap-2 py-2 font-semibold text-ink hover:text-accent"
          >
            Всички услуги и цени
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </motion.div>
    </div>
  );
}
