/** "a@b.in, c@d.in; e@f.in" -> three addresses */
export const splitAddresses = (s: string): string[] => s.split(/[,;\s]+/).filter(Boolean);

/** {{CompanyWebsite}} -> "Company Website": the fields that still wait for a value. */
export const openFields = (...texts: string[]): string[] =>
  [...new Set(texts.flatMap((t) => [...t.matchAll(/\{\{\s*([A-Za-z]+)\s*\}\}/g)].map((m) => m[1])))].map((k) => k.replace(/([a-z])([A-Z])/g, '$1 $2'));

/** What a person types as a link: "vernoxy.com" gets https://, an address gets mailto:. Null when it is neither. */
export function linkHref(typed: string): string | null {
  const s = typed.trim();
  const url = /^(https?:\/\/|mailto:|tel:)/i.test(s) ? s : /^[^\s@/]+@[^\s@/]+$/.test(s) ? `mailto:${s}` : /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s) ? '' : `https://${s}`;
  return /^(https?:\/\/[^\s"'<>]+\.[^\s"'<>]+|mailto:[^\s"'<>]+@[^\s"'<>]+|tel:[+\d\s-]+)$/i.test(url) ? url.replace(/\s/g, '') : null;
}
