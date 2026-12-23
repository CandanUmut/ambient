export type Quality = '1080' | '720';
export type QualitySetting = 'auto' | Quality;
export type ClockSize = 's' | 'm' | 'l';
export type ClockPosition = 'bottom-left' | 'top-left' | 'center';
/** Typeface family for the clock, date and weather (see styles/fonts.css). */
export type TypeFace = 'modern' | 'serif' | 'geometric' | 'mono';
export type TypeWeight = 'thin' | 'light' | 'regular';
export type TempUnitSetting = 'auto' | 'c' | 'f';

export interface Credit {
  /** What the asset is, e.g. "Video" or "Sound". */
  kind: string;
  title: string;
  author: string;
  authorUrl?: string;
  source: string;
  sourceUrl: string;
  license: string;
  licenseUrl: string;
  /** Short note on how it was changed (trimmed, looped, graded …). */
  changes?: string;
}

export interface SceneVideo {
  /** Length of the seamless loop in seconds. */
  loopSeconds: number;
  /** Seconds of the loop's own start appended after the loop (see PLAN.md). */
  handleSeconds: number;
  sources: Record<Quality, string>;
}

export interface SceneAudio {
  loopSeconds: number;
  /** Seconds of loop content before loopStart and after loopEnd. */
  handleSeconds: number;
  m4a: string;
  webm: string;
  /** Extra per-scene trim in dB (0 = already normalized). */
  gainDb: number;
}

export interface Scene {
  id: string;
  name: string;
  /** One quiet line under the name ("Oak logs, crackling"). */
  tagline: string;
  /** Accent color used for the UI and the clock tint. */
  accent: string;
  /** Strength of the soft shade behind on-screen text (1 = normal; brighter scenes need more). */
  textShade: number;
  /** Where the subject is, for narrow (portrait) crops, e.g. "75% 50%". Default: centre. */
  focus?: string;
  /** The same for tall screens, which show only a third of the width. */
  focusTall?: string;
  /** One word for the scene's sound, for the sound blend (e.g. "Rain"). */
  sound: string;
  poster: string;
  video: SceneVideo;
  audio: SceneAudio;
  credits: Credit[];
}

export interface Settings {
  hour12: boolean;
  seconds: boolean;
  date: boolean;
  clockSize: ClockSize;
  clockPosition: ClockPosition;
  /** Darkening overlay, 0 – 0.7. */
  dim: number;
  quality: QualitySetting;
  sound: boolean;
  /** 0 – 1. */
  volume: number;
  scene: string;
  /** True after the first visit has started once. */
  visited: boolean;
  /** Show the clock at all (date and weather can still show on their own). */
  showClock: boolean;
  /** Show the current weather (once a place is set). */
  weather: boolean;
  tempUnit: TempUnitSetting;
  /** Text colour for clock, date and weather: 'scene' (follows the scene) or #rrggbb. */
  textColor: string;
  typeface: TypeFace;
  weight: TypeWeight;
  /** The colon in the time slowly breathes. */
  breathe: boolean;
  /** Show the condition ("Light rain") next to the temperature. */
  weatherCondition: boolean;
  /** Never auto-hide the controls (screen-reader and switch users). */
  keepControls: boolean;
  /** Single-key shortcuts (S, F, H, arrows, 1–9); can be turned off (WCAG 2.1.4). */
  shortcuts: boolean;
  /** Follow the time of day: warmer text in the evening, dim to NIGHT_DIM from 22:00 to 07:00. */
  nightDim: boolean;
  /** Show a still frame instead of moving video (reduced motion); sound keeps playing. */
  still: boolean;
  /** Id of a scene whose sound is blended under the current one ('' for none). */
  blend: string;
  /** Level of the blended sound, 0.1–1. */
  blendLevel: number;
  /** "Outside now": the scene follows the real sky (weather/outside.ts). */
  follow: boolean;
  /** The one-time question about local weather has been asked. */
  weatherAsked: boolean;
  /** Go full screen on the first tap; off once someone has left full screen themselves. */
  autoFullscreen: boolean;
  /** True once the swipe gesture has been mentioned (touch). */
  swipeHinted: boolean;
}
