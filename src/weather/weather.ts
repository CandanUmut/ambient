/**
 * A small current-weather readout from Open-Meteo (free, no key, no account).
 * Location is asked for once; the browser remembers the answer. Coordinates are rounded to
 * ~1 km before they leave the device, and the last reading is kept so it shows offline too.
 */

export type TempUnit = 'c' | 'f';

export interface Reading {
  /** °C */
  temp: number;
  code: number;
  isDay: boolean;
  /** ms since epoch when fetched */
  at: number;
  /** Today's sunrise and sunset there, ms since epoch (missing near the poles). */
  sunrise?: number | undefined;
  sunset?: number | undefined;
}

export interface Place {
  lat: number;
  lon: number;
  /** "Lisbon, Portugal", or null for a position from the device. */
  name: string | null;
}

interface Stored extends Place {
  reading: Reading | null;
}

const KEY = 'hearth:weather';
const REFRESH_MS = 30 * 60_000;
/** Older than this, a reading is hidden rather than shown as current. */
const STALE_MS = 3 * 3600_000;
const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';

export type Kind = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

/** WMO weather interpretation codes → a short label and an icon kind. */
export function describe(code: number): { label: string; kind: Kind } {
  if (code === 0) return { label: 'Clear', kind: 'clear' };
  if (code === 1) return { label: 'Mostly clear', kind: 'partly' };
  if (code === 2) return { label: 'Partly cloudy', kind: 'partly' };
  if (code === 3) return { label: 'Overcast', kind: 'cloudy' };
  if (code === 45 || code === 48) return { label: 'Fog', kind: 'fog' };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', kind: 'drizzle' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82))
    return { label: code === 61 || code === 80 ? 'Light rain' : 'Rain', kind: 'rain' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86)
    return { label: 'Snow', kind: 'snow' };
  if (code >= 95) return { label: 'Thunderstorm', kind: 'storm' };
  return { label: '', kind: 'cloudy' };
}

export function formatTemp(celsius: number, unit: TempUnit): string {
  const v = unit === 'f' ? celsius * 1.8 + 32 : celsius;
  const n = Math.round(v);
  return `${n < 0 ? '−' : ''}${Math.abs(n)}°`;
}

/** Fahrenheit for the few places that use it, Celsius everywhere else. */
export function defaultUnit(locale = navigator.language): TempUnit {
  return /-(US|LR|MM|BS|BZ|KY|PW|FM|MH)\b/i.test(locale) ? 'f' : 'c';
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function load(): Stored | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Stored;
    return Number.isFinite(s.lat) && Number.isFinite(s.lon) ? s : null;
  } catch {
    return null;
  }
}

function save(s: Stored): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: works for this session only */
  }
}

export function forget(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Asks the browser for a rough position. Resolves null if refused or unavailable. */
export function locate(): Promise<{ lat: number; lon: number } | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: round2(p.coords.latitude), lon: round2(p.coords.longitude) }),
      () => resolve(null),
      { enableHighAccuracy: false, maximumAge: 6 * 3600_000, timeout: 20_000 },
    );
  });
}

export async function fetchReading(lat: number, lon: number): Promise<Reading> {
  const url =
    `${ENDPOINT}?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,weather_code,is_day&daily=sunrise,sunset&forecast_days=1' +
    '&timeformat=unixtime&timezone=auto';
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`weather ${r.status}`);
  const j = (await r.json()) as {
    current?: { temperature_2m?: number; weather_code?: number; is_day?: number };
    daily?: { sunrise?: number[]; sunset?: number[] };
  };
  const c = j.current;
  if (!c || typeof c.temperature_2m !== 'number' || typeof c.weather_code !== 'number')
    throw new Error('weather: unexpected response');
  // 0 means the sun does not rise or set that day.
  const ms = (s?: number[]) => (s?.[0] ? s[0] * 1000 : undefined);
  return {
    temp: c.temperature_2m,
    code: c.weather_code,
    isDay: c.is_day !== 0,
    at: Date.now(),
    sunrise: ms(j.daily?.sunrise),
    sunset: ms(j.daily?.sunset),
  };
}

/** City search for people who'd rather not share their position. */
export async function searchPlaces(query: string, language = navigator.language): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const lang = language.split('-')[0] ?? 'en';
  const r = await fetch(
    `${GEOCODE}?name=${encodeURIComponent(q)}&count=6&language=${encodeURIComponent(lang)}&format=json`,
  );
  if (!r.ok) throw new Error(`geocode ${r.status}`);
  const j = (await r.json()) as {
    results?: {
      name: string;
      admin1?: string;
      country?: string;
      latitude: number;
      longitude: number;
    }[];
  };
  return (j.results ?? []).map((p) => ({
    lat: round2(p.latitude),
    lon: round2(p.longitude),
    name: [p.name, p.admin1 && p.admin1 !== p.name ? p.admin1 : null, p.country]
      .filter(Boolean)
      .join(', '),
  }));
}

/**
 * Keeps one reading fresh while the page is visible. `render` is called with the latest
 * reading (possibly an older stored one first) or null when there is nothing to show.
 */
export class WeatherService {
  private stored: Stored | null = load();
  private timer = 0;
  private active = false;
  private inflight = false;

  constructor(
    private readonly render: (r: Reading | null) => void,
    private readonly onPlace: () => void = () => undefined,
    /** Whether to stay up to date while the page is hidden (sound playing behind a tab). */
    private readonly whileHidden: () => boolean = () => false,
  ) {}

  get place(): Place | null {
    return this.stored
      ? { lat: this.stored.lat, lon: this.stored.lon, name: this.stored.name ?? null }
      : null;
  }

  /** The latest reading, if it is recent enough to call current. */
  get reading(): Reading | null {
    const r = this.stored?.reading ?? null;
    return this.fresh(r, STALE_MS) ? r : null;
  }

  /** Shows weather for the known place (never prompts). */
  start(): void {
    this.active = true;
    if (!this.stored) return;
    this.render(this.fresh(this.stored.reading, STALE_MS) ? this.stored.reading : null);
    void this.refresh();
  }

  stop(): void {
    this.active = false;
    window.clearTimeout(this.timer);
    this.render(null);
  }

  /** Asks the browser for the position (shows its permission prompt the first time). */
  async useMyLocation(): Promise<boolean> {
    const pos = await locate();
    if (!pos) return false;
    this.setPlace({ ...pos, name: null });
    return true;
  }

  setPlace(place: Place): void {
    this.stored = { ...place, reading: null };
    save(this.stored);
    this.onPlace();
    if (this.active) void this.refresh(true);
  }

  forgetPlace(): void {
    this.stored = null;
    forget();
    this.render(null);
  }

  /** Call when the page becomes visible again. */
  wake(): void {
    if (this.active && !this.fresh(this.stored?.reading ?? null, STALE_MS)) this.render(null);
    if (this.active && !this.fresh(this.stored?.reading ?? null, REFRESH_MS)) void this.refresh();
  }

  private fresh(r: Reading | null, maxAge: number): r is Reading {
    return !!r && Date.now() - r.at < maxAge;
  }

  private async refresh(force = false): Promise<void> {
    window.clearTimeout(this.timer);
    if (!this.active || !this.stored || this.inflight) return;
    if (!force && this.fresh(this.stored.reading, REFRESH_MS - 60_000)) {
      this.schedule();
      return;
    }
    this.inflight = true;
    const target = this.stored;
    try {
      const reading = await fetchReading(target.lat, target.lon);
      if (this.stored !== target) return; // the place changed meanwhile
      this.stored = { ...target, reading };
      save(this.stored);
      if (this.active) this.render(reading);
    } catch {
      // Offline or service down: keep the last reading while it is reasonably recent, but
      // never show yesterday's temperature as if it were now.
      if (this.active && this.stored === target && !this.fresh(target.reading, STALE_MS)) {
        this.render(null);
      }
    } finally {
      this.inflight = false;
      this.schedule();
    }
  }

  private schedule(): void {
    window.clearTimeout(this.timer);
    if (!this.active) return;
    if (document.visibilityState !== 'visible' && !this.whileHidden()) return;
    this.timer = window.setTimeout(() => void this.refresh(), REFRESH_MS);
  }
}
