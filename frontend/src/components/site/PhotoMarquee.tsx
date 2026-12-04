import Image from "next/image";

import type { Photo } from "@/lib/photos";

/**
 * An endless strip of photos that slowly moves sideways and stops while the pointer is over it.
 * The list is drawn twice so the loop has no seam; the copy is hidden from screen readers.
 * With "reduce motion" turned on, it stays still and scrolls by hand instead.
 */
export function PhotoMarquee({ photos, seconds = 60 }: { photos: Photo[]; seconds?: number }) {
  return (
    <div className="marquee group -mx-4 overflow-hidden sm:-mx-8 motion-reduce:overflow-x-auto">
      <div
        className="marquee-track flex w-max gap-3 sm:gap-4 group-hover:[animation-play-state:paused]"
        style={{ animationDuration: `${seconds}s` }}
      >
        {[false, true].map((copy) =>
          photos.map((photo) => (
            <div
              key={`${copy ? "copy-" : ""}${photo.src}`}
              aria-hidden={copy || undefined}
              className="relative aspect-[4/5] w-32 shrink-0 overflow-hidden rounded-2xl bg-surface-2 ring-1 ring-line sm:w-44"
            >
              <Image
                src={photo.src}
                alt={copy ? "" : photo.alt}
                fill
                unoptimized
                loading="lazy"
                sizes="176px"
                className="object-cover"
              />
            </div>
          )),
        )}
      </div>
    </div>
  );
}
