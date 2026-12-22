export interface TimeParts {
  /** Hours and minutes, e.g. "9:41" or "21:41". */
  hm: string;
  /** Two-digit seconds, e.g. "07". */
  ss: string;
  /** Day period for 12-hour time ("AM"/"PM" or the locale's equivalent), else "". */
  period: string;
  /** Long date, e.g. "Sunday, December 20" (also what screen readers hear). */
  date: string;
  /** The date as shown: the comma after the weekday becomes a centred dot. */
  dateShown: string;
  /** Machine-readable value for <time datetime>. */
  iso: string;
}

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(locale: string | undefined, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale ?? ''}|${JSON.stringify(opts)}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, opts);
    cache.set(key, f);
  }
  return f;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function formatTime(d: Date, hour12: boolean, locale?: string): TimeParts {
  const parts = fmt(locale, {
    hour: hour12 ? 'numeric' : '2-digit',
    minute: '2-digit',
    hourCycle: hour12 ? 'h12' : 'h23',
  }).formatToParts(d);
  // Rebuild "h:mm" with the locale's digits but a consistent colon separator.
  const hour = parts.find((p) => p.type === 'hour')?.value ?? String(d.getHours());
  const minute = parts.find((p) => p.type === 'minute')?.value ?? pad(d.getMinutes());
  const period = hour12 ? (parts.find((p) => p.type === 'dayPeriod')?.value ?? '') : '';
  const dateFmt = fmt(locale, { weekday: 'long', month: 'long', day: 'numeric' });
  const date = dateFmt.format(d);
  const dp = dateFmt.formatToParts(d);
  const dateShown = dp
    .map((p, i) =>
      p.type === 'literal' && dp[i - 1]?.type === 'weekday' && p.value.includes(',')
        ? ' · '
        : p.value,
    )
    .join('');
  const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
  return { hm: `${hour}:${minute}`, ss: pad(d.getSeconds()), period, date, dateShown, iso };
}

/** Milliseconds until the next whole unit (minute or second) of wall-clock time. */
export function msUntilNext(nowMs: number, unitMs: number): number {
  const rem = unitMs - (nowMs % unitMs);
  return rem === 0 ? unitMs : rem;
}

/** A random burn-in offset with both components within ±max pixels. */
export function driftOffset(max = 12, rand: () => number = Math.random): { x: number; y: number } {
  const r = () => Math.round((rand() * 2 - 1) * max);
  return { x: r(), y: r() };
}
