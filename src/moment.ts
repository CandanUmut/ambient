/**
 * A moment is a scene and, if there is one, the sound blended under it. It lives in the
 * address (#snow, #fireplace+rain), so copying the address is how a moment is shared.
 */
export interface Moment {
  scene: string;
  blend: string;
}

export function formatMoment(m: Moment): string {
  return `#${m.scene}${m.blend && m.blend !== m.scene ? `+${m.blend}` : ''}`;
}

/** Reads a moment from an address; null when it names no scene we know. */
export function parseMoment(hash: string, known: readonly string[]): Moment | null {
  const m = /^#([a-z0-9-]+)(?:(?:\+|%2B|%20)([a-z0-9-]+))?$/i.exec(hash);
  const scene = m?.[1]?.toLowerCase() ?? '';
  if (!known.includes(scene)) return null;
  const blend = m?.[2]?.toLowerCase() ?? '';
  return { scene, blend: blend !== scene && known.includes(blend) ? blend : '' };
}
