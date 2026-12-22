import type {
  ClockPosition,
  ClockSize,
  QualitySetting,
  Settings,
  TempUnitSetting,
  TypeFace,
  TypeWeight,
} from './types';

const KEY = 'hearth:v1';

/** 12- or 24-hour time, as this device writes it. */
function localeHour12(): boolean {
  try {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 ?? true;
  } catch {
    return true;
  }
}

export const DEFAULTS: Readonly<Settings> = Object.freeze({
  hour12: localeHour12(),
  seconds: false,
  date: true,
  clockSize: 'm',
  clockPosition: 'bottom-left',
  dim: 0,
  quality: 'auto',
  sound: false,
  volume: 0.7,
  scene: '',
  visited: false,
  showClock: true,
  weather: true,
  tempUnit: 'auto',
  textColor: 'scene',
  typeface: 'serif',
  weight: 'light',
  breathe: true,
  weatherCondition: true,
  keepControls: false,
  shortcuts: true,
  nightDim: true,
  still: false,
  blend: '',
  blendLevel: 0.4,
  follow: false,
  weatherAsked: false,
  autoFullscreen: true,
  swipeHinted: false,
});

const oneOf =
  <T extends string>(values: readonly T[]) =>
  (v: unknown): v is T =>
    typeof v === 'string' && (values as readonly string[]).includes(v);

const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const inRange =
  (min: number, max: number) =>
  (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

const validators: { [K in keyof Settings]: (v: unknown) => v is Settings[K] } = {
  hour12: isBool,
  seconds: isBool,
  date: isBool,
  clockSize: oneOf<ClockSize>(['s', 'm', 'l']),
  clockPosition: oneOf<ClockPosition>(['bottom-left', 'top-left', 'center']),
  dim: inRange(0, 0.7),
  quality: oneOf<QualitySetting>(['auto', '1080', '720']),
  sound: isBool,
  volume: inRange(0, 1),
  scene: (v): v is string => typeof v === 'string',
  visited: isBool,
  showClock: isBool,
  weather: isBool,
  tempUnit: oneOf<TempUnitSetting>(['auto', 'c', 'f']),
  textColor: (v): v is string =>
    v === 'scene' || (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)),
  typeface: oneOf<TypeFace>(['modern', 'serif', 'geometric', 'mono']),
  weight: oneOf<TypeWeight>(['thin', 'light', 'regular']),
  breathe: isBool,
  weatherCondition: isBool,
  keepControls: isBool,
  shortcuts: isBool,
  nightDim: isBool,
  still: isBool,
  blend: (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]*$/.test(v),
  blendLevel: inRange(0.1, 1),
  follow: isBool,
  weatherAsked: isBool,
  autoFullscreen: isBool,
  swipeHinted: isBool,
};

/** Merges untrusted stored data over the defaults, field by field. */
export function sanitize(data: unknown): Settings {
  const out: Settings = { ...DEFAULTS };
  if (typeof data !== 'object' || data === null) return out;
  const rec = data as Record<string, unknown>;
  for (const key of Object.keys(validators) as (keyof Settings)[]) {
    const v = rec[key];
    if (validators[key](v)) (out as unknown as Record<string, unknown>)[key] = v;
  }
  return out;
}

export function loadSettings(storage: Pick<Storage, 'getItem'> | null = safeStorage()): Settings {
  try {
    const raw = storage?.getItem(KEY);
    return raw ? sanitize(JSON.parse(raw)) : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(
  s: Settings,
  storage: Pick<Storage, 'setItem'> | null = safeStorage(),
): boolean {
  try {
    storage?.setItem(KEY, JSON.stringify(s));
    return true;
  } catch {
    return false; // private mode, quota, disabled storage: keep working in memory
  }
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
