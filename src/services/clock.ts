/**
 * The server's "today". `DEMO_NOW` (an ISO instant) pins it, so two runs of the demo show the same prices, dates and
 * scores. The demo (`scripts/demo/`) sets it; nothing else should. This is the only place that reads it, on every call,
 * because the demo moves it while it seeds a price history. Timeouts and back-offs keep using the real clock.
 */
export function now(): Date {
  const fixed = process.env.DEMO_NOW;
  if (fixed) {
    const date = new Date(fixed);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return new Date();
}
