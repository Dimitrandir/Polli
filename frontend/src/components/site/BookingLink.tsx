"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";

import { NEW_BOOKING_EVENT } from "@/lib/site";

/**
 * A link to /rezervacia. On /rezervacia itself a plain link changes nothing (same address), so after a
 * booking "Запази час" looked dead; there it tells the wizard to start a new booking instead.
 */
export function BookingLink(props: Omit<ComponentProps<typeof Link>, "href">) {
  const pathname = usePathname();
  return (
    <Link
      {...props}
      href="/rezervacia"
      onClick={(e) => {
        props.onClick?.(e);
        if (pathname === "/rezervacia" && !e.defaultPrevented) {
          e.preventDefault();
          window.dispatchEvent(new Event(NEW_BOOKING_EVENT));
          window.scrollTo({ top: 0 });
        }
      }}
    />
  );
}
