// The salon's own photos, from the old site (sisesthetics.com) and its Instagram, served from /public.
// To add a photo: put it under public/photos/ and list it here. Keep files around 1400 px on the long side
// and without EXIF data (phone photos can carry the location).

export type Photo = { src: string; alt: string };

/**
 * Where a tile's services come from: a group of the price list (by its name, any case), and optionally only the
 * services whose name contains one of the words, so "Педикюр" can take just the pedicures out of "Гел лак".
 */
export type TileSource = { group: string; only?: string[] };

/** One tile per kind of service on the home page; each opens a panel with those services and their prices. */
export const SERVICE_TILES: (Photo & {
  title: string;
  sources: TileSource[];
})[] = [
  {
    title: "Подстригване",
    src: "/photos/salon/podstrigvane-1.jpg",
    alt: "Подстригване в салона",
    sources: [{ group: "Подстригване и прически", only: ["подстригване"] }],
  },
  {
    title: "Боядисване и кичури",
    src: "/photos/salon/boyadisvane-1.jpg",
    alt: "Нанасяне на боя за коса",
    sources: [{ group: "Боядисване и кичури" }],
  },
  {
    title: "Терапии за коса",
    src: "/photos/salon/terapiya-3.jpg",
    alt: "Терапия за коса на мивката",
    sources: [{ group: "Терапии за коса" }],
  },
  {
    title: "Прически и стайлинг",
    src: "/photos/salon/pricheska-1.jpg",
    alt: "Прическа в салона",
    sources: [
      {
        group: "Подстригване и прически",
        only: ["прическа", "сешоар + измиване"],
      },
      { group: "Къдрене и изправяне" },
    ],
  },
  {
    title: "Маникюр",
    src: "/photos/salon/manikyur-2.jpg",
    alt: "Маникюр в салона",
    sources: [
      { group: "Гел лак", only: ["маникюр", "сваляне"] },
      { group: "Ноктопластика" },
      { group: "Маникюр и педикюр", only: ["маникюр"] },
      { group: "Декорации на нокти" },
      { group: "Други услуги", only: ["ръце"] },
    ],
  },
  {
    title: "Педикюр",
    src: "/photos/salon/pedikyur-1.jpg",
    alt: "Педикюр в салона",
    sources: [
      { group: "Гел лак", only: ["педикюр"] },
      { group: "Маникюр и педикюр", only: ["педикюр"] },
      { group: "Други услуги", only: ["ходила"] },
    ],
  },
];

/**
 * Finished looks (from the articles about this season's cuts and colour by skin tone). The first five fill the
 * gallery grid, the first one large; the rest open the strip below it.
 */
export const LOOKS: Photo[] = [
  {
    src: "/photos/looks/studen-ten.jpg",
    alt: "Сребристо-сива коса за студен тен",
  },
  { src: "/photos/looks/boho.jpg", alt: "Бохо вълни на тъмна коса" },
  { src: "/photos/looks/bixie.jpg", alt: "Медна bixie прическа" },
  {
    src: "/photos/looks/neutralen-ten.jpg",
    alt: "Кестенява коса на меки вълни",
  },
  { src: "/photos/looks/wispy.jpg", alt: "Дълга коса с wispy бретон" },
];

export const MORE_LOOKS: Photo[] = [
  { src: "/photos/looks/90s.jpg", alt: "Руси вълни в стил 90-те" },
  {
    src: "/photos/looks/topal-ten.jpg",
    alt: "Праскован и меден цвят за топъл тен",
  },
];

/** Moments from the salon. */
export const SALON_MOMENTS: Photo[] = [
  { src: "/photos/salon/boyadisvane-2.jpg", alt: "Боядисване на корените" },
  { src: "/photos/salon/stayling-2.jpg", alt: "Къдрене с маша" },
  { src: "/photos/salon/terapiya-1.jpg", alt: "Терапия на скалпа" },
  { src: "/photos/salon/stayling-1.jpg", alt: "Стайлинг след прическа" },
  {
    src: "/photos/salon/podstrigvane-2.jpg",
    alt: "Подстригване на права коса",
  },
  { src: "/photos/salon/manikyur-1.jpg", alt: "Работното място за маникюр" },
];

export const POLI_PORTRAIT: Photo = {
  src: "/photos/salon/pavlinka-boteva.jpg",
  alt: "Павлинка Ботева, колорист и трихолог",
};

/** A photo for each service group on the price list, by the group's name. Groups without one show none. */
const GROUP_PHOTOS: Record<string, string> = {
  "подстригване и прически": "/photos/salon/podstrigvane-1.jpg",
  "боядисване и кичури": "/photos/salon/boyadisvane-1.jpg",
  "къдрене и изправяне": "/photos/salon/stayling-2.jpg",
  "терапии за коса": "/photos/salon/terapiya-3.jpg",
  "гел лак": "/photos/salon/manikyur-2.jpg",
  ноктопластика: "/photos/salon/manikyur-1.jpg",
  "маникюр и педикюр": "/photos/salon/pedikyur-1.jpg",
};

export function groupPhoto(name: string): string | null {
  return GROUP_PHOTOS[name.trim().toLowerCase()] ?? null;
}

/** Finished looks from the salon's Instagram (@sisestheticshair), picked by hand: no text, ads or videos. */
export const INSTAGRAM_LOOKS: Photo[] = [
  { src: "/photos/instagram/ig-01.jpg", alt: "Руса права коса до раменете" },
  {
    src: "/photos/instagram/ig-02.jpg",
    alt: "Права коса с омбре до руси краища",
  },
  { src: "/photos/instagram/ig-03.jpg", alt: "Кестеняви вълни с балеаж" },
  { src: "/photos/instagram/ig-04.jpg", alt: "Вълни с карамелен балеаж" },
  { src: "/photos/instagram/ig-05.jpg", alt: "Маникюр с френски връх" },
  {
    src: "/photos/instagram/ig-06.jpg",
    alt: "Дълга права коса с меден балеаж",
  },
  { src: "/photos/instagram/ig-07.jpg", alt: "Руси вълни с по-тъмен корен" },
  { src: "/photos/instagram/ig-08.jpg", alt: "Платинено руса коса" },
  { src: "/photos/instagram/ig-09.jpg", alt: "Карамелени вълни" },
  { src: "/photos/instagram/ig-10.jpg", alt: "Тъмни вълни с мек балеаж" },
  { src: "/photos/instagram/ig-11.jpg", alt: "Русо омбре" },
  { src: "/photos/instagram/ig-12.jpg", alt: "Розово-виолетов цвят на вълни" },
  { src: "/photos/instagram/ig-13.jpg", alt: "Златисто руси вълни" },
  { src: "/photos/instagram/ig-14.jpg", alt: "Медено руси вълни" },
  { src: "/photos/instagram/ig-15.jpg", alt: "Тъмна дълга коса" },
  { src: "/photos/instagram/ig-16.jpg", alt: "Светлокестеняви вълни" },
  { src: "/photos/instagram/ig-17.jpg", alt: "Черна коса на вълни" },
  { src: "/photos/instagram/ig-18.jpg", alt: "Медено кестеняви вълни" },
  { src: "/photos/instagram/ig-19.jpg", alt: "Перлено русо омбре" },
  { src: "/photos/instagram/ig-20.jpg", alt: "Руси обемни вълни" },
  { src: "/photos/instagram/ig-21.jpg", alt: "Тъмен корен с руси вълни" },
  { src: "/photos/instagram/ig-22.jpg", alt: "Меден балеаж" },
  { src: "/photos/instagram/ig-23.jpg", alt: "Златисто руси къдрици" },
  { src: "/photos/instagram/ig-24.jpg", alt: "Махагонов цвят с обем" },
  { src: "/photos/instagram/ig-25.jpg", alt: "Платинено руса права коса" },
  { src: "/photos/instagram/ig-26.jpg", alt: "Тъмни къдрици" },
  { src: "/photos/instagram/ig-27.jpg", alt: "Бежово руси вълни" },
  { src: "/photos/instagram/ig-28.jpg", alt: "Кестеняви вълни" },
];

/** The moving strip under the gallery on the home page. */
export const STRIP_PHOTOS: Photo[] = [...INSTAGRAM_LOOKS, ...MORE_LOOKS];
