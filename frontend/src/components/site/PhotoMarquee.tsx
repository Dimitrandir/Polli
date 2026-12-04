import Image from "next/image";

import type { Photo } from "@/lib/photos";

const SIZES = {
  sm: { box: "w-24 sm:w-32", sizes: "128px" },
  md: { box: "w-32 sm:w-44", sizes: "176px" },
} as const;

/**
 * An endless strip of photos that slowly moves sideways and stops while the pointer is over it.
 * The list is drawn twice so the loop has no seam; the copy is hidden from screen readers.
 * With "reduce motion" turned on, it stays still and scrolls by hand instead.
 * With `href` (e.g. the salon's Instagram), the whole strip is one link that opens in a new tab.
 */
export function PhotoMarquee({
  photos,
  seconds = 90,
  size = "md",
  href,
  label,
}: {
  photos: Photo[];
  seconds?: number;
  size?: keyof typeof SIZES;
  href?: string;
  label?: string;
}) {
  const { box, sizes } = SIZES[size];
  const track = (
    <div
      className="marquee-track flex w-max gap-2 sm:gap-3 group-hover:[animation-play-state:paused] group-focus-visible:[animation-play-state:paused]"
      style={{ animationDuration: `${seconds}s` }}
    >
      {[false, true].map((copy) =>
        photos.map((photo) => (
          <div
            key={`${copy ? "copy-" : ""}${photo.src}`}
            aria-hidden={copy || undefined}
            className={`relative aspect-[4/5] shrink-0 overflow-hidden rounded-xl bg-surface-2 ring-1 ring-line ${box}`}
          >
            <Image
              src={photo.src}
              alt={copy || href ? "" : photo.alt}
              fill
              unoptimized
              // The strip is in the first screen, so its first photos load right away.
              loading={copy ? "lazy" : "eager"}
              sizes={sizes}
              className="object-cover transition duration-500 group-hover:brightness-95"
            />
          </div>
        )),
      )}
    </div>
  );
  const frame = "marquee group -mx-4 block overflow-hidden sm:-mx-8 motion-reduce:overflow-x-auto";
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} className={frame}>
      {track}
    </a>
  ) : (
    <div className={frame}>{track}</div>
  );
}
