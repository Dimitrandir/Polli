/** "Павлинка Ботева" and "Павлинка (Поли) Ботева" → "ПБ", like the round avatars in Studio24's top bar. */
export function initials(name: string): string {
  return name
    .replace(/\(.*?\)/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}
