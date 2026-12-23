import { describe, expect, it } from 'vitest';
import { pickQuality } from '../../src/video/quality';

const screen = (width: number, height: number, dpr = 1, saveData = false) => ({
  width,
  height,
  dpr,
  saveData,
});

describe('pickQuality', () => {
  it('respects an explicit choice', () => {
    expect(pickQuality('720', screen(3840, 2160))).toBe('720');
    expect(pickQuality('1080', screen(800, 600))).toBe('1080');
  });
  it('uses 1080p on a 1920×1200 tablet in either orientation', () => {
    expect(pickQuality('auto', screen(1280, 800, 1.5))).toBe('1080');
    expect(pickQuality('auto', screen(800, 1280, 1.5))).toBe('1080');
  });
  it('uses 1080p on a 1440×900 laptop: 720p is visibly soft there', () => {
    expect(pickQuality('auto', screen(1440, 900, 1))).toBe('1080');
  });
  it('uses 720p on small screens or with Save-Data', () => {
    expect(pickQuality('auto', screen(1280, 720, 1))).toBe('720');
    expect(pickQuality('auto', screen(2560, 1600, 2, true))).toBe('720');
  });
});
