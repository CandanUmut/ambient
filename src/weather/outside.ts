import { describe, type Reading } from './weather';

/** The scene that matches the real sky, and the quiet line that says why. */
export interface Match {
  scene: string;
  why: string;
}

const MIN = 60_000;
/** How long before and after the sun crosses the horizon counts as sunset (or sunrise). */
const GOLDEN = 50 * MIN;
const DUSK = 75 * MIN;

/**
 * "Outside now": falling water first, then the light of the hour. Without a fresh reading it
 * works from the hour alone, assuming the sun is up from 7 to 19.
 */
export function matchOutside(now: Date, reading: Reading | null): Match {
  const kind = reading ? describe(reading.code).kind : null;
  if (kind === 'snow') return { scene: 'snow', why: 'It’s snowing outside' };
  if (kind === 'rain' || kind === 'drizzle') return { scene: 'rain', why: 'It’s raining outside' };
  if (kind === 'storm') return { scene: 'rain', why: 'There’s a storm outside' };

  const at = (h: number) => new Date(now).setHours(h, 0, 0, 0);
  const t = now.getTime();
  const rise = reading?.sunrise ?? at(7);
  const set = reading?.sunset ?? at(19);
  if (Math.abs(t - set) <= GOLDEN) return { scene: 'sky', why: 'The sun is going down' };
  if (Math.abs(t - rise) <= GOLDEN) return { scene: 'sky', why: 'The sun is coming up' };
  if (t > rise && t < set)
    return kind === 'clear' || kind === 'partly'
      ? { scene: 'lake', why: 'It’s a clear day outside' }
      : { scene: 'forest', why: 'It’s daytime outside' };
  if (t > set && t <= set + DUSK) return { scene: 'ocean', why: 'It’s dusk outside' };
  if (kind === 'clear') return { scene: 'moon', why: 'It’s a clear night outside' };
  return { scene: 'fireplace', why: 'It’s dark outside' };
}
