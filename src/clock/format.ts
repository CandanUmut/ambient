export interface TimeParts {
  /** Hours and minutes, e.g. "9:41" or "21:41". */
  hm: string;
  /** Two-digit seconds, e.g. "07". */
  ss: string;
  /** Day period for 12-hour time ("AM"/"PM" or the locale's equivalent), else "". */
  period: string;
  /** Long date, e.g. "Sunday, December 20" (also what screen readers hear). */
  date: string;
  /** The date as shown, naming the part of the day: "Tuesday evening, December 22". */
  dateShown: string;
  /** True when dateShown says what AM or PM would. */
  namesPart: boolean;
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

/** A weekday with its part of the day: "Tuesday evening"; after midnight, "Early Wednesday". */
export function dayPart(weekday: string, hour: number): string {
  if (hour < 5) return `Early ${weekday}`;
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night';
  return `${weekday} ${part}`;
}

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
  // The phrase is English; every other language keeps its own long date.
  const namesPart = dateFmt.resolvedOptions().locale.startsWith('en');
  const dateShown = namesPart
    ? dateFmt
        .formatToParts(d)
        .map((p, i, all) => {
          if (p.type === 'weekday') return dayPart(p.value, d.getHours());
          // "Tuesday 22 December" (British) needs the comma that "Tuesday, December 22" has.
          return p.type === 'literal' && all[i - 1]?.type === 'weekday' ? ', ' : p.value;
        })
        .join('')
    : date;
  const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
  return {
    hm: `${hour}:${minute}`,
    ss: pad(d.getSeconds()),
    period,
    date,
    dateShown,
    namesPart,
    iso,
  };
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
