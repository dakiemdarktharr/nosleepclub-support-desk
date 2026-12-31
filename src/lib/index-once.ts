const ready = new Map<string, Promise<unknown>>();

/** Asks MongoDB for a collection's indexes once per server process instead of before every write.
 * A failed attempt is forgotten, so the next write tries again. */
export function indexOnce(collection: string, create: () => Promise<unknown>): Promise<unknown> {
  const known = ready.get(collection);
  if (known) return known;
  const attempt = create().catch((error: unknown) => {
    ready.delete(collection);
    throw error;
  });
  ready.set(collection, attempt);
  return attempt;
}
export function resetIndexOnceForTest() {
  if (process.env.NODE_ENV !== "test") throw new Error("TEST_ONLY");
  ready.clear();
}
