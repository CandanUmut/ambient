# Hearth: accessibility, UX and product review

This is an independent review of the build at `ae1ae9e`. I read `index.html`, `src/app.ts`, `src/ui/*.ts`,
`src/styles/*.css` and `src/weather/weather.ts`, and looked at the screenshots in `docs/screenshots/`.
I also drove a production build in Edge through Playwright, with axe-core 4 (WCAG 2.0/2.1/2.2
A+AA plus best practice), keyboard walks, target-size measurement, ARIA snapshots, a tablet
emulation (800×1280, touch) and a 320×256 reflow check.

**Overall:** the bones are good. It uses real `<button>`s, native radios and checkboxes under the
custom chips, tiles, swatches and segmented controls, `role="switch"` on the switches, labelled
sliders with `aria-valuetext`, a `nav` landmark, focus that moves into panels and comes back out,
and a polite status region for scene and sound changes. axe found only **one** violation. The
real problems are behavioural: controls that drop out of the accessibility tree, state that
can't be seen, single-key shortcuts, and two flows (location denied, picture only on touch)
that leave people stuck.

---

## High

### H1. Every 4 s the controls drop out of the accessibility tree, and keyboard focus is thrown away

_Where:_ `src/ui/idle.ts:43-58` (`hide()` → `active.blur()`), `src/app.ts:259-264` (`isHeld`),
`src/styles/controls.css:44-53` (`visibility: hidden`).

_What happens:_ I tabbed to Sound and waited 4.6 s. `document.activeElement` became `<body>`, so the
next Tab starts again from the first control. TalkBack and VoiceOver swipe navigation fires no
`pointerdown` or `keydown`, so for a screen-reader user the whole `nav` turns `visibility:hidden`
and disappears from the tree mid-navigation. That fails 2.1.1 / 2.4.3 in practice.

_Fix:_

```ts
// app.ts – hold the controls while anything in them has focus
() =>
  anyPanelOpen() || controlsEl.contains(document.activeElement) || (fine && bar.matches(':hover'));
// idle.ts – also wake on focus, and never blur
window.addEventListener('focusin', poke, true);
// delete the active.blur() block in hide()
```

Also add a Playback switch, **"Keep controls visible"** (it sets `data-controls="visible"`
permanently), for screen-reader and switch users.

_Why:_ no keyboard or screen-reader user can operate the app reliably while this is in place.

### H2. The settings dialog has no accessible name the first time it opens

_Where:_ `index.html:92` uses `aria-labelledby="settings-title"`, but no element has that id. `SettingsView`'s
constructor (`src/ui/settings.ts:62-75`) never calls `show()`, so the attribute is only
corrected to `main-title` after the sheet has closed once. axe reports
**`aria-dialog-name` (serious)** on `#settings`.

_Fix:_ change `index.html` to `aria-labelledby="main-title"`, or set it at the end of the constructor
(`dialog.setAttribute('aria-labelledby', 'main-title')`).

_Why:_ on first open a screen reader says "dialog" with no name. This is a 4.1.2 failure and a one-line fix.

### H3. On-screen chips look the same on and off

_Where:_ `src/styles/sheet.css:247-265`. An unchecked chip still shows its check mark at 35 % opacity
and has almost the same fill as a checked one. In tablet emulation with all three off, the sheet
still reads "✓ Clock ✓ Date ✓ Weather" (compare `panel-settings-tablet.jpg`, where they are all on).

_Fix:_ show the check only when the chip is checked, and give the checked chip a clearly different fill:

```css
.chip__check {
  width: 0;
  opacity: 0;
  transition:
    width var(--t-fast),
    opacity var(--t-fast);
}
.chip input:checked + span .chip__check {
  width: 18px;
  opacity: 1;
}
.chip input:checked + span {
  background: color-mix(in oklab, var(--accent) 26%, rgb(255 255 255 / 0.08));
}
.chip > span {
  padding-left: 16px;
} /* symmetric when no check */
```

_Why:_ these chips are the main "keep it simple" control (clock, date, weather, picture only).
State that is shown only by a faint opacity change fails 1.4.11, and it confuses everyone.

### H4. Single-key shortcuts (S, F, H, 1–9) can't be turned off

_Where:_ `src/app.ts:425-449`.

_Fix:_ add a **"Keyboard shortcuts"** switch under Playback › Keyboard (default on) and check it at the top
of the handler. Also skip the handler while focus is inside `#settings`, so a letter typed into a
future text field never changes the scene.

_Why:_ this is a WCAG 2.1.4 Character Key Shortcuts failure (Level **A**). Speech-input users
dictating near the page trigger S, F and H by accident. The fix is about ten lines.

### H5. "Location denied" is a silent dead end

_Where:_ `src/app.ts:188-196` and `src/weather/weather.ts:91-101`.

_What happens:_ the user taps **Yes**, the browser denies (or denied earlier), and a toast appears for 6 s:
"…choose a city in Settings › Weather". The toast has `pointer-events:none` and no action.
`weatherAsked` is now true, so the question never returns. `settings.weather` stays **true**,
so the Weather chip is checked but nothing shows on screen. I confirmed this with an emulated
denial: the stored settings were `weather:true, weatherAsked:true` and `#weather` was hidden.

_Fix:_

1. When `useMyLocation()` fails, turn the ask card into an inline city search instead of
   closing it: swap the buttons for a `.field` plus `.results`, and reuse `searchPlaces` and the
   result buttons from `SettingsView.buildWeather` (extract them into a small `cityPicker()` in `ui/`).
2. Add a third button to the original card, **"Choose a city"**, for people who would rather not share location.
3. While `settings.weather && !weather.place`, show the chip as "Weather · set up" and open the
   Weather sub-view when it is tapped.

_Why:_ the owner asked for weather specifically, and today a "No" from the browser quietly turns it
into a checked chip that does nothing.

---

## Medium

### M1. The custom colour swatch: invisible focus stop, duplicate name, surprise OS dialog

_Where:_ `src/ui/settings.ts:391-409` and `src/styles/sheet.css:423-431`.

_What happens:_

- The `<input type="color">` is 1 px with `opacity:0` but stays in the tab order (measured 6×4). Focus
  lands on something invisible, which fails 2.4.7.
- It has the same name, "Custom colour", as the radio next to it.
- Arrow keys move through the radiogroup and fire `change`. Arriving on Custom runs `custom.click()`
  and **opens the system colour dialog**, which fails 3.2.2.

_Fix:_ give the picker `tabindex="-1"` and `aria-hidden="true"`. Open it from a `click` listener on the custom
swatch label, or from Enter/Space on the radio, and never from `change`.

### M2. Touch targets are under 44 px on the tablet

_Where (measured):_

- segmented options 40–73 × **32** (`sheet.css:589-592`)
- swatches **34×34** (`sheet.css:386`)
- close and back buttons **40×40** (`controls.css:84`)
- chips and text buttons 40 px high

All of these pass 2.5.8 (24 px), but the brief and Android guidance want 44–48 px on a tablet
used at arm's length.

_Fix:_ scope the change to touch so the laptop stays compact:

```css
.app[data-input='touch'] .seg__opt > span {
  padding: 12px 16px;
} /* 44 high */
.app[data-input='touch'] .btn--small {
  width: 44px;
  height: 44px;
}
.app[data-input='touch'] .chip > span,
.app[data-input='touch'] .text-btn {
  height: 44px;
  min-height: 44px;
}
.app[data-input='touch'] .swatch {
  width: 40px;
  height: 40px;
}
.swatch::after {
  content: '';
  position: absolute;
  inset: -5px;
} /* hit area */
```

### M3. Screen-reader and keyboard users never meet the weather question

_Where:_ `src/app.ts:177-187` and `index.html:74`. The `role="dialog"` card appears after 8 s, takes no focus,
isn't announced, and dismisses itself after 60 s.

_Fix:_ make it `role="region" aria-label="Weather"` (it isn't modal). When it shows, call
`announce('Hearth can show the local weather. The question is in the corner.')`. Don't
auto-close while `ask.contains(document.activeElement)`. Treat Esc on it as "Not now".

### M4. The toast is not reliably announced

_Where:_ `src/app.ts:138-147`. The text is written while `#toast` still has `hidden`
(`display:none`), and it is shown in the same task. Chromium and TalkBack often skip live-region
content that arrives together with the region itself.

_Fix:_ remove the `hidden` toggling and keep the region rendered, using visibility through `.is-shown` only.
Or route every toast through `announce()` as well.

### M5. "Not now" really means "never"

_Where:_ `src/app.ts:197-201`. The handler sets `weather:false`, so the Weather row reads "Off" and the
question never comes back.

_Fix:_ either rename the button **"No thanks"**, or keep `weather:true` and only set
`weatherAsked:true`. With the second option the Weather row reads "Not set", and H5's "set up" chip
gives a path back. Labels must match outcomes.

### M6. Picture only has no quick way back on touch

_Where:_ `src/app.ts:316-331`. `toggleText` exists but is only bound to H.

_What happens:_ on a tablet, getting the text back means tapping Settings and then each of the three chips. The
toast ("Picture only. Tap anywhere for controls.") doesn't say how to get the clock back.

_Fix:_

- Bind a **long-press (600 ms, no movement) on the stage** to `toggleText()` on touch.
- Change the toast to "Picture only. Press and hold to bring the clock back."
- Add a "Show clock again" text button inside the `pictureOnly` note (`settings.ts:233-238`) that calls the same function.

### M7. Full screen isn't restored after the device sleeps

_Where:_ `src/app.ts:366-382` and `464-475`. Android leaves full screen when the screen turns off. `begin()` has
already set `started = true`, so the next tap does nothing, and the system bars stay until the
user finds the button.

_Fix:_ in `onVisibility`, save `wasFull = isFullscreen()` when the page is hidden. When it becomes
visible again with `wasFull && !isFullscreen()`, add a one-shot `click` listener (capture) that calls
`enterFullscreen()`. Show the `hint` pill ("Tap to continue") until then.

### M8. Offline after waking, yesterday's temperature stays on screen

_Where:_ `src/weather/weather.ts:197-227`. `start()` drops readings older than 6 h, but `wake()` and
a failed `refresh()` keep `lastReading` forever.

_Fix:_ in the `catch` and in `wake()`, if `Date.now() - reading.at > 3 h`, call `render(null)`,
or dim the reading with a `.weather--stale` class.

### M9. Sound is off on the first visit

_Where:_ `src/store.ts:21` (`sound:false`) and `index.html:67` ("Real places, **real sound**…").

_What happens:_ new users see the promise, tap Begin, and hear nothing. The muted speaker in the bar is easy to
miss once the bar has hidden.

_Fix:_ give the welcome two buttons, **"Begin with sound"** (primary) and **"Begin quietly"**. The tap
is a gesture, so the first can call `setSound(true)` safely. This also answers the
autoplay question honestly.

### M10. Reduced motion: no still mode, and some movement left over

_Where:_ `src/styles/sheet.css:68-76` (`.view.is-entering` slide has no reduced-motion override) and
`controls.css:283-286` (scene title moves 4 px). The video itself is continuous motion with no
way to pause it, which matters for 2.2.2 and for vestibular users. The owner has also reported
the ocean "shaking".

_Fix:_

- Add `@media (prefers-reduced-motion: reduce) { .view.is-entering { animation: none } }`.
- Add a Playback option **"Still picture"**, which shows the poster layer and pauses the `Stage`. When
  `prefers-reduced-motion` is set, offer it in a one-time toast.

### M11. Small text over bright footage

_Where:_ `src/styles/clock.css:249-255` (`.weather__cond` can go down to 11 px, uppercase, +0.22em
tracking, 0.94 opacity), `.clock__date` (0.9 opacity) and `controls.css:303-310` (`.scene-title__sub`
at 11 px, `--ink-2`).

_What happens:_ they rely on `text-shadow`, which is fine on Fireside and the dark Ocean, but the
coming **Sky** scene and the bright parts of Rain will drop below 4.5:1. axe can't measure text on video.

_Fix:_

- Floor the small sizes at `0.75rem`.
- Use opacity 1 for date and condition.
- Give bright scenes `textShade ≥ 1.6` in `scenes.json`.
- Add a check to `npm run screenshots` that samples the 20 px box behind the date and condition and
  asserts a contrast of at least 4.5.

### M12. On a tablet the text peeks around the sheet

_Where:_ `panel-settings-tablet.jpg` shows the clock's "9" and "…ERCAST" sticking out at the sheet's edges.
`panel-appearance-tablet.jpg` shows the clock lifted for preview while the weather stays behind the
sheet. This happens because `.sheet` is `width:min(560px,100vw)`, centred on an 800 px screen.

_Fix:_ while `.sheet-open` on touch, fade `.weather` and `.clock-frame` to 0, except when previewing.
In preview, lift the weather too (put it under the date). An alternative is a full-width sheet
below 900 px.

---

## Low

- **L1 Welcome screen isn't modal** (`index.html:49-70`). Tab moves to the bar behind it (I measured
  four stops behind the overlay), and the clock is in the accessibility tree underneath. _Fix:_ set
  `inert` on `.controls` and `.clock-frame` while `data-welcome` is set.
- **L2 Esc in a sub-view closes the whole sheet** (`app.ts:442-446`). _Fix:_ when the sheet is open on a sub-view,
  have Esc call the view's Back button first. That matches the visible back arrow.
- **L3 Too many landmarks.** Every settings group with a title becomes `region` (`settings.ts:144-152`), so
  Appearance alone exposes three regions. _Fix:_ use `role="group"` instead of `<section>`.
- **L4 The Colour heading's name includes the value** ("Colour Scene", `settings.ts:468`). _Fix:_ put
  `aria-hidden="true"` on `colorTitle`. The checked radio already says which colour is chosen.
- **L5 Labels are read twice.** Segmented and tile labels sit both in the radio's name and as plain
  text next to it, so browse mode reads them twice. _Fix:_ `aria-hidden="true"` on the visible `<span>`,
  with `aria-label` on the input.
- **L6 `aria-label` on the generic `#weather` div** (`app.ts:166`) is ignored by Chrome and NVDA. _Fix:_ drop it,
  or add `role="group"`. The text content already reads well.
- **L7 Position tiles are disabled in picture only with no reason given.** _Fix:_ add "Turn on the clock, date or
  weather to choose a position" to the note.
- **L8 The sheet grip implies swipe-to-dismiss, but it doesn't swipe** (`settings.ts:128`). _Fix:_ add a
  pointer drag on `.sheet__head` (close when moved more than 80 px down), or remove the grip.
- **L9 Wording on laptops.** The welcome and hint say "Tap to begin" (`index.html:68,72`). _Fix:_ use "Click or press
  any key to begin" when `fine`.
- **L10 No shortcuts on a tablet with a keyboard.** They are only bound when `hasFinePointer()`. _Fix:_ bind them
  always, together with H4's switch, and keep the `kbd` hints for `fine` only.
- **L11 No touch coach mark.** After the first welcome, nothing says that tapping brings the controls back.
  _Fix:_ once, after the bar first hides, show "Tap anywhere for controls" in the toast.
- **L12 Touch sheet is visually modal but not marked as one** (scrim on, bar hidden) and has no
  `aria-modal`. _Fix:_ set `aria-modal="true"` and `inert` on the rest while `sheet-open` on touch.

## Checked and OK

- axe found 0 violations on the welcome screen, the idle screen, the scene tray, Appearance and Weather.
  The only violation anywhere was H2.
- Focus goes into panels (tray → first card, settings → Close) and back to the trigger on
  Esc, on ×, and after picking a scene. Sub-views focus Back, and Back returns focus to the row that
  opened them.
- Tray cards have clean names ("Fireside Oak logs, crackling"). The keyboard number is `aria-hidden`.
- Controls on glass meet contrast. `--ink-3` text (60 % alpha) on `--glass-strong` works out at about
  4.8–5.5:1 over the brightest fire and rain pixels, and `--ink-2` and `--ink` are higher.
- Bar buttons are 48×48, rows 52 px, tiles 85 px high, and the switch sits inside a 52 px label row.
- Reflow at 320×256 works: the sheet scrolls, and Close stays reachable.
- The clock is a `timer` with `aria-live="off"` and a full label, so it doesn't chatter.

---

## Top product additions

Ranked by value against effort. Each one stays calm: no new chrome on screen, all of it one level down.

1. **Sleep timer (fade to dark).** _Value: high_ (falling asleep to rain or fire is the main night
   use). _Effort: S._
   - _Sketch:_ add `sleepAfter: 0|15|30|60|90` to `Settings`, plus a Playback segmented control.
     Use a moon glyph in the bar only while it is armed.
   - When the timer ends: `audio.setEnabled(false, 60)` (the fade parameter already exists), animate `--dim` to `1` with a 60 s
     transition on `.dim`, then `wakeLock.release()` so the device sleeps.
   - Any tap during the fade cancels it. Announce "Sleeping in 30 minutes".

2. **Swipe to change scene, double-tap for full screen (touch).** _Value: high_ on the tablet.
   _Effort: S._
   - _Sketch:_ in `app.ts`, add a `pointerdown`/`pointerup` pair on `#app` that ignores events inside `.controls`
     and `.ask`. |dx| > 60 px, |dy| < 40 px and under 500 ms means `setScene(next or prev)`.
   - Two taps within 300 ms at under 30 px apart call `toggleFullscreen()`. The scene title card already confirms the change.
   - Add long-press for `toggleText()` here as well (M6).

3. **Night dimming by time of day.** _Value: medium-high_ (a bright wall at 2 am is the
   main complaint about ambient screens). _Effort: S._
   - _Sketch:_ add `nightDim: { on, from:'22:00', to:'07:00', level:0.5 }`. `Clock` already re-renders
     on minute boundaries, so add an `onMinute` callback in `app.ts` that sets `--dim` to `max(dim, level)` inside the window.
   - Use a 90 s CSS transition, and warm the text slightly with a `data-night` attribute. Put a single switch
     plus times in Appearance.

4. **"Wander": change scene every N minutes.** _Value: medium. Effort: S._
   - _Sketch:_ add `wander: 'off'|'15'|'30'|'60'`. Use a `setTimeout` in `app.ts` that calls `setScene(next)`,
     paused while hidden and reset by any manual scene change.
   - The existing 1.2 s crossfade and the audio crossfade already make this graceful. It only works
     for scenes that have been warm-cached, so it stays usable offline.

5. **A minimal mixer: one extra sound layer, with per-scene volume.** _Value: high_ for audio
   lovers (rain over fire is the classic). _Effort: M._
   - _Sketch:_ generalise `AudioEngine.voice` to `Map<string, Voice>`, with each voice's `GainNode` set from
     `settings.mix[sceneId]` (0–1). A long-press on the Sound button opens a small popover listing every
     scene's sound with a slider. The scene's own sound is preset at its remembered level, and the others are at 0.
   - The limiter is already on the master bus. Store levels per scene, which covers "remember per-scene volume" for free.

6. **Keep sound playing with the screen off (Media Session).** _Value: medium_ (it goes with #1 on
   phones and tablets). _Effort: M._
   - _Sketch:_ an opt-in "Sound continues when the screen is off" switch skips `audio.suspend()` in
     `onVisibility`. Route the master through a `MediaStreamAudioDestinationNode` into a hidden
     `<audio>` element so Android shows media controls, and set `navigator.mediaSession.metadata`
     to the scene name and poster.

**Not recommended for now:** an hourly chime. It breaks the "calm" promise and startles
sleepers, and if it is ever added it should be off by default.
