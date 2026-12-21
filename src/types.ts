export type Quality = '1080' | '720';
export type QualitySetting = 'auto' | Quality;
export type ClockSize = 's' | 'm' | 'l';
export type ClockPosition = 'center' | 'bottom-left' | 'top-right';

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
  /** Accent color used for the UI and the clock tint. */
  accent: string;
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
}
