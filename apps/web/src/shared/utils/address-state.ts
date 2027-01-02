/** The values of a list's filters in an address; a filter that is not there has its default. */
export function readAddress<K extends string>(params: URLSearchParams, defaults: Record<K, string>): Record<K, string> {
  const out = { ...defaults };
  for (const key of Object.keys(defaults) as K[]) out[key] = params.get(key) ?? defaults[key];
  return out;
}

/** The address after a change: other parameters stay, and a filter that is back at its default is removed. */
export function patchSearch<K extends string>(search: string, changes: Partial<Record<K, string>>, defaults: Record<K, string>): URLSearchParams {
  const next = new URLSearchParams(search);
  for (const key of Object.keys(changes) as K[]) {
    const value = changes[key];
    if (value === undefined) continue;
    if (value === defaults[key]) next.delete(key);
    else next.set(key, value);
  }
  return next;
}
