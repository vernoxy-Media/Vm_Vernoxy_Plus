/** "₹2.5L" on a card, where the full figure does not fit. */
export function shortInr(amount: number): string {
  const unit = (n: number, suffix: string) => `₹${Number(n.toFixed(n < 10 ? 2 : 1))}${suffix}`;
  // 99,99,500 and above would round up to "100L".
  if (amount >= 99_95_000) return unit(amount / 1_00_00_000, 'Cr');
  if (amount >= 1_00_000) return unit(amount / 1_00_000, 'L');
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

/** What is typed in the deal value box: '' clears it, and commas are allowed. undefined means it is not a number. */
export function parseDealValue(text: string): number | null | undefined {
  const clean = text.replace(/[₹,\s]/g, '');
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** An open lead whose expected close date has gone by. */
export function isCloseDateOver(status: string, closeDate: string | null | undefined, today: string): boolean {
  return Boolean(closeDate) && closeDate! < today && status !== 'Converted' && status !== 'Lost';
}
