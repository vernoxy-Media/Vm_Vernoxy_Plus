export interface ImportContact {
  name: string;
  designation: string | null;
  mobile: string | null;
  email: string | null;
}

const FIELDS = [
  ['contact_name', 'name'],
  ['designation', 'designation'],
  ['mobile', 'mobile'],
  ['email', 'email'],
] as const;

/** "Unknown 1" stands for a name nobody has given; the server numbers it again, so it is not sent back. */
export const isUnknownName = (name: string | null | undefined): boolean => /^unknown(\s+\d+)?$/i.test((name ?? '').trim());

/** The column of the file that holds a field, or undefined when the file does not have it. */
export function columnOf(mapping: Record<string, string | null>, field: string): string | undefined {
  return Object.keys(mapping).find((column) => mapping[column] === field);
}

/**
 * The corrected contacts written back as the cells of the company row: a numbered list, so an empty place
 * ("1. Rahul", "3. Priya") stays with its own number and email.
 */
export function contactCells(contacts: ImportContact[], mapping: Record<string, string | null>): Record<string, string> {
  const people = contacts.filter((c) => c.name.trim() || c.mobile?.trim() || c.email?.trim());
  const cells: Record<string, string> = {};
  for (const [field, key] of FIELDS) {
    const column = columnOf(mapping, field);
    if (!column) continue;
    const values = people.map((c) => {
      const text = (c[key] ?? '').trim();
      if (key === 'name') return isUnknownName(text) ? '' : text.replace(/\s*[,;|]\s*/g, ' ').trim();
      return text;
    });
    cells[column] = values.length === 1 ? values[0] : values.map((v, i) => (v ? `${i + 1}. ${v}` : '')).filter(Boolean).join('\n');
  }
  return cells;
}
