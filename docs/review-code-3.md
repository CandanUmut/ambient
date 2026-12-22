# Code review 3: night light, still picture, sleep wake, sound blend, minute settle

Scope: `git diff 7b68158..HEAD -- src index.html` (commits acfac16, b90f3e9, 508030d, e3d9aab),
read together with the files it touches.

How the findings were checked:

- `npm run typecheck` passes, and `npx vitest run` passes (27 tests).
- `npm run build`, then `vite preview --port 4199`, probed with Playwright on Edge. The clock was
  fixed with `page.clock.setFixedTime` at 14:00, 19:00, 23:00 and 06:00, and settings were seeded in
  `localStorage`.
- Everything else was traced by reading the code.

A finding is listed only if a probe confirmed it or the code path shows it for certain.

---

## High

### H1. Lighting the room does nothing, and waking from the sleep timer takes about 90 s to brighten

`src/styles/stage.css:199-231`, `src/app.ts:665`

There are two cascade-order bugs. All the rules involved have the same specificity (0,3,0), so the
rule that comes later in the file wins.

1. **`.app[data-night] .dim` matches all the time.** `followDay()` writes
   `app.dataset.night = String(isNight())`, so the attribute is always present: it is `"false"` in
   the daytime, and it is set even when "Follow the time of day" is off. The rule sits after the
   `[data-lighting]` and `.is-lit` rules, so its `transition: opacity 90s` overrides both of them.
2. **`.is-lit` overrides `[data-lighting]`.** `lightRoom()` adds both in the same task. `.is-lit`
   comes later (line 203 after line 199), so its 2.4 s transition replaces `transition: none`. The
   picture therefore never jumps to 0.92 instantly. It starts a slow transition, and two frames later
   it is sent back. The text rules have the same problem: both use `!important`, and `.is-lit` at
   line 211 overrides `[data-lighting]` at line 206.

Measured:

- **Begin, 14:00:** `.dim` has `transition-duration: 90s`. Sampled every frame for 3.5 s, the
  highest `.dim` opacity was `2e-7` and the lowest `.clock-frame` opacity was `1`. The "lamp being
  lit" and "text arrives last" effects never show.
- **With `data-night` removed:** the transition is still `2.4s` and the highest opacity is `0`.
  Bug 2 alone is enough to kill the effect.
- **Waking from the sleep timer** (`wakeUp`, user dim 0.10): `.dim` opacity was 0.880 at +0.5 s,
  0.880 at +1.5 s, 0.878 at +3 s and 0.876 at +5 s. The user taps a black screen and it stays almost
  black for more than a minute, on an ease-in-out curve, so the change is hardly visible for the
  first several seconds. This happens at any time of day.
- **Reduced motion:** the 600 ms override (line 216) loses to the same 90 s rule.

Minimal fix:

- Only flag the hours that matter. Set `data-night` only when dimming is on and it is night, and
  delete it otherwise.
- Keep the slow fade for the morning edge by using a temporary class instead of the attribute. In
  `followDay`, when `effectiveDim()` changes, add `night-fade` and remove it after 90 s.
- Put the rules in this order, so the later and stronger states win:

```css
.app.night-fade .dim { transition: opacity 90s var(--ease-inout); }
.app.sheet-open .dim { transition: opacity var(--t-slow) var(--ease); }
.app.is-lit .dim { transition: opacity 2400ms var(--ease-inout); }
.app.is-lit .clock-frame, .app.is-lit .weather { transition: opacity 1200ms var(--ease) 1400ms !important; }
/* [data-lighting] must come after .is-lit: both are present in the first frame */
.app[data-lighting] .dim { opacity: 0.92; transition: none; }
.app[data-lighting] .clock-frame, .app[data-lighting] .weather { opacity: 0 !important; transition: none !important; }
.app[data-asleep] .dim { … }   /* stays last */
```

The reduced-motion `.is-lit` block has to move below the `.is-lit` rules as well. Add an e2e test
that samples `#dim` opacity just after Begin and expects a value above 0.5.

---

## Medium

### M1. Keyboard focus is lost when coming back from Playback

`src/ui/settings.ts:113` and `src/ui/settings.ts:364-367`

`show('main')` puts focus back with `view.querySelector('[data-goto="${prev}"]')`. The new night
note's "Change" button also has `data-goto="playback"`, and it comes before the Playback link in the
DOM, so `querySelector` returns the button. Outside night hours, or when the user's dim is already at
or above the floor, the note is `hidden`. `focus()` on a hidden element does nothing, the Back button
that had focus is hidden with its view, and focus falls to `<body>`.

Measured at 14:00: Settings → Playback (Enter) → Back (Enter) leaves `document.activeElement` as
`BODY`. This happens every time outside the night hours.

Minimal fix: take `data-goto` off the note's button, so its click handler alone does the navigation.
Or have the focus query skip hidden elements:

```ts
[...view.querySelectorAll<HTMLElement>(`[data-goto="${prev}"]`)]
  .find((el) => el.offsetParent)
  ?.focus();
```

### M2. The blend shows "None" while a blend is still saved, and "None" cannot clear it

`src/ui/settings.ts:835, 861-863`, `src/app.ts:104-107`

When `settings.blend` is the current scene, for example blend "Rain" while on the Rain scene, the
sync code checks "None", because the scene's own chip is hidden. `settings.blend` stays `'rain'`.
Clicking "None" fires no `change` event because it is already checked, so the user cannot clear the
blend from here. After moving to Fireside, rain starts playing under the fire, even though the panel
last said "None".

Measured: with `scene: 'rain', blend: 'rain'` seeded, "None" is shown checked, and after clicking it
the stored `blend` is still `"rain"`.

Minimal fix: listen for `click` as well as `change` on the chips, so a click on an already-checked
"None" still sends `onChange({ blend: '' })`. Or show the saved blend honestly. For example, keep a
"None" chip and the note "Rain plays on the other scenes", or clear `blend` in `setScene` when the
user moves to the blend's own scene.

---

## Low

### L1. `followDay` can read the time on both sides of a boundary

`src/app.ts:661-670`

`lightBand()`, `isNight()` (twice) and `effectiveDim()` inside `applyLook()` each call `new Date()`.
On a 21:59:59.999 → 22:00 edge, the stored key can say "not night" while `--dim` is already set to
night. The next tick fixes it, so the state is never wrong for long, but it does mean one extra
re-apply. It also delays `settingsView.update`, so the night note can show up to a minute late.

Fix: take `const now = new Date()` once, and pass it to `lightBand(now)`, `isNight(now)` and
`effectiveDim(now)`.

### L2. Night state is not refreshed when the page becomes visible again

`src/app.ts:625-641, 671`

`followDay` runs only from a 60 s interval that is not aligned to the minute. When the tab comes back
(`onVisibility`), or the laptop wakes and the window gets focus, the light band can stay out of date
for up to a minute. Under Chrome's heavy throttling of hidden tabs it can be longer.

Fix: call `followDay()` next to `clock.resync()` in `onVisibility` and in the `focus` handler.

### L3. With the sheet open at 22:00 or 07:00, the night fade takes 0.4 s instead of 90 s

`src/styles/stage.css:229`

`.app.sheet-open .dim` always overrides the night transition, so a band change that happens while the
sheet is open jumps. This is easy to hit at 07:00 or 22:00 with Settings left open. After the H1 fix,
it is enough to put `.night-fade` after `.sheet-open`, or to give the sheet rule a
`:not(.night-fade)`.

### L4. Still picture still downloads video that is never shown

`src/video/stage.ts:49-64, 92-96`

With Still picture on, a new layer, whether from a scene or quality change or from startup, never
plays. `ready` never resolves, so `.loop` stays at opacity 0 and the poster shows. Meanwhile both
`<video>` elements have `preload='auto'` and buffer the file. `resume()` also calls
`scheduleWarmCache()`, which downloads the whole video 12 s later.

There is also an inconsistency. Turning Still on holds the current video frame, but a scene or
quality change while Still is on shows the poster instead.

Fix: build the `LoopPlayer` with `preload='none'` (or `metadata`) while still, and switch to `auto`
in `setStill(false)`. Skip `scheduleWarmCache` while `this.still` is true.

### L5. A blend sound that fails to load is fetched again on every slider step

`src/audio/engine.ts:147-179, 259-266`

When the blend's audio fails to load (offline and not cached), `load()` deletes the rejected promise.
After that, every `setLayer(sameScene, level)` with no `this.layer` calls `startLayer` again, and
each call starts a new fetch. Dragging the Level slider sends about 18 requests, and every
`resume()` sends one more.

Fix: remember the failure, for example `private layerFailed = ''`. Skip `startLayer` for that id
until the scene changes or the network comes back (`online` event).

### L6. A saved blend for a scene that no longer exists leaves the chips with nothing checked

`src/store.ts` (`blend` validator), `src/ui/settings.ts:861`

The validator accepts any kebab-case id. If the blend scene is later renamed or removed, no radio is
checked, not even "None". The audio side handles it correctly: `find` returns `undefined`, so no
layer plays.

Fix: in `sync`, treat an id that is not in `o.scenes` as `''`. Or check `blend` against the scene
list after `loadScenes()`.

### L7. The night note's button has a vague name

`src/ui/settings.ts:365-369`

A screen reader moving through the buttons hears just "Change". Fix: add
`aria-label="Change Follow the time of day"`, or have the visible text say "Playback settings".

### L8. Minute settle is skipped when the hour gains or loses a digit

`src/clock/clock.ts:87`

`animate` requires `prev.length === t.hm.length`, so 9:59 → 10:00 and 12:59 → 1:00 (12-hour) show no
settle. The digits are always correct: the comparison is position-wise and only runs when the
lengths match, and `setOptions` resets `lastHm`, so switching between 12-hour and 24-hour never
animates. This is a missed effect, not wrong output.

If you want the effect there too: when the lengths differ, animate every digit (`animate = !!prev &&
prev !== t.hm`, with `prev[offset + i] === ch` only checked when the lengths match).

---

## Checked and found sound

- **Order of declarations.** `followDay` is used in `update()` before it is declared (line 661), and
  `lightRoom` is used in `wakeUp()` before line 455. Both are only reached from event listeners, and
  no listener can run before `startApp()` returns. `SettingsView`'s constructor never calls
  `onChange`. `settingsView` exists before `followDay()` first runs.
- **Audio layer lifetime:**
  - Sound off: the 800 ms timer runs `stopAll`, which stops `this.layer`. Sound on: `sync` starts it
    again.
  - Off and on again within 800 ms: the timer is cancelled and the layer is kept.
  - Page hidden and shown: the layer is kept, and `sync` starts it again only if it is missing.
  - Blend equal to the scene: `applyBlend` passes `null`, and the layer fades out.
  - Fast switching (A, B, C with blend B): `layerGen` plus the `layerScene` check let only the
    latest load start. `release()` keeps `layerScene` and any voice that is fading out.
  - No path was found that leaves two layer voices playing, or a voice playing after `stopAll`.
- **Still picture with visibility, scene change and quality change.** `resume()` and `show()` both
  honour `this.still`. Pausing during a loop swap aborts the swap cleanly: `play()` is rejected, then
  `recover` returns because `!wantPlaying`, or `reveal` pauses `to`.
- **Night bands.** 05:00–07:00 is `dawn` with the night dim (measured at 06:00: `dawn`, `--dim 0.5`).
  At 19:00 the band is `evening` with no dim, and the note is hidden. At 23:00 the band is `night`,
  `--dim` is 0.5, and the note shows. These match the note text, "10 PM to 7 AM".
- **No per-frame JS while idle.** Only a 60 s interval was added, plus two rAFs once per
  `lightRoom`. The settle, dim and colour changes are CSS opacity, translate and colour transitions.
- **`dateShown`.** The comma is replaced only when it is the literal right after `weekday`. Locales
  where the weekday comes last, or that use another separator, are left alone. Screen readers still
  get `t.date` through `aria-label`.

## Noticed, but older than this diff

- `goToSleep` calls `audio.setEnabled(false, 30)`, but `setEnabled` ignores `fadeSeconds` when
  turning off (it uses `applyMaster(0.6)`). The sound cuts out in 0.6 s while the picture takes 60 s
  to fade.
- With seconds shown, `render()` rebuilds `.clock__colon` every second, so its 4.8 s breathe
  animation restarts each second and never completes. Fix: keep one colon element and update only
  the text nodes around it.
