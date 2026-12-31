/** Runs a job for every item, a few at a time, so free per-minute limits are respected. */
export async function pool<T>(items: T[], size: number, job: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await job(item);
  }));
}
