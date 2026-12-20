import type { Metadata } from "next";

import { VisitFromQr } from "@/components/booking/VisitFromQr";

export const metadata: Metadata = { title: "Вашият час", robots: { index: false } };

export default async function VisitPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ svarzhi?: string }>;
}) {
  const { token } = await params;
  const { svarzhi } = await searchParams;
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:px-8 sm:py-16">
      <VisitFromQr token={token} linkOnLoad={svarzhi === "1"} />
    </main>
  );
}
