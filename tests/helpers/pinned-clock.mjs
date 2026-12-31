/** Reviewed help articles expire on real calendar dates, so a suite on the machine's clock breaks by itself one day.
 * Unit tests and the browser tests' server start at this instant. The clock keeps ticking, so deadlines still work.
 * SUPPORT_TEST_NOW=<ISO date> runs the tests on another day; SUPPORT_TEST_NOW=real uses the machine's clock. */
export const TEST_NOW = "2026-12-30T00:00:00.000Z";

/** Returns a Date that starts at the chosen instant, or null when the machine's clock was asked for. */
export function pinnedDate(chosen = process.env.SUPPORT_TEST_NOW || TEST_NOW) {
  if (chosen === "real") return null;
  const start = Date.parse(chosen);
  if (Number.isNaN(start)) throw new Error('SUPPORT_TEST_NOW must be an ISO date or "real".');
  const RealDate = globalThis.Date, offset = start - RealDate.now();
  const now = () => RealDate.now() + offset;
  // A proxy keeps one Date prototype, so `instanceof Date` still holds for every value.
  return new Proxy(RealDate, {
    construct: (target, values) => Reflect.construct(target, values.length ? values : [now()]),
    apply: () => new RealDate(now()).toString(),
    get: (target, key) => key === "now" ? now : Reflect.get(target, key),
  });
}
