import type { Metadata } from "next";

import { NotFound } from "@/components/site/NotFound";

import SiteLayout from "./(site)/layout";

export const metadata: Metadata = { title: "Няма такава страница" };

/** Any address outside the known pages; it is not inside the (site) group, so it brings the menu itself. */
export default function RootNotFound() {
  return (
    <SiteLayout>
      <NotFound />
    </SiteLayout>
  );
}
