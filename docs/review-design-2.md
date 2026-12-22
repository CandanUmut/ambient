# Hearth: design review, round 2

Scope: the result of the "Slow Light" pass ([review-design.md](review-design.md), fixes in
[REVIEW.md](REVIEW.md)). I looked at all 50 images in `docs/screenshots/` and read
`src/styles/*.css`, `index.html`, `src/ui/settings.ts`, `src/ui/tray.ts`, `src/clock/*.ts` and
`src/app.ts`. Measurements below come from the 1440 × 900 and 1920 × 1200 captures
(Modern face, size M, so the clock is 153 px and 192 px). Line numbers refer to commit
`903d135`. Other work in progress in the tree (`app.ts`, `settings.ts`, `stage.css`) may
shift them by a few lines.

---

## 1. Verdict: 7 / 10

Hearth is now a well-made product with a clear point of view. The scene tinting, the motion
tempo, the per-face metric tokens and the accessibility work are above what most shipped
ambient apps manage. It is not yet top tier, for three reasons:

1. **The idle screen is where people spend 99 % of their time, and it still looks like a lock
   screen.** It has a thin clock bottom-left, a tracked-caps date under it and the weather
   bottom-right, the same on all five scenes. The identity (the alcove mark, Fraunces, the
   lighting-up welcome) appears once, on the first visit, and then you only see it in About.
2. **Typographic details a top team would not ship are still visible in every screenshot.**
   The colon sits on the baseline, AM/PM floats above the cap line, and Fraunces renders at
   its 14 pt optical size at 150 px. Each is small. Together they make the hero element feel
   about 90 % finished.
3. **The panels are competent but borrowed.** They use iOS switches in a saturated accent, a
   glass pill bar with stock icons, a rainbow "custom colour" dot and a Netflix-style scene
   row. Nothing in them is wrong, and nothing in them is Hearth's own.

Fix the four High items and the type details in Medium, and this is an 8. Add two of the
signature moments and it reaches 8.5–9, because then the soul shows up during normal use
and not only on the first visit.

---

## 2. What already works

- **Scene-tinted everything.** The `--accent` is registered and animated. The glass, chips,
  ink and theme colour move with the scene over 1.2 s. On Rain the panel goes blue-grey, on
  Fireside it goes ember. That is the right instinct, done properly.
- **The tempo.** The clock drifts over 3 s, sleep fades over 60 s, and title cards hold for
  2.4 s. Nothing bounces. The motion language reads as one system.
- **Per-face metrics** (`--lsb`, `--side-top`, `--track`, a weight map per family). This is
  the kind of care that separates a product from a template.
- **The Appearance live preview.** The tablet lifts the clock above a half-height sheet.
  The four face tiles show "9:41" in the actual face.
- **Copy tone.** "Real places, real sound, a quiet clock", "Begin quietly", "Show them
  again", "No thanks". It is plain, warm and has no exclamation marks.
- **Dark scenes** (Rain, Ocean, Sky in bottom-left) are flawless for legibility.

---

## 3. Findings

### High

#### H1. Fraunces is pinned to its 14 pt optical size everywhere: wordmark, Serif clock, title cards, About

`src/styles/fonts.css:39` loads `fraunces-latin-soft-normal.woff2`. That file has only the
`wght` and `SOFT` axes, so `opsz` is frozen at the family default of **14**
(`node_modules/@fontsource-variable/fraunces/metadata.json`). That means:

- the welcome wordmark at 64 px,
- the Serif clock at 150–190 px,
- the scene title card at 18–24 px,
- the About lockup,

all render with the _text_ cut: low contrast, wide, with chunky serifs. Compare the
"hearth" in `welcome-laptop.jpg` with Fraunces at its display size, which has a hairline
contrast and tight, sculpted bowls. This is the "soul face", and it is the wrong cut of it.

**Fix.** In `fonts.css:39`, change the file:

```css
src: url('../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2')
  format('woff2-variations');
```

This file has opsz, wght, SOFT and WONK, and weighs 121 KB against 62 KB. `font-optical-sizing:
auto` is already set on `body` (`base.css:15`), and none of the `font-variation-settings:
'SOFT' 100` declarations name `opsz`, so the right size applies automatically: about 64 for
the wordmark and 144 for the clock. To win back most of the bytes, pin WONK once at build
time: `fonttools varLib.instancer fraunces-latin-full-normal.woff2 WONK=0 -o
public/fonts/fraunces-hearth.woff2`. Point the `@font-face` and the service-worker
precache entry at the new file.

**Why.** It is the single largest visual-quality gain available, for no layout work.

#### H2. The colon sits on the baseline and breathes down to grey

There are two separate problems with the same glyph.

1. **Position.** In `fireplace-laptop-1440.jpg` the numerals run from y 675 to 787, and the
   colon's lower dot sits on the baseline. The colon's centre is 17 px below the numerals'
   cap-height centre at 153 px, and 21 px below at 192 px (`*-1920.jpg`). Both are
   **0.11 em**. Inter centres a colon between figures through contextual alternates.
   `src/clock/clock.ts:86-92` wraps the colon in its own span, and
   `clock.css:151-154` makes that span `display: inline-block`. That splits the text run,
   so the alternate never fires and you get the plain text colon.
2. **Breath depth.** `@keyframes breathe { 50% { opacity: 0.45 } }` (`clock.css:155-159`).
   At 0.45 the colon reads as a grey, disabled glyph rather than as a breath. You can see
   this in every still, and over the Forest water (`forest-laptop-1440.jpg`) the top dot
   almost disappears.

**Fix** (in `clock.css`; keep the inline-block, because `translate` needs it):

```css
.app,
.app[data-face='modern'] {
  --colon-y: -0.11em;
} /* measured */
.app[data-face='serif'] {
  --colon-y: -0.08em;
} /* starting values: measure as below */
.app[data-face='geometric'] {
  --colon-y: -0.1em;
}
.app[data-face='mono'] {
  --colon-y: -0.04em;
}

.clock__colon {
  display: inline-block;
  translate: 0 var(--colon-y);
}
@keyframes breathe {
  0%,
  100% {
    opacity: 1;
  }
  45% {
    opacity: 0.62;
  }
}
```

Move `display: inline-block` out of the `[data-breathe='true']` rule, so the lift also
applies when breathing is off. To measure each face, the colon's centre should equal half
the cap height above the baseline. Check it with a 1 px guide in DevTools at size L.

**Why.** The colon is the one glyph Hearth chose as its "alive" signal. It has to be right
before it can be beautiful.

#### H3. The scene picker covers the clock on laptops

In `panel-scenes-laptop.jpg` the tray (y 625–800) cuts the time to "9:4". The sheet already
steps the text back on touch (`clock.css:306-310`), but nothing does that for the tray, and
nothing does it at all on a fine pointer.

**Fix.** In `src/app.ts:304`, inside the tray `Panel` callback, add
`app.classList.toggle('tray-open', open);`. Then in `clock.css`, after line 310:

```css
.app.tray-open .clock-frame,
.app.tray-open .weather:not([hidden]) {
  opacity: 0;
  transition: opacity var(--t-ui) var(--ease);
}
```

The `:not([hidden])` is needed to match the specificity of `.app.is-ready .weather:not([hidden])`.

**Why.** Choosing a scene is a moment about the picture. A half-covered clock is the most
visible polish failure in the whole set, and it gets the better behaviour for free: you
preview the picture with nothing in front of it.

#### H4. The weather corner gets half the shade of the clock corner, and on Forest it sits on white water

In `stage.css:160-162`, the clock corner uses `--corner-dark` → `--corner-mid`, but the
weather corner uses only `--corner-mid` (24 % × `textShade`). On Forest
(`forest-laptop-1440.jpg`, `forest-laptop-1920-controls.jpg`, `forest-tablet-portrait.jpg`)
"7° OVERCAST" sits directly on the rapids. The 11–18 px tracked condition is the smallest
text on screen and has the weakest backing. The thin `7°` holds up only because of its
blur shadow.

**Fix.**

```css
/* stage.css:160 */
.app .vignette::after {
  background: radial-gradient(
    48% 42% at 100% 100%,
    var(--corner-dark),
    var(--corner-mid) 45%,
    transparent 78%
  );
}
.app[data-clock-position='top-left'] .vignette::after,
.app[data-clock-position='center'] .vignette::after {
  background: radial-gradient(
    48% 42% at 100% 0%,
    var(--corner-dark),
    var(--corner-mid) 45%,
    transparent 78%
  );
}
```

Also give small text a tight contact shadow, because blur alone cannot separate it from
fine, bright texture (`clock.css:11`):

```css
--text-shadow-small:
  0 0 2px rgb(0 0 0 / 0.3), 0 1px 2px rgb(0 0 0 / 0.3), 0 2px 18px rgb(0 0 0 / 0.4);
```

**Sky.** It is fine in bottom-left, where the text sits on black ground. But nothing tests
Sky or Forest in **top-left** or **centre**, where the text would sit on the brightest sky and
the sun. The centre shade (`stage.css:152-154`) uses only `--corner-mid`. Change it to
`radial-gradient(46% 36% at 50% 50%, var(--corner-dark), var(--corner-mid) 50%,
transparent 82%)`, and add these two positions × two scenes to
`tests/e2e/screenshots.spec.ts` (see L9).

### Medium

#### M1. AM/PM floats above the cap line and is heavier than the numerals

The "PM" cap top is 9 px above the numerals' cap top at 1440, and 10 px above at 1920. It is
set in Inter 450 at 0.82 opacity next to 200-weight numerals, so it looks bolder than the
time it qualifies (`clock.css:161-183`). The `--side-top: 0.42em` padding is a fixed em of the
_side_ font, so it cannot track the numerals' cap line as the sizes change.

**Fix.** Compute the offset from the clock size. With line-height 1, Inter's cap top sits
0.137 em below the top of the line box, in both the clock and the side column:

```css
.app,
.app[data-face='modern'] {
  --cap-off: 0.137;
} /* Inter: (asc 0.969 + desc 0.241 − 1)/2 → 0.864 − cap 0.727 */
/* serif / geometric / mono: measure the numerals' cap top below the line box, same way */

.clock__side {
  padding-block: calc(var(--cap-off) * var(--clock-size) - 0.137em) 0.22em;
  font-size: max(0.75rem, calc(var(--clock-size) * 0.12));
}
.clock__period {
  font-weight: clamp(380, calc(var(--w-time) + 180), 520);
  letter-spacing: 0.06em;
  opacity: 0.72;
}
```

Remove `--side-top` from the four face blocks.

**Why.** The period should sit exactly on the numerals' cap line and be a step quieter than
them. At the moment it is the third-loudest thing on screen.

#### M2. Tracked capitals: seven different trackings, and a date wider and heavier than the time

| Where                      | Tracking | Weight |
| -------------------------- | -------- | ------ |
| `.clock__date`             | 0.28em   | 500    |
| `.weather__cond`           | 0.22em   | 500    |
| `.welcome__begin`, `.hint` | 0.30em   | 550    |
| `.scene-title__sub`        | 0.24em   | 550    |
| `.group__title` (panels)   | 0.18em   | 600    |
| `.credit__kind`            | 0.12em   | 600    |
| `.group__value`            | 0.06em   | 500    |

At 1440 the date is 320 px wide against the time's 220 px. Its 500 weight next to 200 numerals
pulls the eye down and left, away from the time. The comma in tracked caps sits on the
baseline with 0.28 em of air after it ("SUNDAY, DECEMBER").

**Fix.**

1. Add two tokens to `tokens.css` and use them everywhere:
   - `--caps-track: 0.2em`, for text on the picture: date, condition, title sub-line,
     hint;
   - `--label-track: 0.14em`, for panel labels: `.group__title` and `.credit__kind`.

   `.group__value` is sentence case, so its tracking should be `0`.

2. `.clock__date`: `font-weight: 460; letter-spacing: var(--caps-track); padding-left:
var(--caps-track); font-feature-settings: 'case' 1;`. The same goes for
   `.weather__cond` (`font-weight: 460`).
3. Replace the comma with a centred dot in `src/clock/format.ts`. The `'case'` feature
   lifts it to cap-height centre:

   ```ts
   const dp = fmt(locale, { weekday: 'long', month: 'long', day: 'numeric' }).formatToParts(d);
   const date = dp
     .map((p, i) => (p.type === 'literal' && dp[i - 1]?.type === 'weekday' ? ' · ' : p.value))
     .join('');
   ```

   Keep the original string for `aria-label`.

**Why.** One voice for small capitals is what makes the system feel designed rather than
assembled. The date should support the time, not compete with it.

#### M3. Laptop panel: the header jumps between views, and Back glides the wrong way

The floating sheet is anchored at the bottom and sized to its content. When you go from
Settings to Appearance to Weather to About, the close button jumps from y 173 to 67 to 318
to 67 (`panel-*-laptop.jpg`). Separately, `.view.is-entering` (`sheet.css:67-76`) always
enters from +16 px, so going back to the main view also slides in from the right.

**Fix.**

```css
/* sheet.css, inside the (min-width: 721px) and (min-height: 560px) block */
.app[data-input='fine'] .sheet {
  height: min(660px, calc(100vh - var(--bar-height) - var(--bar-bottom) - 40px));
}
.app[data-input='fine'] .sheet > .view {
  height: 100%;
  max-height: none;
}
.app[data-input='fine'] .sheet__body {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.app[data-input='fine'] .shortcuts {
  margin-top: auto;
}

/* direction */
.view.is-entering[data-dir='back'] {
  animation-name: view-back;
}
@keyframes view-back {
  from {
    opacity: 0;
    transform: translateX(-16px);
  }
}
```

In `settings.ts:101`, also set `v.dataset.dir = id === 'main' ? 'back' : 'forward';`.

**Why.** Navigation should feel like turning pages in one object, not like four different
popovers.

#### M4. Names have two voices: Inter in the picker and panels, Fraunces on the title card

"Forest stream" is Fraunces on the title card, Inter 500 in the tray (`controls.css:512-517`)
and Inter in About. Panel titles ("Settings", "Appearance") are Inter 600 17 px, which is the
most system-default element in the product.

**Fix.** One rule: **Fraunces is used for names. Inter is used for everything functional.**

```css
.card__name,
.sheet__title,
.credit__scene {
  font-family: 'Fraunces Variable', Georgia, serif;
  font-variation-settings: 'SOFT' 100;
  letter-spacing: 0;
}
.card__name {
  font-size: 1rem;
  font-weight: 400;
}
.sheet__title {
  font-size: 1.25rem;
  font-weight: 420;
}
.credit__scene {
  font-size: 1rem;
  font-weight: 450;
}
```

Apply H1 first, so these sizes get their proper optical cut.

**Why.** Brand voice comes from a rule, not from a logo. Hearth, its scenes and its rooms
should all be "spoken" in the same face.

#### M5. The scene picker reads as a generic media row

Beyond H3 and M4:

- **Key numbers.** The `1`–`5` (`controls.css:531-536`) sit like footnotes at 11 px on every
  card, and are already in the footer and the bar's tooltip. Show them only on hover or
  focus:
  `.card__key { opacity: 0; transition: opacity var(--t-fast) var(--ease) } .card:hover
.card__key, .card:focus-visible .card__key { opacity: 1 }`.
- **The current scene** is marked only by a ring on the thumbnail. Add a quiet "playing"
  dot before its tagline:
  `.card[aria-current='true'] .card__sub::before { content: ''; display: inline-block;
width: 6px; height: 6px; margin: 0 6px 1px 0; border-radius: 50%; background:
var(--card-accent); }`.
- **The ring and the card disagree.** The ring sits at radius 14 + 3.5 px, inside a card with
  a 20 px radius whose hover fill shows behind it. Set `.card { border-radius: 18px }` so the
  hover fill is concentric with the ring.
- See signature moment 3 for the shape.

#### M6. Welcome: a SaaS hero stack, with a CTA in a different voice from its partner

`welcome-*.jpg` stacks a centred logo, wordmark, tagline, an outlined pill CTA in tracked
caps and a small text link. That is the default landing-page shape. Specifically:

- **The two buttons don't match.** "BEGIN WITH SOUND" is 0.3 em tracked caps, and "Begin
  quietly" is sentence case. Make both sentence case: `.welcome__begin { font-size:
0.9375rem; font-weight: 500; letter-spacing: 0.005em; text-transform: none; padding: 0
24px; }`.
- **Two breaths out of phase.** The flame breathes from 2900 ms and the CTA pulses from
  4000 ms. Both have a 4.8 s period, so they are 1.1 s apart. Remove `hearth-pulse` from
  `.welcome__begin` (`welcome.css:102-104`). The flame is the breath.
- **Contrast.** The tagline sits on the brightest flame, in `--ink-2` on orange. Strengthen
  the centre scrim (`welcome.css:12`) to
  `radial-gradient(44% 38% at 50% 50%, rgb(10 8 6 / 0.5), transparent 72%)`, and set
  `.welcome__line { color: rgb(242 237 230 / 0.84) }`.
- **The exit is quicker than the entrance.** A 4.3 s reveal is followed by a 0.9 s exit. See
  signature moment 2: the exit is the moment to spend time on.

#### M7. Portrait crops lose the subject on Ocean (and partly Sky)

`ocean-tablet-portrait.jpg` cuts the pier's hut in half at the right edge. In portrait you see
about 35 % of the 16:9 frame, centred. The hut is at about 70 % of the width.

**Fix.** Add an optional `"focus"` to `scenes.json`: ocean `"75% 50%"`, sky `"60% 50%"`, the
others unset. Set `--focus` on each `.layer` element when the stage creates it. Don't set it
on `.app`, or the outgoing layer would shift during the crossfade. Then use it in `stage.css`:
`.layer { background-position: var(--focus, center) } .loop video { object-position:
var(--focus, 50% 50%) }`.

**Why.** A tablet in portrait on a shelf is a main use case. Each scene should have a subject
in every crop.

#### M8. Panel alignment and hierarchy

- **Text buttons.** "Reset appearance" and "Forget location" start 10 px to the right of the
  column (`panel-appearance-laptop.jpg`, `panel-weather-laptop.jpg`), because `.text-btn`
  has `padding: 0 10px`. `.ask__actions` already corrects for this, but the sheet doesn't.
  Add: `.group--end > .text-btn, .stack > .text-btn { margin-inline-start: -10px; }`.
- **Weather panel hierarchy.** When a place is set, the filled "Use my location" pill is still
  the loudest thing in the view, which implies something is missing. When `place()` is
  set, render it as a `.text-btn` and let the place be the hero. Split the place name too:
  "London" at `1rem / 500`, and "England, United Kingdom" below it in `--ink-3 0.8125rem`
  (`settings.ts:576`).

#### M9. Copy consistency

- **Mixed spelling.** The UI uses UK spelling ("Colour", "Custom colour", "kilometre",
  `settings.ts:503,422,662`) but US spelling for "Center" (`settings.ts:51`), and the date
  is US-ordered by locale. Pick one. Since the date already follows the user's locale, use
  US spelling in the UI ("Color", "kilometer"), or "Centre" if UK is the house style.
  Either is fine; mixing them is not.
- **Stale meta description.** `index.html:12` still says "real fire, rain and ocean footage".
  Change it to: "A calm living wallpaper: filmed places with their real sound, and a quiet
  clock."
- **Sleep timer label.** "Sleep timer (min)" (`settings.ts:747`) is engineering copy. Use
  "Sleep after", with "min" in the control's values.
- **About title.** The link "About Hearth" opens a view titled "About", which then repeats
  "hearth" in the lockup directly below. Title the view "About Hearth" and remove the
  lockup's top margin, or keep "About" and drop "Hearth" from the link. Do one or the other.

### Low

- **L1. The Mono colon is too loose.** The face tile shows "9 : 41". Add
  `.app[data-face='mono'] .clock__colon { margin-inline: -0.12em }`, and add the same to the
  `.face-mono` tile sample.
- **L2. The face tiles don't show the weight you'll get.** `.tile__sample` is fixed at 300
  (Modern at 250) while the clock is 200 by default (`sheet.css:367-388`). Use
  `font-weight: var(--w-time)` on the samples. For the per-face weight map, set the tile's
  weight from the same tokens by putting `data-face` on each tile.
- **L3. Shortcut footer.** The kbd chips already separate the items, so the " · " doubles the
  rhythm (`settings.ts:302`). Drop the dot and use `column-gap: 14px` on `.shortcuts`
  (`display: flex; flex-wrap: wrap`).
- **L4. The rainbow "custom" dot** (`sheet.css:427-429`) is the most template-like pixel in
  the product. Replace it with a hairline ring and a 12 px "+":
  `.swatch--custom .swatch__dot { background: transparent; box-shadow: inset 0 0 0 1px
var(--ink-3); }`, with the plus as a CSS `::after` or an inline SVG. When a custom colour
  is active, fill the dot with that colour.
- **L5. The switches are the loudest thing in the panel.** A full-accent orange track
  (`sheet.css:658-660`) beats every other element. Use
  `.switch:checked { background: color-mix(in oklab, var(--accent) 58%, rgb(255 255 255 /
0.1)); }`, which keeps the scene's hue at about 60 % of the chroma.
- **L6. The bar's accent ring** reads as an orange outline on Fireside
  (`fireplace-laptop-1440-controls.jpg`). Change `--hairline-accent` (`tokens.css:22`) to
  an 82 % / 18 % mix.
- **L7. Small tracked caps use a partly "display" optical size** (`opsz` follows the px
  size, so about 19 for the date). The text cut is sturdier for spaced capitals over
  video. Add `font-variation-settings: 'opsz' 14` to `.clock__date`, `.weather__cond` and
  `.scene-title__sub`. This applies to Inter only; Fraunces is not involved.
- **L8. Title card position.** It is top-centre on every layout. With the clock in top-left
  it should move to the bottom centre:
  `.app[data-clock-position='top-left'] .scene-title { top: auto; bottom: calc(var(--edge)
  - 8px) }`.
- **L9. Screenshot coverage.** No captures exist for top-left or centre positions, the
  Serif, Geometric and Mono faces, 24 h with seconds, the title card mid-fade, or the
  weather question card. Add these to `tests/e2e/screenshots.spec.ts`, so the next review
  can judge them rather than infer them. Forest and Sky in top-left are the risky ones.

---

## 4. Signature moments

Four small ideas. Each costs nothing while the screen is idle: no per-frame JS, and each one
runs at most once a minute or on a user action.

### 1. The minute settles

When the minute changes, only the digits that changed fade in over 900 ms from 0.02 em below,
like a page settling. 9:41 → 9:42 moves only the "2". The hour moves only on the hour. It
happens once a minute, so you notice it only when you happen to be looking. That's the point.

```ts
// clock.ts render(): diff the new "hm" against the last one, wrap changed digits
const prev = this.lastHm;
this.lastHm = t.hm;
const digit = (ch: string, i: number) => {
  if (!prev || prev[i] === ch) return ch;
  const s = document.createElement('span');
  s.className = 'clock__digit is-new';
  s.textContent = ch;
  return s;
};
// build [hours…, colon, minutes…] with digit() per character (index into t.hm)
```

```css
.clock__digit {
  display: inline-block;
}
.clock__digit.is-new {
  animation: settle 900ms var(--ease) both;
}
@keyframes settle {
  from {
    opacity: 0;
    translate: 0 0.02em;
  }
}
@media (prefers-reduced-motion: reduce) {
  .clock__digit.is-new {
    animation: none;
  }
}
```

The first render (`prev` empty) and `setOptions` don't animate. Inline-block digits split
the text run. That is fine for figures, but check that the Modern face's `ss01` digits
still apply: they are single-glyph substitutions, so they do.

### 2. Lighting the room

The first "Begin", and every wake from the sleep timer, should feel like someone lighting a
lamp, not like a modal closing. Instead of the overlay fading in 0.9 s, the **picture
itself** rises from near-black over 2.4 s, and the clock arrives last.

```ts
// app.ts leaveWelcome() and wakeUp(): reuse the existing .dim layer
app.dataset.lighting = '';
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    delete app.dataset.lighting;
  }),
);
```

```css
.app[data-lighting] .dim {
  opacity: 0.9;
  transition: none;
}
/* only during the moment, so the Dim slider keeps its quick 400 ms response */
.app.is-lit .dim {
  transition: opacity 2400ms var(--ease-inout);
} /* settles to var(--dim) */
.app[data-lighting] .clock,
.app[data-lighting] .weather {
  opacity: 0 !important;
  transition: none;
}
/* clock/weather then use their existing 1 s fade; add a 1.4 s delay just for this moment: */
.app.is-lit .clock,
.app.is-lit .weather {
  transition-delay: 1400ms;
}
```

Set `is-lit` in the same call and remove it after 3 s. The welcome overlay can now exit in
600 ms, because the room does the revealing. Audio already fades in over 2 s, so sound and
light rise together. Under reduced motion, keep a 600 ms fade.

### 3. Through the alcove

The mark is an arched alcove: a window onto a place. Make that shape the way you see the
scenes:

- **The Scenes button** uses the alcove outline with no flame, in place of the stock photo
  glyph (`icons.ts`, `scenes`):
  `svg('<path d="M18 19.25V11a6 6 0 0 0-12 0v8.25h13.5"/>')`. The bar gets an icon that
  only Hearth has.
- **The tray cards** get arched tops:
  `.card__img { border-radius: 48% 48% 12px 12px / 34% 34% 12px 12px; aspect-ratio: 4 / 3 }`.
  The current card's ring follows the arch, because `box-shadow` respects `border-radius`.
  Five small arched windows in a row read as Hearth instantly, and they solve M5's
  "generic media row".
- **Optional:** the title card's sub-line gets a 10 px alcove glyph before it, in
  `--accent`.

The CSS is static, so the cost is zero.

### 4. Evening light

The ink changes with the hour, the way a room's light does. It gets slightly warmer and
dimmer late at night and cooler in the early morning. You never set it, and it never
announces itself.

```ts
// clock.ts render(), which already runs once a minute
const h = this.now().getHours();
const band = h >= 22 || h < 5 ? 'night' : h < 8 ? 'dawn' : h >= 18 ? 'evening' : 'day';
const app = this.root.closest<HTMLElement>('.app');
if (app && app.dataset.light !== band) app.dataset.light = band;
```

```css
.app[data-light='evening'] {
  --ink-warmth: #f2b880;
  --ink-warm-amt: 8%;
}
.app[data-light='night'] {
  --ink-warmth: #f2b880;
  --ink-warm-amt: 16%;
}
.app[data-light='dawn'] {
  --ink-warmth: #d3dfec;
  --ink-warm-amt: 8%;
}
.app {
  --text: var(
    --text-color,
    color-mix(
      in oklab,
      color-mix(in oklab, var(--ink) 88%, var(--accent)) calc(100% - var(--ink-warm-amt, 0%)),
      var(--ink-warmth, #fff)
    )
  );
}
.app[data-light='night'] .clock,
.app[data-light='night'] .weather {
  --night: 0.82;
}
.app.is-ready .clock {
  opacity: var(--night, 1);
}
```

This only applies when the text colour is "Scene" (a chosen colour always wins). The colour
change uses the existing 1.2 s `color` transition and happens at most four times a day. Add
one switch at the bottom of Appearance, "Follow the time of day", on by default.

**Note on the current working tree.** While this review was being written, a night-dimming
change was in progress: `nightDim` in `store.ts`, and `isNight()` plus a once-a-minute
`data-night` in `app.ts`, which dims the picture to 0.6 between 22:00 and 07:00 with a 90 s
fade (`stage.css`). Build Evening light on top of it rather than next to it. Use one hour
check (extend `isNight()` into the four bands above and write `data-light`), and one
setting, so "Night dimming" and "Follow the time of day" don't become two switches for one
idea. The picture dims and the ink warms in the same 90 s transition.
