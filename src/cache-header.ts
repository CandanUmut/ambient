/** Marks the app's own complete media downloads, the only ones the service worker caches. */
export const CACHE_HEADER = 'x-hearth-cache';
export const CACHE_INIT: RequestInit = { headers: { [CACHE_HEADER]: '1' } };
