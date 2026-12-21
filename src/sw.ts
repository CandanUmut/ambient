/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { RangeRequestsPlugin } from 'workbox-range-requests';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import type { WorkboxPlugin } from 'workbox-core/types';
import { CACHE_HEADER } from './cache-header';

declare const self: ServiceWorkerGlobalScope;

// A new version waits until the page asks for it (main.ts does that while the page is hidden),
// so an update never reloads Hearth while someone is watching it.
self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});
clientsClaim();

// App shell, font, icons and posters: cached up front.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

/**
 * Scene media is cached the first time a scene plays. Only the app's own full download
 * (marked with this header) is stored: <video> issues its own requests that it aborts and
 * re-issues as ranges, and those must never leave a truncated entry behind.
 */
const onlyDeliberateFullDownloads: WorkboxPlugin = {
  cacheWillUpdate: async ({ request, response }) =>
    response.status === 200 && request.headers.get(CACHE_HEADER) === '1' ? response : null,
};

registerRoute(
  ({ url, sameOrigin }) =>
    sameOrigin && /\/media\/[^/]+\/[^/]+\.(mp4|webm|m4a)$/.test(url.pathname),
  new CacheFirst({
    cacheName: 'hearth-media-v1',
    matchOptions: { ignoreVary: true },
    plugins: [
      onlyDeliberateFullDownloads,
      // Serves <video> Range requests as 206 slices of the cached complete file.
      new RangeRequestsPlugin(),
      // Versioned URLs (?v=hash) mean old encodes age out; a few scenes × 2 files fit easily.
      new ExpirationPlugin({ maxEntries: 24, purgeOnQuotaError: true }),
    ],
  }),
);
