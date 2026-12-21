import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadScenes, validateScene } from '../../src/scenes';
import raw from '../../src/scenes.json';

const MB = 1024 * 1024;
const pub = (p: string) => join(__dirname, '../../public', p);

describe('scenes.json', () => {
  const scenes = loadScenes(raw);

  it('has at least three valid scenes with unique ids', () => {
    expect(scenes.length).toBeGreaterThanOrEqual(3);
    expect(new Set(scenes.map((s) => s.id)).size).toBe(scenes.length);
  });

  it('credits every scene with a real source and license', () => {
    for (const s of scenes) {
      const kinds = s.credits.map((c) => c.kind.toLowerCase());
      expect(kinds).toContain('video');
      expect(kinds).toContain('sound');
      for (const c of s.credits) {
        expect(c.sourceUrl).toMatch(/^https:\/\//);
        expect(c.licenseUrl).toMatch(/^https:\/\//);
        expect(c.title).not.toBe('TBD');
      }
    }
  });

  it('references media files that exist and fit the budgets', () => {
    for (const s of scenes) {
      const files: [string, number][] = [
        [s.video.sources['1080'], 30 * MB],
        [s.video.sources['720'], 12 * MB],
        [s.poster, 0.15 * MB],
      ];
      for (const [file, max] of files) {
        expect(existsSync(pub(file)), file).toBe(true);
        expect(statSync(pub(file)).size, file).toBeLessThanOrEqual(max);
      }
      const audio = statSync(pub(s.audio.m4a)).size + statSync(pub(s.audio.webm)).size;
      expect(audio, `${s.id} audio`).toBeLessThanOrEqual(3 * MB);
    }
  });

  it('rejects malformed entries with a helpful message', () => {
    expect(() => validateScene({ id: 'Bad Id' }, 0)).toThrow(/kebab-case/);
    expect(() => validateScene({ ...scenes[0], accent: 'orange' }, 1)).toThrow(/accent/);
    expect(() => loadScenes({ scenes: [scenes[0], scenes[0]] })).toThrow(/duplicate/);
  });
});
