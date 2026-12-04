// The salon's own photos, taken from the old site (sisesthetics.com) and served from /public.
// To add a photo: put it under public/photos/ and list it here. Keep files around 1400 px on the long side
// and without EXIF data (phone photos can carry the location).

export type Photo = { src: string; alt: string };

/** One tile per kind of service on the home page; each opens the price list. */
export const SERVICE_TILES: (Photo & { title: string })[] = [
  { title: "Подстригване", src: "/photos/salon/podstrigvane-1.jpg", alt: "Подстригване в салона" },
  { title: "Боядисване и кичури", src: "/photos/salon/boyadisvane-1.jpg", alt: "Нанасяне на боя за коса" },
  { title: "Терапии за коса", src: "/photos/salon/terapiya-3.jpg", alt: "Терапия за коса на мивката" },
  { title: "Прически и стайлинг", src: "/photos/salon/pricheska-1.jpg", alt: "Прическа в салона" },
  { title: "Маникюр", src: "/photos/salon/manikyur-2.jpg", alt: "Маникюр в салона" },
  { title: "Педикюр", src: "/photos/salon/pedikyur-1.jpg", alt: "Педикюр в салона" },
];

/**
 * Finished looks (from the articles about this season's cuts and colour by skin tone). The first five fill the
 * gallery grid, the first one large; the rest open the strip below it.
 */
export const LOOKS: Photo[] = [
  { src: "/photos/looks/studen-ten.jpg", alt: "Сребристо-сива коса за студен тен" },
  { src: "/photos/looks/boho.jpg", alt: "Бохо вълни на тъмна коса" },
  { src: "/photos/looks/bixie.jpg", alt: "Медна bixie прическа" },
  { src: "/photos/looks/neutralen-ten.jpg", alt: "Кестенява коса на меки вълни" },
  { src: "/photos/looks/wispy.jpg", alt: "Дълга коса с wispy бретон" },
];

export const MORE_LOOKS: Photo[] = [
  { src: "/photos/looks/90s.jpg", alt: "Руси вълни в стил 90-те" },
  { src: "/photos/looks/topal-ten.jpg", alt: "Праскован и меден цвят за топъл тен" },
];

/** Moments from the salon, shown as a strip under the gallery. */
export const SALON_MOMENTS: Photo[] = [
  { src: "/photos/salon/boyadisvane-2.jpg", alt: "Боядисване на корените" },
  { src: "/photos/salon/stayling-2.jpg", alt: "Къдрене с маша" },
  { src: "/photos/salon/terapiya-1.jpg", alt: "Терапия на скалпа" },
  { src: "/photos/salon/stayling-1.jpg", alt: "Стайлинг след прическа" },
  { src: "/photos/salon/podstrigvane-2.jpg", alt: "Подстригване на права коса" },
  { src: "/photos/salon/manikyur-1.jpg", alt: "Работното място за маникюр" },
];

export const POLI_PORTRAIT: Photo = {
  src: "/photos/salon/pavlinka-boteva.jpg",
  alt: "Павлинка Ботева, колорист и трихолог",
};

export const HERO_PHOTO: Photo = { src: "/photos/salon/pricheska-2.jpg", alt: "Официална прическа с аксесоар в салона" };

/** A photo for each service group on the price list, by the group's name. Groups without one show none. */
const GROUP_PHOTOS: Record<string, string> = {
  "подстригване и прически": "/photos/salon/podstrigvane-1.jpg",
  "боядисване и кичури": "/photos/salon/boyadisvane-1.jpg",
  "къдрене и изправяне": "/photos/salon/stayling-2.jpg",
  "терапии за коса": "/photos/salon/terapiya-3.jpg",
  "гел лак": "/photos/salon/manikyur-2.jpg",
  "ноктопластика": "/photos/salon/manikyur-1.jpg",
  "маникюр и педикюр": "/photos/salon/pedikyur-1.jpg",
};

export function groupPhoto(name: string): string | null {
  return GROUP_PHOTOS[name.trim().toLowerCase()] ?? null;
}
