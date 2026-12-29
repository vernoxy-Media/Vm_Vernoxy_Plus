/** Runs `job` for every item, a few at a time. One failure does not stop the others; it is reported to `failed`. */
export async function inBatches<T>(items: T[], job: (item: T) => Promise<unknown> | undefined, failed: (err: Error, item: T) => void, atOnce = 8): Promise<void> {
  for (let i = 0; i < items.length; i += atOnce) {
    const part = items.slice(i, i + atOnce);
    const done = await Promise.allSettled(part.map(async (x) => job(x)));
    done.forEach((d, n) => d.status === 'rejected' && failed(d.reason as Error, part[n]));
  }
}
