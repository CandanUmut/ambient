import type { Quality, QualitySetting } from '../types';

export interface ScreenInfo {
  width: number;
  height: number;
  dpr: number;
  saveData: boolean;
}

export function currentScreen(): ScreenInfo {
  const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
  return {
    width: window.screen?.width || window.innerWidth,
    height: window.screen?.height || window.innerHeight,
    dpr: window.devicePixelRatio || 1,
    saveData: conn?.saveData === true,
  };
}

/** Auto picks 1080p for screens whose long side has ≥ 1360 device pixels, unless Save-Data is on. */
export function pickQuality(setting: QualitySetting, s: ScreenInfo): Quality {
  if (setting !== 'auto') return setting;
  if (s.saveData) return '720';
  const longSide = Math.max(s.width, s.height) * s.dpr;
  return longSide >= 1360 ? '1080' : '720';
}
