import raw from './scenes.json';
import type { Scene } from './types';

const HEX = /^#[0-9a-f]{6}$/i;

/** Validates one scenes.json entry; throws with a helpful message when it is malformed. */
export function validateScene(s: unknown, index: number): Scene {
  const fail = (msg: string): never => {
    throw new Error(`scenes.json entry ${index}: ${msg}`);
  };
  if (typeof s !== 'object' || s === null) fail('not an object');
  const o = s as Record<string, unknown>;
  const str = (k: string, v: unknown = o[k]): string =>
    typeof v === 'string' && v.length > 0 ? v : fail(`"${k}" must be a non-empty string`);
  const num = (k: string, v: unknown, min = 0): number =>
    typeof v === 'number' && Number.isFinite(v) && v >= min ? v : fail(`"${k}" must be ≥ ${min}`);

  str('id');
  if (!/^[a-z0-9-]+$/.test(o.id as string)) fail('"id" must be kebab-case');
  str('name');
  str('tagline');
  str('sound');
  if (!HEX.test(str('accent'))) fail('"accent" must be a #rrggbb color');
  num('textShade', o.textShade, 0);
  for (const k of ['focus', 'focusTall'])
    if (o[k] !== undefined && !/^\d{1,3}% \d{1,3}%$/.test(String(o[k])))
      fail(`"${k}" must look like "75% 50%"`);
  str('poster');

  const video = o.video as Record<string, unknown> | undefined;
  if (!video) fail('"video" missing');
  num('video.loopSeconds', video!.loopSeconds, 1);
  num('video.handleSeconds', video!.handleSeconds, 0);
  const sources = video!.sources as Record<string, unknown> | undefined;
  if (!sources) fail('"video.sources" missing');
  str('video.sources.1080', sources!['1080']);
  str('video.sources.720', sources!['720']);

  const audio = o.audio as Record<string, unknown> | undefined;
  if (!audio) fail('"audio" missing');
  num('audio.loopSeconds', audio!.loopSeconds, 1);
  num('audio.handleSeconds', audio!.handleSeconds, 0);
  str('audio.m4a', audio!.m4a);
  str('audio.webm', audio!.webm);
  if (typeof audio!.gainDb !== 'number') fail('"audio.gainDb" must be a number');

  if (!Array.isArray(o.credits) || o.credits.length === 0) fail('"credits" must list the assets');
  for (const c of o.credits as Record<string, unknown>[]) {
    for (const k of ['kind', 'title', 'author', 'source', 'sourceUrl', 'license', 'licenseUrl']) {
      str(`credits.${k}`, c[k]);
    }
  }
  return s as Scene;
}

export function loadScenes(data: unknown = raw): Scene[] {
  const list = (data as { scenes?: unknown }).scenes;
  if (!Array.isArray(list) || list.length === 0) throw new Error('scenes.json has no scenes');
  const scenes = list.map(validateScene);
  const ids = new Set<string>();
  for (const s of scenes) {
    if (ids.has(s.id)) throw new Error(`scenes.json: duplicate id "${s.id}"`);
    ids.add(s.id);
  }
  return scenes;
}

/** Resolves a public path from scenes.json against the deployed base path. */
export function assetUrl(path: string): string {
  return import.meta.env.BASE_URL + path.replace(/^\/+/, '');
}

/**
 * Video/audio URL with a content hash computed at build time (vite.config.ts), so a
 * re-processed loop never pairs new loop timings with an old cached file.
 */
export function mediaUrl(path: string): string {
  const clean = path.replace(/^\/+/, '');
  const v = (__MEDIA_VERSIONS__ as Record<string, string>)[clean];
  return assetUrl(clean) + (v ? `?v=${v}` : '');
}
