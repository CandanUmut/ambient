# Hearth — Design review

Independent design critique of the current build (commit `d371227`). I reviewed the
screenshots in `docs/screenshots/`, `index.html`, `src/styles/*.css`, `src/ui/*.ts`,
`public/icons/icon.svg` and `docs/PLAN.md`.

The craft at the code level is already good. The token scale is sensible, motion is slow and
eased, the text shadow on the clock is well judged, the controls hide themselves, and the
glass is restrained. What Hearth lacks is **identity**. Apart from the footage, nothing on
screen says "Hearth". The only brand element is a visually hidden `<h1>`. The icon is a
generic droplet, the first run is a 12 px caption, and the UI is well-made glass that could
belong to any app. The recommendations below fix the remaining layout bugs, then give the
product a voice.

> Note: `panel-settings-laptop.jpg`, `panel-scenes-laptop.jpg`, `panel-about-laptop.jpg` and
> `panel-settings-tablet.jpg` were not regenerated after `3cac59e`, so they still show the
> centered clock and a "Top right" option. Re-run `npm run screenshots` after the next round.

---

## 1. Findings

### High

**H1. On touch, the control bar paints over the bottom sheet.**
_Where:_ `panel-settings-tablet.jpg`, where the bar covers the "About & credits" row.
`index.html` puts `#bar` after `#settings`, both are `position:absolute`, and neither has a
z-index. _Fix:_ in bottom-sheet mode, put the sheet above the bar and hide the bar while
the sheet is open. Add a scrim so a tap outside the sheet closes it.

```css
/* controls.css */
.bar {
  z-index: 1;
}
.panel {
  z-index: 2;
}
.app:has(.sheet.is-open):not([data-input='fine']) .bar {
  opacity: 0;
  visibility: hidden;
  transform: translateY(10px);
}
.scrim {
  /* new <div class="scrim"> before .sheet */
  position: absolute;
  inset: 0;
  z-index: 2;
  background: rgb(8 6 5 / 0.32);
  opacity: 0;
  visibility: hidden;
  transition:
    opacity var(--t-ui) var(--ease),
    visibility 0s var(--t-ui);
}
.app:has(.sheet.is-open):not([data-input='fine']) .scrim {
  opacity: 1;
  visibility: visible;
  transition-delay: 0s;
}
```

**H2. The bottom sheet is shifted right and clipped on an 800 px tablet.**
_Where:_ `panel-settings-tablet.jpg`. The sheet starts at x = 400 and runs off-screen, so
the switches and segmented controls are not visible. The `translate: -50% 0` centering is
not taking effect in that capture. _Fix:_ centre without `translate`, which removes the
interaction with `transform` entirely:

```css
.sheet {
  left: 0;
  right: 0;
  margin-inline: auto; /* replaces left:50% + translate */
  width: min(560px, 100vw);
}
.app[data-input='fine'] .sheet {
  left: auto;
  right: 24px;
  margin: 0;
} /* inside the laptop media query */
```

Apply the same change to `.tray`: use `left:0; right:0; margin-inline:auto;
width:max-content; max-width:calc(100vw - 24px)`.

**H3. Corner text loses legibility over bright, busy footage.**
_Where:_ `fireplace-tablet-portrait.jpg`, where the numerals and date sit directly on the
burning logs and the date almost disappears. `rain-laptop-1920.jpg` shows a thin date on
pale glass. The current legibility pool (`.clock::before`, `rgb(8 6 5 / 0.3)`) is too faint
and too small to help in a corner. Sky and forest will be brighter still. _Fix:_ use a
**corner shade that follows the clock position**, and make the date slightly sturdier.

```css
/* stage.css: a soft shade in whichever corner holds text */
.vignette::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: var(--text-shade, 1);
  transition:
    opacity var(--t-scene) var(--ease-inout),
    background var(--t-scene) var(--ease-inout);
}
.app[data-clock-position='bottom-left'] .vignette::after {
  background: radial-gradient(
    70% 55% at 0% 100%,
    rgb(8 6 5 / 0.62),
    rgb(8 6 5 / 0.25) 45%,
    transparent 75%
  );
}
.app[data-clock-position='top-left'] .vignette::after {
  background: radial-gradient(
    70% 55% at 0% 0%,
    rgb(8 6 5 / 0.55),
    rgb(8 6 5 / 0.2) 45%,
    transparent 75%
  );
}
.app[data-clock-position='center'] .vignette::after {
  background: radial-gradient(42% 32% at 50% 50%, rgb(8 6 5 / 0.38), transparent 80%);
}
.app[data-show-clock='false'][data-show-date='false'][data-show-weather='false'] .vignette::after {
  opacity: 0;
} /* picture only */

/* clock.css */
.clock__date {
  font-weight: 500;
  opacity: 0.9;
}
```

Add `"textShade": 0.6 … 1.2` per scene in `scenes.json` and set it as `--text-shade`. Use
about 0.7 for ocean, 1.2 for fireplace and 1.0 for rain. For a bright Sky scene, also offer
the **Charcoal** colour preset (§2). With Charcoal selected, `data-ink='dark'` flips the
shadow to a light halo.

**H4. There is no brand moment anywhere.**
_Where:_ `index.html` (only the hidden `<h1>`), `.hint` (12 px caption), the About view
(plain "About" title) and `public/icons/icon.svg` (a generic white drop over a glow and a
line). _Fix:_ adopt the "Slow Light" direction (§2), the new mark (§3), the first-run screen
(§6) and a lockup header in About. The direction costs very little, and this is the single
biggest gap between "well built" and "designed".

**H5. With the sheet open on a tablet, you cannot see the clock while you style it.**
_Where:_ the sheet is `max-height: min(84vh, 780px)` and the default clock is bottom-left,
so the clock sits underneath the sheet. With typeface, colour and weight controls coming,
this turns into blind editing. _Fix:_ the Appearance sub-view (§4) caps the sheet at `52vh`
on touch. While it is open, set `data-previewing` on `.app`, and lift the clock into the
visible half:

```css
.app[data-previewing]:not([data-input='fine']) .sheet > .view {
  max-height: 52vh;
}
.app[data-previewing]:not([data-input='fine']) .clock-frame {
  place-items: center; /* temporarily centred in the top half */
  padding-bottom: calc(52vh + 24px);
  transition: padding 600ms var(--ease);
}
```

### Medium

**M1. The clock isn't using Inter's display cut.**
_Where:_ `fonts.css` loads `inter-latin-wght-normal.woff2`. At 150–250 px, Inter's text
optical size has loose spacing and a stubby colon. _Fix:_ load
`inter-latin-opsz-normal.woff2` (73 KB, already in `node_modules`), which carries both wght
and opsz. Then set:

```css
.clock__time {
  font-variation-settings: 'opsz' 32;
  font-feature-settings:
    'ss01' 1,
    'tnum' 0;
}
.clock__ss {
  font-feature-settings: 'tnum' 1;
}
```

`ss01` gives Inter's open digits, which read as more elegant at display sizes. Turn
tabular figures **off** for hours:minutes. With `tnum`, "9:41" leaves a hole around the "1"
(see `rain-laptop-1920.jpg`). The value changes once a minute, so a few pixels of width
change is invisible. Keep tabular figures only on the seconds.

**M2. The date isn't aligned to the numerals in left layouts.**
_Where:_ `fireplace-laptop-1440.jpg`. The "9" stem is at x ≈ 65 while the "S" of SUNDAY is
at x ≈ 55, about 10 px further left. The cause is the side bearing of a 153 px weight-200
glyph. _Fix:_ derive the offset from the clock size, with a per-typeface token:

```css
.app[data-clock-position$='left'] .clock__date,
.app[data-clock-position$='left'] .weather {
  margin-left: calc(var(--clock-size) * var(--lsb, 0.062));
  padding-left: 0;
}
/* per typeface: Inter 0.062 · Fraunces 0.045 · Jost 0.05 · Geist Mono 0.09 */
```

**M3. AM/PM floats above the numerals and sits too far from them.**
_Where:_ `fireplace-laptop-1440.jpg`. The top of "PM" is about 12 px above the digits' cap
line, with a 25 px gap, so it reads as a separate label. _Fix:_ align it to the cap line and
tighten the gap. These values are for Inter Display and need a per-font token:

```css
.clock__side {
  padding-block: var(--side-top, 0.42em) 0.22em;
  font-size: max(0.75rem, calc(var(--clock-size) * 0.15));
}
.clock__period,
.clock__ss {
  margin-left: 0.4em;
}
.clock__period {
  letter-spacing: 0.1em;
  font-weight: 450;
}
```

**M4. There is too much empty space below a bottom-left clock in landscape.**
_Where:_ `fireplace-laptop-1440.jpg`. The date baseline sits 115 px above the bottom because
`.clock-frame` always reserves room for the bar. In landscape the centered bar never meets a
left-aligned clock horizontally. _Fix:_

```css
@media (min-aspect-ratio: 5/4) {
  .app[data-clock-position='bottom-left'] .clock-frame {
    padding-bottom: max(6vmin, 32px);
  }
}
```

Keep the current clearance in portrait.

**M5. The "on" state of the switch looks muddy.**
_Where:_ `panel-settings-laptop.jpg`. The "Show date" track is a dull brown from
`color-mix(in oklab, var(--accent) 62%, #2a201a)`, which reads as disabled. _Fix:_
`background: var(--accent)`, with the knob in `#fffaf3` and its shadow at
`0 1px 3px rgb(0 0 0 / .4)`. The accent colours are all mid-light, so a light knob on top
works.

**M6. Keyboard help takes up prime space in Settings.**
_Where:_ `panel-settings-laptop.jpg`. The four shortcut rows sit above About. _Fix:_ move
them into the new Playback sub-view (§4), or show them as a one-line hint at the bottom of
the main view on laptops: `1–5 scenes · S sound · F full screen · H hide text`. Also add
**H** to toggle "picture only".

**M7. The tray cards are plain, and the key badges are noisy.**
_Where:_ `panel-scenes-laptop.jpg`. The boxed `1` `2` `3` compete with the names, and the
names follow different patterns ("Fireplace" vs "Rain on a window"). _Fix:_ use two-line
cards. The name is 14 px/500 in `--ink`, with a sub-line at 12 px/400 in `--ink-3`. Show the
key number without a box, at 11 px and `--ink-3`, and only on hover-capable devices. Proposed
names and sub-lines:

| id        | Name           | Sub-line                |
| --------- | -------------- | ----------------------- |
| fireplace | Fireside       | Oak logs, crackling     |
| rain      | Rain on glass  | A slow afternoon        |
| ocean     | Ocean at dusk  | Waves on the shore      |
| forest    | Forest morning | Birdsong and leaves     |
| sky       | Open sky       | Wind and drifting cloud |

With five scenes on an 800 px tablet the tray scrolls. Add an edge fade so it is obvious
there is more: `.tray__list { mask-image: linear-gradient(90deg, #000 0 88%, transparent); }`.
Drop the mask when the tray is scrolled to the end, or when everything fits.

**M8. The loading glow is always the fire's.**
_Where:_ `stage.css` `.app { background: radial-gradient(… #21170f …) }`. Ocean, forest and
sky load into brown. _Fix:_
`radial-gradient(120% 90% at 50% 42%, color-mix(in oklab, var(--accent) 16%, #120d0a) 0%, #0e0b09 55%, var(--bg) 100%)`.
Do the same for the vignette's shade colour: use `color-mix(in oklab, var(--accent) 8%, #070605)`
instead of the fixed `rgb(8 6 5)`, so ocean and sky darken to blue-black, not brown.

**M9. The bar is small on large screens and carries no scene identity.**
_Where:_ `ocean-laptop-1920-controls.jpg`, where the bar is 216 px wide on a 1920 screen.
_Fix:_ `@media (min-width: 1600px) { .btn { width: 52px; height: 52px; } .icon { width: 26px; height: 26px; } }`.
Tint the glass very slightly with the accent:
`--glass: color-mix(in oklab, rgb(20 16 13 / .56) 92%, var(--accent));` and the border
`color-mix(in oklab, var(--hairline) 70%, var(--accent) 30%)`.

**M10. "Picture only" needs a clean exit.**
When the clock, date and weather are all off, nothing on screen hints that controls exist.
_Fix:_ nothing permanent. Show the bar (as today) on any tap. The first time the user
reaches "picture only", show a one-time toast above the bar: "Tap anywhere for controls ·
H to bring text back". Use 13 px, `--ink-2`, and fade out after 3.2 s.

### Low

- **L1.** `--ink-3` at 0.52 alpha on `--glass-strong` is about 4.2:1, which is borderline
  for the 11 px group titles. Raise it to `0.6`.
- **L2.** `theme-color` is fixed at `#0d0a08`. Update the meta per scene with
  `color-mix(… accent 12%, #0d0a08)` so the Android task switcher matches the scene.
- **L3.** The `.clock-frame` padding ignores the left and right safe areas. Use
  `padding-inline: max(6vmin, 28px, env(safe-area-inset-left))`.
- **L4.** The About prose is 15 px/1.6 at 336 px wide, which is fine. Cap the credit lines
  at `max-width: 46ch` and render licence names as `--ink-2` links without underline until
  hover. The current full underlines on every credit look busy (`panel-about-laptop.jpg`).
- **L5.** Make the `kbd` style lighter: no border, `background: rgb(255 255 255 / .07)`,
  `border-radius: 5px`, `font-weight: 550`.
- **L6.** On hover devices, show `title` tooltips on the bar buttons (for example "Scenes
  (1–5)"). The icons alone are fine on touch.
- **L7.** Regenerate the PWA icons from the new mark (§3). The maskable icon needs the mark
  inside the 80 % safe circle.

---

## 2. Design direction: "Slow Light"

**Concept.** Hearth is a window onto a place where someone has already lit the lamp. It is
not an app you use. It is a room you sit in. Everything is tuned to the tempo of _dusk_: the
light is low, the movement is slow, and nothing asks for attention. The product's soul is
**patience**.

**Mood.** Low light, warm shadows, filmic. The video is the hero, and the type sits in it the
way a brass plate sits on a mantel: small, exact and quiet. Darks are tinted by the scene
(ember brown, sea blue, moss green), never neutral grey.

**Motion language: breath, not bounce.**

| Layer                                   | Timing                              | Easing         |
| --------------------------------------- | ----------------------------------- | -------------- |
| UI response (hover, press)              | 200 ms                              | `--ease`       |
| Panels and sheets                       | 320–420 ms, at most 12 px of travel | `--ease`       |
| Content (clock in/out, weather, toasts) | 900 ms – 1.2 s fades                | `--ease-inout` |
| Scene change                            | 1.2 s crossfade, audio 2 s          | `--ease-inout` |
| Signature "ember breath"                | 4.8 s period                        | `ease-in-out`  |

Nothing slides further than 12 px or scales by more than 4 %, and nothing springs.

Two signature details give Hearth its personality:

1. **The breathing colon.** The colon in the time pulses opacity `1 → 0.5 → 1` over 4.8 s,
   which is roughly a resting breath. It means "this is alive" without ticking. Wrap the
   colon in `<span class="clock__colon">` and add:
   `.clock__colon { animation: breathe 4.8s ease-in-out infinite; will-change: opacity; }`
   `@keyframes breathe { 50% { opacity: .5 } }`.
   It is compositor-only, off under `prefers-reduced-motion`, and can be switched off in
   Appearance.
2. **Scene title cards.** When the scene changes, its name fades in top-centre like a film
   title. Show it 400 ms after the crossfade starts, hold it for 2.4 s, then fade out over
   1.2 s. Style (upright Fraunces; the italic is not loaded):
   `font: 400 1.125rem/1 'Fraunces Variable'; font-variation-settings: 'SOFT' 100;
letter-spacing: .01em; color: var(--ink-2); top: max(5vmin, 24px)`. Show the sub-line
   beneath it in 11 px tracked caps (`.24em`, `--ink-3`).

**Typographic voice.** It whispers. The numerals are thin and large, the date is small and
widely tracked in caps, and the UI copy is in sentence case. There are no exclamation marks
and no marketing words. The copy is short and plain: "Tap to begin", "Picture only",
"Show the weather where you are?"

### Curated typefaces (all SIL OFL 1.1, self-hosted)

| UI label             | Family        | Package                                  | File to load (latin)                                         | Why                                                                                                                                                                    |
| -------------------- | ------------- | ---------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Modern** (default) | Inter Display | `@fontsource-variable/inter` (installed) | `inter-latin-opsz-normal.woff2`, 73 KB                       | Neutral and the most legible over moving video at thin weights. The display optical size tightens it into a refined clock face. It is also the UI font.                |
| **Serif**            | Fraunces      | `@fontsource-variable/fraunces`          | `fraunces-latin-soft-normal.woff2`, 62 KB (wght + SOFT axis) | The soul face. A soft, old-style serif with numerals like an engraved mantel clock. With `'SOFT' 100` the terminals round off like worn brass. Also the wordmark face. |
| **Geometric**        | Jost          | `@fontsource-variable/jost`              | `jost-latin-wght-normal.woff2`, 27 KB                        | Futura-like, with circular 0, 6 and 9. Airy and architectural, and suits the Sky and Ocean scenes.                                                                     |
| **Mono**             | Geist Mono    | `@fontsource-variable/geist-mono`        | `geist-mono-latin-wght-normal.woff2`, 23 KB                  | A crisp instrument or flight-deck feel. The time never jiggles, which suits seconds-on setups.                                                                         |

Declare all four with `@font-face`. Browsers only download the face in use, so the default
cost stays the same. Precache only Inter and Fraunces, because Fraunces is needed for the
wordmark and title cards. Use `font-variant-numeric: lining-nums` on Fraunces numerals. For
Geist Mono, check the zero form and use `'zero' 0` if a slashed zero is the default.

**Weight** is a three-step control mapped per family, so "Light" looks equally light in
every face:

| Step           | Inter | Fraunces | Jost | Geist Mono | Date weight |
| -------------- | ----- | -------- | ---- | ---------- | ----------- |
| Thin (default) | 200   | 250      | 200  | 200        | 500         |
| Light          | 300   | 340      | 300  | 300        | 520         |
| Regular        | 420   | 450      | 400  | 400        | 560         |

Per-face metric tokens go on `.app[data-face=…]`:

```css
.app[data-face='modern'] {
  --face: 'Inter Variable';
  --face-vs: 'opsz' 32;
  --lsb: 0.062;
  --side-top: 0.42em;
  --track: -0.035em;
}
.app[data-face='serif'] {
  --face: 'Fraunces Variable';
  --face-vs: 'SOFT' 100;
  --lsb: 0.045;
  --side-top: 0.36em;
  --track: -0.01em;
}
.app[data-face='geometric'] {
  --face: 'Jost Variable';
  --face-vs: normal;
  --lsb: 0.05;
  --side-top: 0.4em;
  --track: -0.02em;
}
.app[data-face='mono'] {
  --face: 'Geist Mono Variable';
  --face-vs: normal;
  --lsb: 0.09;
  --side-top: 0.4em;
  --track: -0.06em;
}
.clock__time,
.weather__temp {
  font-family: var(--face), var(--font);
  font-variation-settings: var(--face-vs);
  letter-spacing: var(--track);
}
```

Keep the date and weather condition in Inter for consistency. The display face only applies
to the numerals.

### Text colour presets

| Name                | Hex                                                     | Best on                 | Notes                                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Scene** (default) | auto: `color-mix(in oklab, #F2EDE6 88%, var(--accent))` | all                     | Today's behaviour, now labelled. Shown as a half-ink, half-accent swatch.                                                                                                                    |
| Linen               | `#F3EDE4`                                               | all                     | Pure warm white                                                                                                                                                                              |
| Ember               | `#F2B880`                                               | Fireside, Ocean at dusk | Candle-lit amber                                                                                                                                                                             |
| Moonlight           | `#D3DFEC`                                               | Rain, Ocean, Sky        | Cool silver-blue                                                                                                                                                                             |
| Fern                | `#CAD8B8`                                               | Forest                  | Pale moss                                                                                                                                                                                    |
| Dusk                | `#EAC5BC`                                               | Ocean, Sky              | Faded rose                                                                                                                                                                                   |
| Charcoal            | `#211D1A`                                               | bright Sky / daylight   | Dark text. Sets `data-ink='dark'`: shadow becomes `0 0 24px rgb(255 250 242 / .45), 0 1px 2px rgb(255 250 242 / .3)`, and the corner shade turns into a light haze `rgb(255 250 242 / .35)`. |
| Custom…             | `<input type="color">`                                  |                         | If the custom colour's relative luminance is below 0.3, set `data-ink='dark'` automatically.                                                                                                 |

Suggested accents for the new scenes: Forest `#A3B98A`, Sky `#B4CBE4`. If the Sky footage is
at golden hour, use `#E6C49A` instead.

---

## 3. Logo

**Concept: "The lit alcove."** A single unbroken line draws an arched opening (a hearth, a
window or a doorway) and then carries on along the ground as a hearthstone. The line runs
past the right leg, an asymmetric tail that suggests the line, and time, continuing. Inside
the arch is one flame. Turned upside down, the flame is a raindrop, so the same shape covers
fire, rain, sea and sky. The line is ink, and the flame is the only warm accent. The mark
avoids a house shape, a full circle and a monogram, so it does not lean on the common
tropes in this category.

**Mark** (32-unit grid, 2.5 stroke, so 1.25 px at 16 px; points on 0.5 increments;
`pathLength` lets it draw itself on first run):

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" role="img" aria-label="Hearth">
  <path class="mark-line" pathLength="1" d="M23.5 26.5V14a9 9 0 0 0-18 0v12.5h21"
        stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path class="mark-flame" d="M14.5 10.5c2.9 3.4 4.5 5.9 4.5 8.1a4.5 4.5 0 0 1-9 0c0-2.2 1.6-4.7 4.5-8.1Z"
        fill="var(--mark-accent, currentColor)"/>
</svg>
```

- Single colour: leave `--mark-accent` unset and everything is `currentColor`.
- Two colours: line `#F2EDE6` and flame `#E8955A` (on dark), or line `#211D1A` and flame
  `#C8693A` (on light).
- 16 px favicon: the same geometry with `stroke-width="3"`. The flame keeps a 1 px gap to
  the hearthstone at that size.
- The optical centre is balanced: the bounding box runs x 4.25–27.75 and y 3.75–27.75.

**App icon** (512, replaces `public/icons/icon.svg`. The mark is scaled 11×, so it sits
inside the maskable 80 % circle):

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="60%" r="70%">
      <stop offset="0" stop-color="#2A1B12"/><stop offset="1" stop-color="#0E0B09"/>
    </radialGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#E8955A" stop-opacity=".45"/><stop offset="1" stop-color="#E8955A" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="flame" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F7CB92"/><stop offset="1" stop-color="#E07A45"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#bg)"/>
  <g transform="translate(80 82.75) scale(11)">
    <circle cx="14.5" cy="18" r="8" fill="url(#glow)"/>
    <path d="M23.5 26.5V14a9 9 0 0 0-18 0v12.5h21" fill="none" stroke="#F2EDE6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M14.5 10.5c2.9 3.4 4.5 5.9 4.5 8.1a4.5 4.5 0 0 1-9 0c0-2.2 1.6-4.7 4.5-8.1Z" fill="url(#flame)"/>
  </g>
</svg>
```

**Wordmark.** Set "hearth" in lowercase in Fraunces Variable: `font-weight: 360;
font-variation-settings: 'SOFT' 100; letter-spacing: -0.005em`, colour `--ink`.
Lowercase reads as domestic and intimate. Don't capitalise it in the lockup; running text
still says "Hearth".

- **Lockup:** mark height = 1.15 × the wordmark's cap height, gap 0.32 em, mark baseline
  (the hearthstone) aligned to the text baseline.
- **Small-size alternative** (below 14 px, or where Fraunces isn't loaded): Inter 550,
  uppercase, `letter-spacing: .34em`. This is the same treatment as the date, so it feels
  native.
- **About header:** the lockup at 22 px, then `Version x.y.z` underneath in 12 px `--ink-3`.

---

## 4. Settings: simple first, deep on request

The principle: the **main view fits on one tablet screen with no scrolling**. Anything
aesthetic lives one tap away in **Appearance**. Sub-views slide horizontally with 24 px of
travel, a 320 ms fade and a back chevron, using the existing About pattern.

### Main view: "Settings"

1. **On screen** (group title)
   - A row of three toggle chips: **Clock** · **Date** · **Weather**. These are checkboxes
     styled as pills, each with a check glyph when on.
   - If all three are off, show a note under the row: "Picture only. Tap anywhere for
     controls."
2. **Position** (group title). Three picture tiles, each a 64 × 40 mini-screen with a small
   text block drawn where the text goes. Labels underneath: **Bottom left** · **Top left** ·
   **Center**. The tiles are disabled (opacity .4) when picture only is on.
3. **Dim** — slider, 0–70 %, with the value on the right.
4. Link rows (label on the left, current value in `--ink-3`, chevron):
   - **Appearance**, value e.g. "Modern · Scene colour"
   - **Weather**, value e.g. "Lisbon · °C" or "Off"
   - **Playback**, value e.g. "Auto quality"
   - **About Hearth** (replaces "About & credits")
5. Laptops only: the one-line shortcut hint (M6).

### Appearance (sub-view, also sets `data-previewing`, see H5)

1. **Typeface**: a 2 × 2 grid of tiles. Each tile shows "9:41" at 28 px in that face, with
   the label in 12 px `--ink-2` underneath: **Modern** · **Serif** · **Geometric** ·
   **Mono**.
2. **Colour**: a row of 32 px swatches with a 3 px gap ring when selected: **Scene**,
   Linen, Ember, Moonlight, Fern, Dusk, Charcoal, **+** (custom: a conic-gradient ring that
   opens the native colour input). The selected colour's name is shown right-aligned in the
   group title row, for example "COLOUR … Ember".
3. **Weight**: segmented control, **Thin** · **Light** · **Regular**.
4. **Size**: segmented control, **S** · **M** · **L**.
5. **Time** (group title)
   - **Time format**: **12h** · **24h**
   - **Show seconds**: switch
   - **Breathing colon**: switch, on by default
6. Text button **Reset appearance**: 13 px, `--ink-3`, left-aligned, 16 px above the bottom.

### Weather (sub-view)

1. **Location**: if not set, a full-width button **Use my location**, with a secondary text
   button **Search for a city** underneath. If set, show "Lisbon, Portugal" with a
   **Change** link.
2. **Units**: **°C** · **°F**. The default comes from the locale (`en-US` gives °F).
3. **Show condition**: switch, on ("Light rain").
4. Note in 13 px `--ink-3`: "Your location stays on this device. Weather from Open-Meteo,
   refreshed every 30 minutes."

### Playback (sub-view)

**Video quality** (Auto · 1080p · 720p), the wake-lock note if relevant, and the
**Keyboard** list on laptops.

### Component CSS for the new controls

```css
.chips {
  display: flex;
  gap: var(--s2);
  flex-wrap: wrap;
  padding-block: var(--s2);
}
.chip {
  position: relative;
}
.chip input {
  position: absolute;
  inset: 0;
  opacity: 0;
  margin: 0;
  cursor: pointer;
}
.chip span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 40px;
  padding: 0 16px 0 14px;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--ink-2);
  background: rgb(255 255 255 / 0.05);
  box-shadow: inset 0 0 0 1px var(--hairline);
  transition:
    background-color var(--t-fast) var(--ease),
    color var(--t-fast) var(--ease);
}
.chip input:checked + span {
  background: var(--selected);
  color: var(--ink);
  box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--accent) 45%, transparent);
}
.chip input:focus-visible + span {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

.tiles {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--s2);
}
.tiles--faces {
  grid-template-columns: repeat(2, 1fr);
}
.tile {
  display: grid;
  gap: 8px;
  justify-items: center;
  padding: 12px 8px 10px;
  border-radius: 16px;
  background: rgb(255 255 255 / 0.04);
  box-shadow: inset 0 0 0 1px var(--hairline);
  color: var(--ink-2);
  font-size: 0.75rem;
}
.tile[aria-checked='true'] {
  background: var(--selected);
  color: var(--ink);
  box-shadow: inset 0 0 0 1.5px var(--accent);
}
.tile__sample {
  font-size: 1.75rem;
  line-height: 1;
  color: var(--ink);
  font-weight: 300;
}

.swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding-block: var(--s2);
}
.swatch {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 0;
  background: var(--c);
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.18);
}
.swatch[aria-checked='true'] {
  box-shadow:
    0 0 0 3px var(--glass-strong),
    0 0 0 4.5px var(--ink);
}
.swatch--scene {
  background: linear-gradient(135deg, #f2ede6 50%, var(--accent) 50%);
}
.swatch--custom {
  background: conic-gradient(#f2b880, #eac5bc, #d3dfec, #cad8b8, #f2b880);
}
```

---

## 5. Weather readout

**Rule:** weather sits in the **right-hand corner on the same edge as the clock**. With a
centered clock it goes top-right. If the clock and date are both off, the weather moves into
the clock's slot. That keeps the text to at most two corners, and the middle of the picture
is always clear.

| Clock position     | Weather position   | Alignment                                                                                  |
| ------------------ | ------------------ | ------------------------------------------------------------------------------------------ |
| Bottom left        | Bottom right       | Bottom edge on the date's baseline (same padding as `.clock-frame`)                        |
| Top left           | Top right          | Top aligned to the numerals' cap line: `top: calc(var(--edge) + var(--clock-size) * 0.14)` |
| Center             | Top right          | `top: var(--edge)`                                                                         |
| Clock and date off | The clock's corner | Left-aligned                                                                               |

**Markup**

```html
<div class="weather" id="weather" hidden aria-live="off">
  <span class="weather__temp">4°</span>
  <span class="weather__cond">Light rain</span>
</div>
```

**Styling.** The temperature uses the clock's typeface, colour and shadow. The condition uses
the date style. It shares the clock's burn-in drift variables.

```css
.app {
  --edge: max(6vmin, 28px);
  --edge-b: var(--edge);
}
.weather {
  position: absolute;
  right: var(--edge);
  bottom: var(--edge-b);
  display: flex;
  align-items: baseline;
  gap: 0.55em;
  color: var(--text-color, color-mix(in oklab, var(--ink) 88%, var(--accent)));
  translate: var(--drift-x, 0px) var(--drift-y, 0px);
  text-shadow:
    0 1px 2px rgb(0 0 0 / 0.25),
    0 2px 18px rgb(0 0 0 / 0.35);
  pointer-events: none;
  opacity: 0;
  transition:
    opacity 1s var(--ease),
    translate 3s var(--ease-inout);
}
.app.is-ready .weather:not([hidden]) {
  opacity: 0.92;
}
.weather__temp {
  font-family: var(--face), var(--font);
  font-variation-settings: var(--face-vs);
  font-size: clamp(1.25rem, calc(var(--clock-size) * 0.2), 2.25rem);
  font-weight: 300;
  line-height: 1;
  letter-spacing: -0.01em;
}
.weather__cond {
  font-size: clamp(0.6875rem, calc(var(--clock-size) * 0.11), 1.125rem);
  font-weight: 500;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}
.app[data-clock-position='bottom-left'] .weather {
  --edge-b: var(--clock-pad-b);
} /* same var the clock frame uses */
.app[data-clock-position='top-left'] .weather {
  top: calc(var(--edge) + var(--clock-size) * 0.14);
  bottom: auto;
}
.app[data-clock-position='center'] .weather {
  top: var(--edge);
  bottom: auto;
}
.app[data-show-clock='false'][data-show-date='false'] .weather {
  right: auto;
  left: var(--edge);
}
```

At the defaults this renders as a 30 px "4°" next to a 17 px "LIGHT RAIN" on a 1440 × 900
laptop. It is legible across the room without competing with the time. Don't use an icon;
the word is calmer. The corner shade from H3 has to cover the weather corner too: add a
mirrored gradient at `100% 100%` (or `100% 0%`) when weather is on.

**Asking for location once.** Never prompt on the first-run screen. About 8 s after the
first tap, show a small card in the weather corner, using the toast style on `--glass`:
"Show the weather where you are?", with **Yes** and **Not now** text buttons.

- **Yes** calls `getCurrentPosition` once with `maximumAge: 6 h`, then stores the rounded
  coordinates (2 decimals) and the city name.
- **Not now** records the dismissal, and the card never shows again. Weather remains
  available in Settings.
- If permission is denied, the Weather sub-view offers **Search for a city**.

---

## 6. First-run moment

**What it looks like.** The poster appears immediately and the video fades in beneath a
warm veil. In the centre:

1. The mark draws itself: the line traces over 1.8 s, then the flame "lights", scaling from
   0.4 to 1 and fading in.
2. "hearth" fades up beneath the mark.
3. One line of copy follows.
4. Last, a quiet "Tap to begin" pill breathes slowly.

The whole screen is the button. On tap, the veil dissolves over 900 ms, the clock fades in
400 ms later, and sound (if enabled) fades in over 2 s. The full sequence runs on first
visit only. Later visits that need a gesture for sound keep the small `.hint`, restyled as
the same pill.

**Markup** (replaces `<p class="hint">` for first run, placed after `.clock-frame`):

```html
<div class="welcome" id="welcome" hidden>
  <div class="welcome__inner">
    <svg class="welcome__mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path
        class="mark-line"
        pathLength="1"
        d="M23.5 26.5V14a9 9 0 0 0-18 0v12.5h21"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path
        class="mark-flame"
        d="M14.5 10.5c2.9 3.4 4.5 5.9 4.5 8.1a4.5 4.5 0 0 1-9 0c0-2.2 1.6-4.7 4.5-8.1Z"
      />
    </svg>
    <p class="welcome__word">hearth</p>
    <p class="welcome__line">Real places, real sound, a quiet clock.</p>
    <button class="welcome__begin" id="begin" type="button">Tap to begin</button>
  </div>
</div>
```

**CSS**

```css
.welcome {
  position: absolute;
  inset: 0;
  z-index: 4;
  display: grid;
  place-items: center;
  text-align: center;
  background:
    radial-gradient(60% 50% at 50% 46%, rgb(10 8 6 / 0.3), transparent 70%),
    linear-gradient(rgb(10 8 6 / 0.42), rgb(10 8 6 / 0.62));
  transition:
    opacity 900ms var(--ease),
    visibility 0s 900ms;
}
.welcome.is-leaving {
  opacity: 0;
  visibility: hidden;
}
.welcome.is-leaving .welcome__inner {
  transform: scale(1.03);
  transition: transform 900ms var(--ease);
}

.welcome__inner {
  display: grid;
  justify-items: center;
  gap: 0;
}

.welcome__mark {
  width: clamp(56px, 10vmin, 92px);
  height: auto;
  color: var(--ink);
  overflow: visible;
}
.welcome__mark .mark-line {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: hearth-draw 1800ms var(--ease-inout) 200ms forwards;
}
.welcome__mark .mark-flame {
  fill: var(--accent);
  transform-box: view-box;
  transform-origin: 14.5px 23px;
  opacity: 0;
  animation:
    hearth-ignite 1400ms var(--ease) 1500ms forwards,
    hearth-breathe 4.8s ease-in-out 2900ms infinite;
  filter: drop-shadow(0 0 6px color-mix(in oklab, var(--accent) 70%, transparent));
}

.welcome__word {
  margin-top: clamp(14px, 2.4vmin, 22px);
  font-family: 'Fraunces Variable', Georgia, serif;
  font-size: clamp(2.5rem, 7.5vmin, 4.25rem);
  font-weight: 360;
  font-variation-settings: 'SOFT' 100;
  line-height: 1;
  letter-spacing: -0.005em;
  color: var(--ink);
  opacity: 0;
  animation: hearth-rise 1200ms var(--ease) 1900ms forwards;
}
.welcome__line {
  margin-top: 14px;
  max-width: 30ch;
  font-size: clamp(0.875rem, 2vmin, 1rem);
  line-height: 1.5;
  color: var(--ink-2);
  opacity: 0;
  animation: hearth-rise 1200ms var(--ease) 2300ms forwards;
}
.welcome__begin {
  margin-top: clamp(32px, 6vmin, 56px);
  height: 44px;
  padding: 0 22px 0 calc(22px + 0.3em);
  border: 0;
  border-radius: 999px;
  background: rgb(255 244 232 / 0.07);
  box-shadow: inset 0 0 0 1px var(--hairline);
  font-size: 0.75rem;
  font-weight: 550;
  letter-spacing: 0.3em;
  text-transform: uppercase;
  color: var(--ink);
  opacity: 0;
  animation:
    hearth-rise 1000ms var(--ease) 3000ms forwards,
    hearth-pulse 4.8s ease-in-out 4000ms infinite;
}
@media (hover: hover) {
  .welcome__begin:hover {
    background: rgb(255 244 232 / 0.12);
  }
}

@keyframes hearth-draw {
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes hearth-ignite {
  from {
    opacity: 0;
    transform: scale(0.4) translateY(1px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes hearth-breathe {
  50% {
    opacity: 0.78;
    transform: scale(0.965);
  }
}
@keyframes hearth-rise {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes hearth-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.6;
  }
}

@media (prefers-reduced-motion: reduce) {
  .welcome__mark .mark-line {
    animation: none;
    stroke-dashoffset: 0;
  }
  .welcome__mark .mark-flame,
  .welcome__word,
  .welcome__line,
  .welcome__begin {
    animation: hearth-fade 600ms linear forwards;
    transform: none;
  }
  @keyframes hearth-fade {
    to {
      opacity: 1;
    }
  }
}
```

**Behaviour notes**

- While `.welcome` is shown, keep the clock at `opacity: 0`. Bring it in 400 ms after
  `.is-leaving`.
- The first `pointerdown` anywhere, or Enter/Space on `#begin`, runs today's "first gesture"
  path: full screen, wake lock and sound. Focus `#begin` on load for keyboard users.
- The veil uses only gradients and no `backdrop-filter`, so it costs nothing over the
  playing video.
- Precache the Fraunces latin "soft" file (62 KB) so the wordmark never falls back to
  another font on second load. On the very first load, `font-display: swap` is fine, because
  the word fades in 1.9 s after start.
