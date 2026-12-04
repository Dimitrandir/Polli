"use client";

import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useId } from "react";

/**
 * A card whose header is a button that shows or hides the content below it.
 * The header goes inside the button, so it must be inline content (spans). `below` sits under the header and the
 * arrow, across the whole width of the card, and is also part of the button.
 */
export function Collapsible({
  open,
  onToggle,
  header,
  below,
  children,
  className,
}: {
  open: boolean;
  onToggle: () => void;
  header: ReactNode;
  below?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const contentId = useId();
  return (
    <div className={className}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={contentId}
        className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 text-left"
      >
        <span className="block min-w-0 flex-1">{header}</span>
        <span
          className={clsx(
            "mt-1 grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-ink transition-all duration-300 group-hover:bg-ink group-hover:text-bg",
            open && "rotate-180",
          )}
        >
          <ChevronDown className="size-4" strokeWidth={2.5} />
        </span>
        {below && <span className="col-span-2 block">{below}</span>}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={contentId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className="overflow-hidden"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
