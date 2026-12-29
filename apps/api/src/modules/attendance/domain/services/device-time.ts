/** The time a device or a file wrote: "2026-11-14 09:31:05" is Indian time, a time with a zone is taken as it is. */
export function parseDeviceTime(text: string): Date | null {
  const t = text.trim();
  const plain = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?$/.exec(t);
  // Many machines export the day first: 14-11-2026 or 14/11/2026
  const dayFirst = /^(\d{2})[-/](\d{2})[-/](\d{4})[ T](\d{2}:\d{2})(?::(\d{2}))?$/.exec(t);
  const iso = plain
    ? `${plain[1]}T${plain[2]}:${plain[3] ?? '00'}+05:30`
    : dayFirst
      ? `${dayFirst[3]}-${dayFirst[2]}-${dayFirst[1]}T${dayFirst[4]}:${dayFirst[5] ?? '00'}+05:30`
      : /^\d{4}-\d{2}-\d{2}T.+(Z|[+-]\d{2}:\d{2})$/.test(t)
        ? t
        : null;
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  // 31-02-2026 would silently become 3 March
  if (plain || dayFirst) {
    const back = new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
    if (back !== iso!.slice(0, 10)) return null;
  }
  return d;
}
