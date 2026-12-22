# Hearth — Plan

A calm, premium "living wallpaper": real looping footage, matching real ambient sound, and an
elegant clock. Open it, tap once, enjoy.

## 1. Architecture

```
index.html ─ main.ts ─┬─ store.ts        settings/last scene/volume in localStorage (try/catch, schema-checked)
                      ├─ scenes.ts       typed + validated import of src/scenes.json (build-time, so the
                      │                  poster URL is known synchronously → instant poster)
                      ├─ video/stage.ts  scene layers; crossfades between scenes (1.2 s)
                      │   └─ loop-player.ts  two <video> elements per scene, swapped at the loop point
                      ├─ audio/engine.ts Web Audio: buffer source (loop) → scene gain → master gain → limiter
                      ├─ clock/clock.ts  minute-boundary scheduler, Intl formatting, burn-in drift
                      ├─ ui/*            bottom bar, scene tray, settings sheet, about, hint, idle-hide
                      └─ platform/*      wake lock, fullscreen, visibility, input-modality detection
service worker (vite-plugin-pwa / Workbox generateSW)
  precache: app shell, font, icons, posters
  runtime:  /media/**  CacheFirst + RangeRequestsPlugin (+ cacheable 200 only, expiration)
```

No framework, no per-frame JS, no WebGL. All animation is CSS transitions on `opacity`/`transform`.

### Seamless loops — the "handle" technique

Native `<video loop>` stutters on some browsers, and AAC decoders add priming silence that
breaks `AudioBufferSourceNode` loops. Both are solved the same way: each media file is the
seamless loop **plus extra copies of the loop's own audio/video at the edges** ("handles"),
and the app jumps between two points exactly one loop-length apart. Because the content at
those two points is identical, small timing errors are invisible/inaudible.

- **Video file** = `loop (L s)` + `first 1.0 s of the loop again`. Player A plays; when it reaches
  `L` (timer computed from `currentTime`, refined with `requestVideoFrameCallback` only during the
  last ~0.4 s), player B (pre-buffered, paused at 0) starts and becomes visible; A pauses and rewinds
  to 0 as the new standby. Both show the same picture during the 1 s handle, so a short
  opacity crossfade (300 ms) hides any jitter. Two decoders run only for ~1 s per loop.
- **Audio file** = `last 0.5 s of loop` + `loop (L s)` + `first 0.5 s of loop`. The buffer source plays
  with `loop = true`, `loopStart = 0.5`, `loopEnd = 0.5 + L`. Any decoder priming offset < 0.5 s
  shifts both points equally onto identical content, so the loop stays gapless on every browser.
- `L`, the handle sizes and the per-scene loudness live in `scenes.json`, written by the media script.

## 2. File layout

```
index.html
public/
  media/<scene>/video-1080.mp4  video-720.mp4  [video-1080.webm]  poster.webp  audio.m4a  audio.webm
  icons/  (PWA icons, maskable)
src/
  main.ts  app.ts  store.ts  scenes.ts  scenes.json  types.ts
  video/ stage.ts loop-player.ts quality.ts
  audio/ engine.ts
  clock/ clock.ts format.ts
  ui/    bar.ts tray.ts settings.ts about.ts hint.ts idle.ts icons.ts dom.ts
  platform/ wakelock.ts fullscreen.ts visibility.ts input.ts
  styles/ tokens.css base.css stage.css clock.css bar.css sheet.css
scripts/
  process-media.sh        repeatable raw → web media pipeline (ffmpeg); writes loop metadata
  media-qa.sh             renders loop seams ×3, measures loudness, checks budgets
  check-budgets.mjs       CI guard: file sizes + total site size
tests/ unit/ (Vitest)  e2e/ (Playwright)  perf/ (5-minute CDP traces)
.github/workflows/ ci.yml (PR)  deploy.yml (main → Pages)
docs/ PLAN.md REVIEW.md
CREDITS.md  README.md  lighthouserc.json
assets-raw/  (git-ignored) original downloads + checkpoint review material
```

Adding a scene = drop raw files in `assets-raw/<id>/`, run `scripts/process-media.sh <id>`,
add one entry to `src/scenes.json` (the script prints it).

## 3. UX spec

**Launch.** The poster of the last-used scene is painted on first frame (CSS background on the
stage, image preloaded by `<link rel=preload>` for the default scene). The video fades in (800 ms)
once it is actually playing. A quiet "Tap to begin" hint appears once (first visit, and any visit
where audio/fullscreen still need a gesture) and fades after the first tap.
First tap: request full screen (if supported and not already), acquire wake lock, and if sound is
enabled fade audio in over 2 s. Sound is **off** on the very first visit; afterwards it is remembered.

**Controls.** One translucent dark-glass pill, bottom-centre, 4 buttons with 1.5 px-stroke line
icons: Scenes · Sound (+ inline volume slider when on) · Full screen · Settings. That is three
visible controls plus the settings button. They auto-hide after 4 s of no input (the cursor
hides too, on laptops); any tap, pointer move or key brings them back. When hidden the bar is
`visibility:hidden`, so its `backdrop-filter` costs nothing over the playing video.

**Scenes tray.** A row of poster cards with names, slides up above the bar. Selecting a scene
crossfades video (1.2 s) and audio (2 s) with the new scene's poster underneath, so there is no black flash.

**Settings.** A bottom sheet on touch / narrow screens, a compact floating panel on laptops.

- Time: 12h / 24h (default 12h) · Show seconds (off) · Show date (on)
- Clock: size S / M / L · position Bottom-left (default) / Top-left / Center
- Dim: 0–70 % darkening overlay
- Video quality: Auto / 1080p / 720p (Auto = 1080p when the screen's long side × DPR ≥ 1600 and
  Save-Data is off, otherwise 720p)
- Keyboard shortcuts (shown on laptops only) · a quiet note if Wake Lock is unsupported
- About: what Hearth is, credits and licenses for every asset, the font license.

**Keyboard (fine pointer + hover devices only).** 1–9 scenes, S sound, F full screen, Esc close.

**Clock.** Inter Variable (OFL, self-hosted via fontsource, latin subset), weight ~200, tabular
figures, `clamp()`-sized: M ≈ `clamp(4.5rem, 14vmin, 11rem)`. Date below in small, wide-tracked
uppercase. Colour `#F2EDE6` mixed ~10 % with the scene accent, a soft multi-layer text shadow.
Updates are scheduled to the next minute boundary (or second, when seconds are on) with
`setTimeout`, re-synced on `visibilitychange`. Burn-in protection: every 5 min, translate to a new
random offset within ±12 px over 3 s.

**Visual language.** Dark, warm, quiet. Tokens: spacing 4·8·12·16·24·32·48; radii 12·20·28;
UI motion 240–360 ms `cubic-bezier(.2,.7,.2,1)`; scene motion 1.2 s+. Static radial vignette over
the video. `prefers-reduced-motion`: crossfades shorten to plain fades, no drift animation (drift
still happens, instantly), video still plays.

## 4. Reliability & efficiency

- H.264 High profile MP4 (hardware decoded almost everywhere); 1080p ≈ 4.5 Mbps, 720p ≈ 2 Mbps.
- Web Audio graph: `AudioBufferSourceNode(loop)` → scene `GainNode` → master `GainNode` →
  `DynamicsCompressorNode` (threshold −6 dB, ratio 20, knee 0, fast attack) → destination.
  Only the active scene (and the one fading out) stay decoded; others are released.
  Opus/WebM chosen when `canPlayType` supports it, else AAC/M4A.
- Wake Lock while visible; re-acquired on `visibilitychange` and `fullscreenchange`.
- Hidden page: pause video, and on touch devices suspend `AudioContext` (on laptops the sound
  carries on behind another tab). Visible again: resume with short fades.
- Offline: app shell + posters precached; each scene's video (chosen quality) and audio are cached
  on first play. The app issues one full `fetch()` of the video so a complete 200 response lands in the
  cache; later `Range` requests from `<video>` are sliced from it by Workbox's RangeRequestsPlugin.

## 5. Size budgets

| Item                                  | Budget                                      |
| ------------------------------------- | ------------------------------------------- |
| Video 1080p per scene                 | ≤ 30 MB (target ~25 MB for a ~40–45 s loop) |
| Video 720p per scene                  | ≤ 12 MB                                     |
| Audio per scene (m4a + webm together) | ≤ 3 MB                                      |
| Poster (WebP)                         | ≤ 150 KB                                    |
| JS (gzip) / CSS (gzip) / font         | ≤ 40 KB / ≤ 12 KB / ≤ 60 KB                 |
| Any single file                       | < 40 MB (GitHub hard limit 100 MB)          |
| Whole published site                  | ≲ 150 MB for 3 scenes (well under 1 GB)     |

`check-budgets.mjs` runs in CI and fails the build when a budget is exceeded.

## 6. Test plan

- **Unit (Vitest):** clock formatting (12/24h, seconds, date, locales), next-boundary scheduling
  with fake timers, burn-in offset bounds; store (corrupt JSON, quota/security errors → defaults);
  `scenes.json` schema + referenced files exist + budgets; quality selection.
- **E2E (Playwright, real Chrome channel because Chromium builds lack H.264/AAC):** first-visit
  hint and tap, poster then video playing, scene switch, sound toggle (AudioContext running),
  settings persistence across reload, 12/24h clock with a mocked clock, offline reload after the
  service worker is ready, keyboard shortcuts on desktop only.
- **Screenshots:** every scene at 1280×800, 800×1280, 1920×1200, 1440×900.
- **Performance:** a 5-minute run per scene over CDP: main-thread CPU %, dropped frames
  (`getVideoPlaybackQuality`), JS heap over time, and the video decoder name / whether it is a
  platform (hardware) decoder from the CDP Media domain.
- **Lighthouse CI:** performance, accessibility, best practices (targets ≥ 95 for a11y and BP).
  Lighthouse 12 removed the PWA category, so installability (manifest, icons, SW) is checked
  in Playwright instead.
- **Media QA:** each loop seam rendered three times in a row and inspected (frame difference
  around the seam, spectrogram/RMS around the audio seam), loudness within ±1 LU across scenes.

## 7. Deployment

GitHub Actions. PRs run lint, typecheck, unit, e2e and Lighthouse. Pushes to `main` run the same,
then build with `BASE_PATH=/<repo>/` and deploy with `actions/upload-pages-artifact` +
`actions/deploy-pages`. No Git LFS; only processed media is committed.
