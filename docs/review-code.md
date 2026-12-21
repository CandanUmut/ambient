# Hearth: independent code review

Reviewer: independent (did not write this code). Scope: `src/**`, `index.html`, `vite.config.ts`, functional CSS.
Baseline: `npx tsc --noEmit` clean, `npx eslint .` clean, `npx vitest run` 23/23 pass.
A production build with `BASE_PATH=/ambient/` was made into a scratch directory to check base-path handling.
The icons, script, CSS and manifest all get the `/ambient/` prefix, and the SW registers at `/ambient/sw.js`. Base path is OK.

I checked every finding by reading the code. Findings marked **(speculative)** depend on browser behaviour I could not reproduce here.

---

## High

### H1. Rapid scene/quality switching leaks a whole layer (2 `<video>` decoders) forever

**`src/video/stage.ts:59-68`**

`go()` returns early when `this.layer !== layer`. The check comes _before_ the timer that destroys `old`.
Each `show()` destroys only its own `old`. So a layer that is superseded before its `go()` runs never has its predecessor destroyed.

_Scenario:_ the app shows A. The user presses `2` then `3` within the poster-decode window. Decode is ~20–100 ms for a precached poster. It can reach the full 400 ms if the poster isn't cached yet, e.g. first visit before the SW is installed.

- `show(B)` sets old=A.
- `show(C)` sets old=B and `this.layer=C`.
- B's `go` hits the guard and returns, so **A is never destroyed or removed**.

A's `LoopPlayer` stays in the DOM under C, keeps playing and keeps swapping every loop, with timers and rVFC. `stage.pause()` only pauses `this.layer`, so A also keeps playing while the page is hidden. Each repeat leaks two more video elements.

On an Android tablet this costs battery and GPU for hours. Once the hardware decoder pool runs out, new scenes can fail to start and stay stuck on the poster.

Other triggers:

- Arrow keys across the _Video quality_ radio group (Auto→1080→720). Each step calls `stage.show`.
- Tapping cards quickly.

_Fix:_ always retire `old`, whether or not this layer is still current. For example, track every non-current layer in a `Set` and destroy all of them except `this.layer` when a fade completes. Or, at the top of `show()`, immediately destroy any layer that is neither `this.layer` nor mid-fade. Also make `go` idempotent (`let done=false`): today it runs twice (decode + 400 ms timer), so `destroy()` runs twice. That is harmless, but sloppy.

### H2. Wake lock is never requested unless the user taps, so the screen sleeps on a normal relaunch

**`src/app.ts:168`, `src/app.ts:242,253`, `src/platform/wakelock.ts:35-37`**

`wakeLock.acquire()` is only called from `begin()`. `refresh()` does nothing until `wanted` is true.

The tap hint is shown only when `!visited || sound` (`app.ts:281`). So consider a returning user with sound off who opens the installed PWA (`display: fullscreen`, no tap needed) and props the tablet up:

- no hint is shown;
- no tap happens;
- no wake lock is taken;
- the device dims and sleeps at the OS timeout.

This defeats the app's main purpose. Chrome, Edge and Safari 16.4+ grant `navigator.wakeLock.request('screen')` without a user gesture to a visible document.

_Fix:_ call `wakeLock.acquire()` once at startup in `startApp()`, failures are already swallowed. Keep the call in `begin()` as a retry.

### H3. Quick A→B→A scene switch leaves scene B's audio playing under scene A

**`src/audio/engine.ts:163-173`**

`start()` returns at line 164 when `this.voice?.sceneId === scene.id`. It does this **before** incrementing `generation`.

_Scenario:_ voice A is playing.

1. `setScene(B)` calls `start(B)` (gen=n). It awaits fetch+decode of a 100 s buffer, often 0.3–1.5 s on a tablet.
2. The user switches back: `setScene(A)` calls `start(A)`, which returns immediately without bumping the generation.
3. B's decode finishes. `gen === this.generation`, so B's voice is created and A fades out.

Video shows A, speakers play B, indefinitely. This is easy to hit with the `2`,`1` keyboard shortcuts.

_Fix:_ bump `generation` before the early return. Also add `if (this.scene?.id !== scene.id) return;` after the `await`.

### H4. Controls never auto-hide after tapping a bar button on touch devices (sticky `:hover`)

**`src/app.ts:112-116`** (`isHeld` → `.controls:matches(':hover')`), **`src/ui/idle.ts:43-47`**

Mobile Chrome and Safari apply `:hover` to the tapped element and keep it until the user taps somewhere else. After tapping Sound, Full screen or the volume slider, `.controls:hover` stays true. `hide()` then re-arms every 4 s forever, and the glass bar sits over the wallpaper. That brings back the backdrop-filter cost the design avoids, plus OLED burn-in risk.

The bar only hides after the user taps the _background_, and that tap itself shows the controls again. **(Speculative, but sticky hover is long-standing mobile behaviour; verify on the Android tablet.)**

_Fix:_ only consider hover for fine pointers: `fine && controls.matches(':hover')`. Better: track `pointerenter`/`pointerleave` on `.bar` with `e.pointerType === 'mouse'`.

---

## Medium

### M1. Swap-failure path ignores `wantPlaying` / `destroyed`, so video restarts while hidden

**`src/video/loop-player.ts:162-167`**

`pause()` and `destroy()` call `to.pause()`, which rejects the pending `to.play()` promise with `AbortError`. The rejection handler then runs `from.currentTime = 0; from.play()` unconditionally.

- _Page hidden mid-swap_ (≈400 ms window per 40 s loop): the outgoing video starts playing again in the background. `onPlaying` (line 102) does not check `wantPlaying`, so a timer is scheduled too. The video decodes in a hidden tab until it ends.
- _Scene switch mid-swap:_ `destroy()` triggers the same path on an element whose `src` was just removed. That is harmless but wasteful.

When `to` genuinely fails, `from` is still playing, so `play()` fires no `playing` event and `schedule()` is never re-armed. `from` runs to `ended` through the 1 s handle, then jumps back. The result is a visible 1 s back-jump every other loop.

_Fix:_ in the rejection handler, `if (this.destroyed || !this.wantPlaying) { this.swapping = false; return; }`. After rewinding, call `this.schedule()` explicitly. Also add `if (!this.wantPlaying) return;` to `onPlaying`.

### M2. No watchdog on a swap, so a stalled `to.play()` freezes the picture **(speculative)**

**`src/video/loop-player.ts:139-168`**

`swapping` stays `true` until `to.play()` settles. A paused standby on Android may have had its pipeline idle-suspended, or its buffer evicted while offline with an uncached scene. If play() never resolves, `from` reaches `ended`, `onEnded` → `swap()` is a no-op (already swapping), and the last frame stays frozen.

_Fix:_ start a ~1.5 s timeout in `swap()`. If `reveal` hasn't run, reset `swapping`, `to.pause()`, rewind `from`, play it and reschedule.

### M3. AudioContext renders silence for hours when sound is off

**`src/audio/engine.ts:71-94`, `src/app.ts:169`, `engine.ts:219-233`**

`begin()` always calls `audio.unlock()`, which creates and resumes an `AudioContext` even when sound is off (the default on a first visit). `stopAll()` never suspends it.

A running context with a compressor keeps the audio device and the audio thread awake for the whole session. That costs measurable battery on Android and laptops, and it is pure waste.

_Fix:_ in `stopAll()` (and in `unlock()` when `!enabled`), call `ctx.suspend()`. In `setEnabled(true)`, resume. Creating the context lazily is fine, but it should not run while silent.

### M4. `setValueAtTime` inside an active `setValueCurveAtTime` can throw outside the try/catch **(speculative per engine)**

**`src/audio/engine.ts:25-39`, `121-127`**

`rampTo` wraps only `setValueCurveAtTime` in try/catch. A 2 s equal-power curve can be in progress, for example on master after `unlock`/`resume` or on a voice during a crossfade. If `rampTo`/`suspend` runs then (volume slider, page hidden, another scene switch), `cancelScheduledValues(t)` must cancel the _active_ curve, because its start time is `< t`.

The current spec requires that. Engines that only remove events with `time >= t` will throw `NotSupportedError` from `setValueAtTime(cur, t)`. Older Firefox and WebKit builds have done this.

In `suspend()`, a throw skips `ctx.suspend()`, so sound keeps playing while hidden.

_Fix:_ use `cancelAndHoldAtTime` where available (Chrome, Safari). Wrap all of `rampTo` in try/catch, falling back to `param.value = target`. Alternatively, drop value curves and use `setTargetAtTime`, which never conflicts.

### M5. Suspend/resume races leave audio dead or playing while hidden

**`src/audio/engine.ts:121-132`**

Both functions gate on `ctx.state`, which only changes when the async call completes.

- _hidden → visible quickly:_ `suspend()` has set master to 0 and called `ctx.suspend()`. `resume()` still sees `'running'` and returns. The suspend then completes, and audio stays silent until the next visibility cycle.
- _visible → hidden quickly:_ `resume()` is pending. `suspend()` sees `'suspended'` and skips. The resume completes and `applyMaster(1.2)` fades sound **in while hidden**.

The `pageshow` + `visibilitychange` double call on bfcache restore (`app.ts:256-259`) widens this.

_Fix:_ track the desired state (`this.wantRunning`). Always call `suspend()`/`resume()` and re-check the desired state in each promise's `.then`. Also handle Safari's `'interrupted'` state in `resume()`.

### M6. SW update reloads the page under the user, losing fullscreen, audio and wake lock

**`vite.config.ts:21` (`registerType: 'autoUpdate'`), `src/sw.ts:13-14`, `src/main.ts:13-15`**

`node_modules/vite-plugin-pwa/dist/client/build/register.js` was checked: in auto mode it calls `window.location.reload()` on the `activated` event when `isUpdate`. With `skipWaiting()` + `clientsClaim()`, the first launch after every deploy reloads ~1–3 s in, once the new precache is downloaded.

If the user already tapped "begin" by then, they lose fullscreen, sound (the context needs a new gesture) and the wake lock (see H2). The hint reappears.

_Fix:_ pass `onNeedReload` to `registerSW`. It should defer the reload until the page is hidden or the next launch, or reload silently only when `!started`. Or use `registerType: 'prompt'` and apply the update on the next visibility-hidden.

### M7. First-visit scene is never warm-cached, so it isn't available offline

**`src/video/stage.ts:88-100`, `74`**

`scheduleWarmCache` checks `navigator.serviceWorker?.controller` **when `ready` resolves**. On a first visit the SW is still installing, since the precache is ~460 KB. The video usually starts first, so the check fails, nothing is scheduled, and nothing retries. That breaks the README/About promise: "Scenes you have watched keep working offline".

Also, `stage.pause()` clears `warmTimer` and `resume()` doesn't re-arm it. Hiding within 12 s of the start loses the warm-up too.

_Fix:_ check `controller` inside the timeout, and retry on `navigator.serviceWorker` `controllerchange`. Re-arm in `resume()`.

### M8. Media is cached forever under unversioned URLs, so a re-encoded loop can't update

**`src/sw.ts:31-43`, `src/scenes.json` (`media/<id>/video-1080.mp4` etc.)**

The media route is `CacheFirst` with a fixed cache name (`hearth-media-v1`), no `maxAgeSeconds`, and file names without content hashes. If a scene is re-processed, `scenes.json` (in the JS bundle) updates but the cached file does not. A new `loopSeconds`/`handleSeconds` combined with an old file gives a visible jump at every seam, and offline users never recover.

_Fix:_ have `process-media.sh` emit hashed file names, or add `?v=<hash>` from `scenes.json` to `assetUrl`, and drop stale entries on SW activate. At minimum, bump the cache name whenever media changes.

---

## Low

- **L1** `src/platform/wakelock.ts:20-32`: concurrent `acquire()` calls are not de-duplicated. `fullscreenchange` + `visibilitychange`, `pageshow` + `visibilitychange`, and Safari firing both `fullscreenchange` and `webkitfullscreenchange` all lead to two `request()` calls while `sentinel` is null. One sentinel gets orphaned. Its `release` handler later sets `this.sentinel = null` while the other lock is still held. _Fix:_ keep an in-flight promise, and in the release handler only null the sentinel if `this.sentinel === s`.
- **L2** `src/app.ts:214-230`: shortcuts ignore `e.repeat`. Holding `S` or `F` toggles sound or fullscreen at key-repeat rate. _Fix:_ `if (e.repeat) return;`.
- **L3** `src/app.ts:194-200` + `222`: if the first key is `F`, `begin()` requests fullscreen, then the shortcut calls `toggleFullscreen()`. `isFullscreen()` is still false, so it requests again. That is harmless in Chrome, but it's a double request. Similarly, if `S` is the first key for a sound-on user, `begin()` starts the fade-in and the shortcut immediately turns sound off.
- **L4** `src/video/stage.ts:22`: `visible` starts `true` regardless of `document.visibilityState`. A page that loads hidden (background tab, PWA relaunched behind the lock screen) calls `play()` while hidden. _Fix:_ initialise from `document.visibilityState`.
- **L5** `src/audio/engine.ts:211-217`: `release()` runs only from a fading voice's `onended`. Buffers decoded for scenes that were skipped stay in the map, at ~39 MB each for 100 s at 48 kHz stereo float. That happens on the first voice, when no old voice fades out. Also `p.catch(() => this.buffers.delete(id))` (line 157) can delete a _newer_ promise for the same id after `stopAll()` and a reload. _Fix:_ call `release()` after `start()` succeeds, and delete only if `this.buffers.get(id) === p`.
- **L6** `src/clock/clock.ts:65-73` **(speculative)**: on macOS, Chrome's timers use a monotonic clock that pauses during system sleep. After waking with the page still "visible" (no `visibilitychange`), the clock can show stale time for up to 60 s. _Fix:_ also `resync()` on `focus`/`pageshow`, or in the tick compare the expected and actual time.
- **L7** `src/app.ts:109`: closing settings schedules `settingsView.reset()` 400 ms later without cancelling it. If the sheet is reopened into About within 400 ms, the view flips back to main while the user is reading it.
- **L8** `src/ui/panel.ts`: panels are `role="dialog"` but there is no focus containment. Tab moves from the last control in the panel to the bar or the page. The settings dialog keeps `aria-labelledby="settings-title"` while the About view is shown, so its name stays "Settings". Minor a11y.
- **L9** `src/video/stage.ts:95` + `loop-player.ts:33`: first play of a scene downloads the video through `<video>` (Firefox/Safari may fetch it again for the second element), then again in full for the warm cache. That is roughly 50–75 MB per 1080p scene on a metered connection. Consider warm-caching only on Wi-Fi, or skipping it when `saveData` is on.
- **L10** `src/app.ts:46-49`: settings are saved on a 250 ms debounce with no `pagehide` flush. A change made right before closing the tab is lost.
- **L11** `src/styles/controls.css:36-44`: the "Tap to begin" hint is hidden along with the controls after 4 s idle. A returning sound-on user who looks back later sees no prompt (any touch brings it back). This is probably intended, so it's listed only for awareness.

## Checked and OK

- **Loop-player happy path:** `is-active`/`is-behind` stacking never exposes the background, so there is no black frame. rVFC runs only in the last ~0.4 s, so there is no per-frame JS while idle. `pause()`/`play()` after `reveal` re-arms correctly through the 380 ms timeout.
- **Audio:** the generation counter correctly cancels stale loads after `setEnabled(false)`. Toggling on/off within 800 ms reuses the voice. Fading voices are disconnected on `onended`.
- **Clock:** boundary scheduling from the wall clock (no drift), DST and midnight handled by re-formatting every tick, and resync on visibility.
- **Idle hider:** `pointermove` is throttled to 4 Hz and filtered to mouse input. Hidden bar uses `visibility:hidden`, so its backdrop-filter is skipped.
- **Fullscreen first tap:** a first tap on the fullscreen button doesn't double-toggle, because `begin()` skips its own request.
- **Service worker:** range requests are served from the full cached 200 via `RangeRequestsPlugin`. Only header-marked 200s are cached. The navigation fallback and precache keys resolve correctly under `/ambient/`.

---

## Round 2: re-check against the fixed code

Re-read: `src/video/stage.ts`, `src/video/loop-player.ts`, `src/audio/engine.ts`, `src/app.ts`, `src/main.ts`, `src/sw.ts`, `src/platform/wakelock.ts`, `src/scenes.ts` (`mediaUrl`), `vite.config.ts`, `src/ui/settings.ts`, `src/ui/panel.ts`. I also read the prompt-mode path in `node_modules/vite-plugin-pwa/dist/client/build/register.js`.
`tsc --noEmit` and `eslint .` are clean, and `vitest run` passes 23/23.

### Status of round-1 items

| #   | Status                           | Notes                                                                                                                                                                                                                                                                                                                                                   |
| --- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | **FIXED**                        | `show()` splices every layer above `layers[0]` before adding the new one. `go` is idempotent and checks `this.top`. The finish timer destroys every layer below the top. A→B→C at any speed ends with at most 2 layers, and `pause()`/`resume()` cover all of them. I traced 0 ms, mid-fade and post-`go` switch timings. One cosmetic residual is N1.  |
| H2  | **FIXED**                        | `wakeLock.acquire()` runs at startup (`app.ts:282`), which also sets `wanted`, so `refresh()` works without a tap.                                                                                                                                                                                                                                      |
| H3  | **FIXED**                        | `start()` bumps `generation` before the early return (`engine.ts:211`). A→B→A ends on A.                                                                                                                                                                                                                                                                |
| H4  | **FIXED**                        | Hover holds the controls only when `fine` (`app.ts:122`).                                                                                                                                                                                                                                                                                               |
| M1  | **FIXED**                        | `recover()` returns on `destroyed`/`!wantPlaying` and re-arms `schedule()` after `play()` resolves. `onPlaying` ignores events while paused.                                                                                                                                                                                                            |
| M2  | **FIXED**                        | The 1.5 s watchdog plus the `settled` flag means exactly one of reveal/recover runs. `pause()` mid-swap rejects `to.play()`, which clears the watchdog and goes to recover, which returns. Residual N7.                                                                                                                                                 |
| M3  | **FIXED**                        | `unlock()` does nothing while sound is off, so no context is created. Turning sound off ends in `stopAll()` + `sync(0)`, which suspends the context.                                                                                                                                                                                                    |
| M4  | **FIXED**                        | `rampTo` uses `cancelAndHoldAtTime` when present and has an outer catch that falls back to `param.value = target`, so it cannot throw. Firefox (no `cancelAndHoldAtTime`) may hit the abrupt fallback during a fade, which is acceptable.                                                                                                               |
| M5  | **FIXED**                        | `sync()` re-checks `enabled && visible` after both `resume()` and `suspend()` settle. I traced hide→show and show→hide in either order: the context always ends in the desired state.                                                                                                                                                                   |
| M6  | **FIXED** (speculative residual) | Prompt mode: `waiting` → `onNeedRefresh` → applied on the next `hidden` via `SKIP_WAITING` → reload on `controlling`. _Speculative:_ Android Chrome can freeze a hidden page before `controlling` is delivered, so the reload may run when the user returns. Low.                                                                                       |
| M7  | **FIXED**                        | Retries on `controllerchange`, and `resume()` re-arms it. Residual N5.                                                                                                                                                                                                                                                                                  |
| M8  | **FIXED**                        | `?v=<sha1-10>` is on every video/audio URL. The SW route tests `pathname`, so the query is fine. Cache keys and `caches.match(src)` include the query, so range requests from `<video>` still hit. Residual: obsolete versions (~25 MB each) stay until the 24-entry cap evicts them. Low: on SW activate, delete entries whose `?v` no longer matches. |
| L1  | FIXED                            |                                                                                                                                                                                                                                                                                                                                                         |
| L2  | FIXED                            |                                                                                                                                                                                                                                                                                                                                                         |
| L3  | PARTIAL                          | `F` is fixed. If `S` is the first key for a sound-on user, `begin()` starts sound and the shortcut immediately turns it off. This is arguably what the key means.                                                                                                                                                                                       |
| L4  | FIXED                            | Both `Stage` and `AudioEngine` initialise from `visibilityState`.                                                                                                                                                                                                                                                                                       |
| L5  | FIXED                            |                                                                                                                                                                                                                                                                                                                                                         |
| L6  | PARTIAL                          | A `focus` resync only helps if the window lost focus across the sleep. That is common (lock screen), but not guaranteed.                                                                                                                                                                                                                                |
| L7  | FIXED                            |                                                                                                                                                                                                                                                                                                                                                         |
| L8  | PARTIAL                          | The dialog name follows the visible view (`about-title` exists). There is still no focus containment in the panels.                                                                                                                                                                                                                                     |
| L9  | PARTIAL                          | Skipped with Save-Data. On other connections, first play still downloads the video twice.                                                                                                                                                                                                                                                               |
| L10 | FIXED                            |                                                                                                                                                                                                                                                                                                                                                         |
| L11 | Accepted (intended)              |                                                                                                                                                                                                                                                                                                                                                         |

### Audio `sync()` state machine: scenarios traced

- **Sound off at start, then on:** no context exists until the click. `setEnabled(true)` returns because there is no context. `unlock()` creates the context inside the gesture, then `sync(2)` starts the voice and fades master in over 2 s. ✔
- **On → off → on within 800 ms:** `setEnabled(true)` clears `offTimer`, so `stopAll` never runs. `sync` finds the voice still matching and only resumes and fades master up. An in-flight load aborted by the off-bump is restarted by `sync`. ✔
- **On → off (> 800 ms) → on:** `stopAll()` + `sync(0)` suspends the context. On again, `sync` resumes it and starts the voice; buffers are re-fetched from the SW cache. The double `sync` (from `setEnabled` and `unlock`) starts twice, and the generation counter drops the first. ✔
- **Hidden while fading:** `suspend()` → `sync(0)` holds master and ramps it to 0, then suspends. Visible again → `sync(1.2)` fades in from the held value. A suspend promise that settles after re-show calls `sync(1.2)` again. ✔
- **Scene switch while the context is suspended or resuming:** `start()` schedules relative to the frozen `currentTime`, and everything plays out after the resume. ✔ (Safari caveat: N4.)

### New findings

No new High or Medium issues. New Low items:

- **N1** `src/video/stage.ts:39`: switching again while a layer is mid-fade destroys that layer instantly. The picture snaps back to the old base scene, then the newest scene fades in, so there is a visible hard cut. _Fix:_ if the fading layer is more than about half shown, drop the base instead. Or keep the fading layer's `el` (poster) and destroy only its player.
- **N2** `src/audio/engine.ts:161`: `sync()` starts `start(this.scene, 0)` whenever `voice.sceneId !== scene.id`. If it runs during a pending scene crossfade, for example the `suspend().then → sync(1.2)` path after a quick hide/show, the 2 s crossfade becomes a 50 ms cut. _Fix:_ track the pending scene id and skip when `start()` for that scene is already in flight.
- **N3** `src/audio/engine.ts:161,240`: when sound is switched on and the buffer must be re-decoded (after `stopAll` cleared it), the voice gain ramps over only 50 ms. It enters abruptly partway through master's 2 s fade. _Fix:_ use the remaining master-fade time, or about 1 s, as the voice fade when it was started by `sync`.
- **N4** (speculative, Safari): `sync()` after a visibility change calls `ctx.resume()` outside a gesture. If Safari rejects it, the rejection is swallowed, and later taps do not call `unlock()` because `begin()` runs only once. Sound stays off until the user toggles it. _Fix:_ in the capture click/keydown handler, call `audio.unlock()` whenever sound is on and the context isn't `running`.
- **N5** `src/video/stage.ts:116`: each warm-cache attempt with no controller adds a `{once:true}` `controllerchange` listener. When no SW ever takes control (dev mode, private windows, SW disabled), one listener accumulates per visible period. That is tiny but unbounded. _Fix:_ keep one flag-guarded listener.
- **N6** (speculative) `src/audio/engine.ts:170-171`: the 50 ms master ramp to 0 is immediately followed by `ctx.suspend()`, so the ramp may not render before the suspend. That would leave a small click on hide. _Fix:_ `setTimeout(() => ctx.suspend(), 60)`, re-checking the desired state.
- **N7** `src/video/loop-player.ts:319-322`: if `from.play()` rejects inside `recover()`, for example a source error, nothing retries. The player sits paused on its last frame. _Fix:_ on rejection, retry once after a delay, or let `Stage` drop the `is-playing` class so the poster shows.
