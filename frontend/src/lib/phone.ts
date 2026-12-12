/**
 * The same check the server makes (apps/clients/phone.py): only Bulgarian numbers the salon can
 * call back. Mobile 08X/09X numbers have exactly 10 digits with the leading 0, Sofia (02) 9, other
 * landlines 9 or 10. Foreign numbers are refused. Checked before sending, so a mistyped digit is
 * caught while the client still has the form in front of them.
 */
export const INVALID_PHONE =
  "Невалиден телефонен номер. Въведете български номер, напр. 0888 123 456.";
export const FOREIGN_PHONE =
  "Приемаме само български телефонни номера (+359 или започващи с 0).";

const MOBILE_PREFIXES = ["87", "88", "89", "98", "99"];

/** Why `raw` is not a phone number the salon can call, or null when it is fine. */
export function phoneProblem(raw: string): string | null {
  const value = raw.trim();
  if (
    /[^\d\s+()\-./]/.test(value) ||
    (value.match(/\+/g) ?? []).length > 1 ||
    (value.includes("+") && !value.startsWith("+"))
  ) {
    return INVALID_PHONE;
  }
  const digits = value.replace(/\D/g, "");
  let national: string;
  if (value.startsWith("+") || digits.startsWith("00")) {
    const international = digits.startsWith("00") ? digits.slice(2) : digits;
    if (!international.startsWith("359")) return FOREIGN_PHONE;
    national = international.slice(3);
  } else if (digits.startsWith("359") && digits.length > 10) {
    national = digits.slice(3);
  } else if (digits.startsWith("0")) {
    national = digits.slice(1);
  } else {
    return INVALID_PHONE;
  }
  if (!national || national[0] === "0") return INVALID_PHONE;
  let ok: boolean;
  if (MOBILE_PREFIXES.some((p) => national.startsWith(p)))
    ok = national.length === 9;
  else if (national.startsWith("2")) ok = national.length === 8;
  else ok = national.length === 8 || national.length === 9;
  return ok ? null : INVALID_PHONE;
}
