# Review log

Independent critics (agents that did not write the code) review each area. Findings are ranked
by severity. Every High and Medium finding is fixed and re-checked. Full reports:
[review-code.md](review-code.md) (Code Reviewer), and the media / design / accessibility /
performance sections below.

## Code Reviewer, round 1 (4 High, 8 Medium, 11 Low)

| #   | Sev  | Finding                                                                                               | Fix                                                                                                                                    |
| --- | ---- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | High | Rapid scene/quality switches leaked a layer whose two videos kept decoding forever                    | `Stage` keeps a layer list; switching drops any half-faded layer immediately, so at most 2 layers exist; pause/resume cover all layers |
| H2  | High | Wake lock only requested on the first tap, so a returning user who never tapped got a sleeping screen | Requested at startup too (and again on the first tap / visibility / fullscreen changes)                                                |
| H3  | High | Quick A → B → A switch could play B's sound under A's video                                           | `start()` always takes a new generation before any early return                                                                        |
| H4  | High | `:hover` sticks after a tap on touch screens, so the controls never auto-hid on tablets               | Hover only holds the controls when the pointer is fine (mouse/trackpad)                                                                |
| M1  | Med  | Swap-failure path restarted the outgoing video while hidden or destroyed                              | `recover()` respects `wantPlaying`/`destroyed` and re-arms the schedule; `onPlaying` ignores events while paused                       |
| M2  | Med  | A standby that never starts could freeze the picture                                                  | 1.5 s watchdog per swap falls back to rewinding the current element                                                                    |
| M3  | Med  | AudioContext ran (rendering silence) all session with sound off                                       | The context is created only when sound is on and suspended whenever sound is off or the page is hidden                                 |
| M4  | Med  | Automation conflicts could throw on some engines (and skip the suspend)                               | `rampTo` uses `cancelAndHoldAtTime` where available and can never throw                                                                |
| M5  | Med  | Fast hide/show raced suspend/resume                                                                   | Single `sync()` that re-checks the desired state after each async step                                                                 |
| M6  | Med  | Auto-update reloaded the page under the viewer after each deploy                                      | `registerType: 'prompt'`; the waiting worker is applied only when the page is hidden                                                   |
| M7  | Med  | First-visit scene was never warm-cached (no SW controller yet)                                        | Retries on `controllerchange`; re-armed on resume                                                                                      |
| M8  | Med  | Media cached forever under unversioned URLs                                                           | Build-time content hash `?v=` on every video/audio URL; smaller cache cap                                                              |
| L1  | Low  | Concurrent wake-lock requests orphaned a sentinel                                                     | In-flight promise de-duplication; release handler checks identity                                                                      |
| L2  | Low  | Held S/F key toggled repeatedly                                                                       | `e.repeat` ignored                                                                                                                     |
| L3  | Low  | First key F requested fullscreen twice                                                                | Skipped when the same event began the session                                                                                          |
| L4  | Low  | Stage assumed visible on load                                                                         | Initialised from `document.visibilityState`                                                                                            |
| L5  | Low  | Skipped scenes' buffers lingered; stale promise could delete a newer one                              | `release()` after each start; identity-checked delete                                                                                  |
| L6  | Low  | macOS sleep without visibilitychange left a stale clock                                               | Clock re-syncs on window `focus`                                                                                                       |
| L7  | Low  | Settings reset timer could flip About back to main                                                    | Timer cancelled on reopen                                                                                                              |
| L8  | Low  | Dialog name stayed "Settings" in About view                                                           | `aria-labelledby` follows the visible view                                                                                             |
| L9  | Low  | Warm-cache doubled data use on metered connections                                                    | Skipped when Save-Data is on                                                                                                           |
| L10 | Low  | Debounced save lost a change made right before closing                                                | Flushed on `pagehide`                                                                                                                  |
| L11 | Low  | Hint hides with the controls                                                                          | Intended; any touch brings it back                                                                                                     |

## Code Reviewer, round 2 (re-check)

All 4 High and 8 Medium items verified **FIXED**; no new High or Medium findings. The reviewer traced
the new audio `sync()` through sound-off-then-on, on/off/on within 800 ms, hide during a fade and
a scene switch while suspended, and rapid scene switching (always ≤ 2 layers).

Follow-ups from round 2 (all Low):

| #        | Finding                                                                                                 | Status                                                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| L3       | First key `S` with sound saved on turned it straight back off                                           | Fixed: as the first gesture, `S` only starts the sound                                                                                         |
| N5       | `controllerchange` listener added on every warm-cache attempt                                           | Fixed: one listener at a time                                                                                                                  |
| N7       | If the recovery `play()` also fails, the picture stays frozen                                           | Fixed: retries every 2 s while it should be playing                                                                                            |
| N1       | Switching again mid-fade snaps back to the old scene before the next fade                               | Accepted: only on two switches within 1.2 s; the result is still a clean fade                                                                  |
| N2/N3    | A visibility/sound change during a 2 s audio crossfade can shorten that fade                            | Accepted: rare, and the limiter prevents any jump in level                                                                                     |
| N4       | Safari may refuse to resume audio outside a tap after the tab returns                                   | Accepted: tapping the sound button restores it; the bar shows the state                                                                        |
| N6       | Possible faint click when the page is hidden (50 ms fade then suspend)                                  | Accepted: unconfirmed and the page is hidden at that moment                                                                                    |
| L6/L8/L9 | Focus resync after sleep not guaranteed; panels don't trap focus; double download when Save-Data is off | Accepted: the clock also re-syncs on every visibility change; panels close on Esc and return focus; the second download happens once per scene |
| M6 note  | Android may freeze a hidden page before the update reload runs                                          | Accepted: the update then applies when the page comes back, the same as a normal reload                                                        |

## Design Critic ("Slow Light" direction)

The full report is in [review-design.md](review-design.md). All five High and ten Medium findings were acted on:

| ID     | Finding                                                                                                                 | Fix                                                                                                                  |
| ------ | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| H1     | No identity: generic glass, no mark                                                                                     | Arched-alcove-and-flame mark, Fraunces wordmark, welcome screen, scene-tinted glass, glow, vignette and theme colour |
| H2     | Sheet off-centre on tablets; bar drawn over it                                                                          | The sheet is centred with `margin-inline: auto`; the bar hides while the sheet is open on touch                      |
| H3     | Text unreadable on bright frames                                                                                        | Corner shade behind the clock and weather, scaled per scene (`textShade`), with a light version for dark ink         |
| H4     | Settings a long flat list                                                                                               | On screen, Position and Dim up front; Appearance, Weather, Playback and About one level deeper                       |
| H5     | Clock type is the only voice                                                                                            | Four faces (Inter, Fraunces SOFT, Jost, Geist Mono), each with its own tracking, weights and colon                   |
| M1–M10 | Date alignment, AM/PM baseline, colour presets, switch colour, tray cards, scene title cards, breathing colon, titles … | Done; see the commit "Redesign: Slow Light identity …"                                                               |

## Long-run performance (5 min per scene, laptop, Edge, hardware decoding)

| Scene     | Main thread CPU | All processes (1 core) | GPU process | Dropped frames | JS heap        | Decoder          |
| --------- | --------------- | ---------------------- | ----------- | -------------- | -------------- | ---------------- |
| Fireplace | 0.10 %          | 6.2 %                  | 4.2 %       | 0.026 %        | 1.6 → 1.84 MB  | D3D11 (hardware) |
| Rain      | 0.09 %          | 5.3 %                  | 3.3 %       | 0 %            | 1.6 → 1.84 MB  | D3D11 (hardware) |
| Ocean     | 0.16 %          | 12.9 %                 | 9.1 %       | 0.011 %        | 1.79 → 1.92 MB | D3D11 (hardware) |

The heap grows by about 0.04 MB a minute, then levels off at garbage collection. There is no leak. Ocean costs more GPU because it is 30 fps with constant surf. Raw data: `docs/perf/perf-*.json`.

## Media fixes after review on the live page

- **Ocean shake:** the stabiliser (vidstab) locked onto the waves and wobbled the whole picture. It is off; a smooth drift-following crop (a 5th-order fit of the tripod's slow drift) replaces it.
- **Ocean "too fast or blurry" moment:** a 4 s crossfade across moving surf showed two waves at once. The new loop window (11.5 s for 36.9 s) was picked by a pixel-and-motion match search in a calm stretch between waves, with a 1.2 s crossfade.
- **Rain seam brightness step:** an 8-bit crossfade darkened the blend. All blends now run at 10-bit.

## Accessibility and UX Critic

The full report is in [review-ux.md](review-ux.md): axe-core, keyboard and focus walks, touch emulation, a location denial and reflow.

| ID  | Finding                                                            | Status                                                                                                                                                  |
| --- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | Controls hide and focus is thrown away every 4 s                   | Fixed: keyboard focus holds the controls, nothing is blurred, focus wakes them; Playback › Always show controls                                         |
| H2  | Settings dialog unnamed on first open                              | Fixed (`aria-labelledby="main-title"`)                                                                                                                  |
| H3  | On/off chips look alike                                            | Fixed: the check shows only when on, with an accent fill; off is dimmed and struck through                                                              |
| H4  | Single-key shortcuts can't be turned off (2.1.4)                   | Fixed: Playback › Keyboard › Single-key shortcuts; never active while typing in Settings                                                                |
| H5  | A location denial is a silent dead end                             | Fixed: "Choose a city" on the question card; a denial opens Settings › Weather with the search focused; turning Weather on without a place opens it too |
| M1  | Custom colour: hidden tab stop, and the picker opens on arrow keys | Fixed: the picker is out of the tab order and opens only on a click, Enter or Space                                                                     |
| M2  | Touch targets under 44 px                                          | Fixed for touch (segmented controls, chips, text buttons, close/back, swatches)                                                                         |
| M3  | Weather question not announced; closes while in use                | Fixed: a labelled region, announced, stays open while focused, Esc = No thanks                                                                          |
| M4  | Toast not reliably announced                                       | Fixed: the live region stays rendered                                                                                                                   |
| M5  | "Not now" meant never                                              | Renamed "No thanks" (it turns weather off, and the chip turns it back on)                                                                               |
| M6  | No way back from picture only on touch                             | Fixed: press and hold the picture (with a haptic tick); a "Show them again" button in Settings                                                          |
| M7  | Full screen lost after the device sleeps                           | Fixed: the next tap restores it                                                                                                                         |
| M8  | Stale temperature after waking offline                             | Fixed: readings older than 3 h are hidden                                                                                                               |
| M9  | Sound off on the first visit despite "real sound"                  | Fixed: "Begin with sound" and "Begin quietly"                                                                                                           |
| M10 | Reduced motion: sub-view glide                                     | Fixed. A "still picture" mode is deferred (the video is the product; Dim and the sleep timer cover rest)                                                |
| M11 | Small text over bright footage                                     | Floors raised to 0.75 rem, date at full opacity; bright scenes get a higher `textShade`                                                                 |
| M12 | Text peeks around the tablet sheet                                 | Fixed: it steps back while the sheet is open (except while previewing Appearance)                                                                       |

Product additions shipped from its list: swipe between scenes, the sleep timer, press-and-hold for picture only.

## New scenes: Forest stream and Open sky

- **Forest stream:** Pexels 9661896 (I Am Sorin) with Freesound 517913 (enhuber, CC0). The tripod creeps left about 0.14 px/s at 4K (measured), so a linear follow-crop holds the picture still. The over-saturated source grade is softened to natural greens, with a light temporal denoise before the loop is cut. The 1080p cap is raised to 5.2 Mb/s for the foliage and white water (25.8 MB, within budget). The poster falls back to 1280 wide, because dense foliage can't fit 150 KB at 1080p without blocking.
- **Open sky:** Pexels 10221670 (Tom Fisk), real time, not a timelapse, with Freesound 847257 (Sandy-Ogilvie, CC0). The sun's position and the sky's brightness were measured and are steady from 6 to 54 s, so the 40 s loop (8–48 s) never shows two suns at the seam.
- **Media QA:** the handle check now compares against the scene's own motion. On fine detail, the head and the handle (identical source frames) differ by encoder noise: 2.0 mean abs on the forest, against 3.1 of normal frame-to-frame motion. A misaligned handle shows a much larger error.

## Design Critic, round 2 (score 7/10 before these fixes)

Full report: [review-design-2.md](review-design-2.md).

| ID  | Finding                                                 | Fix                                                                                                                                     |
| --- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | Fraunces stuck at its 14 pt optical size                | The full variable file with the `opsz` axis: the wordmark, the Serif clock and the names get their display cut                          |
| H2  | Colon on the baseline, breathing down to grey           | Lift measured from each font file (Inter 0.107 em, Fraunces 0.120, Jost 0.120, Geist Mono 0.101); breathes only to 0.62                 |
| H3  | The scene picker covers the clock                       | The text steps back while the picker is open                                                                                            |
| H4  | The weather corner had half the shade                   | The same corner depth as the clock, a tight contact shadow on small text, and a deeper centre shade                                     |
| M1  | AM/PM above the cap line and heavy                      | Aligned to the numerals' measured cap line per face; weight follows the clock, a step quieter                                           |
| M2  | Seven spacings for tracked caps; date louder than time  | Two tokens (`--caps-track`, `--label-track`); the date is lighter, with a centred dot after the weekday (screen readers keep the comma) |
| M3  | The panel header jumps between views; Back slid forward | One panel height on laptops; Back slides from the left                                                                                  |
| M4  | Names in two voices                                     | Fraunces for names (scene cards, panel titles, credits); Inter for everything functional                                                |
| M5  | A generic media row                                     | Arched "alcove" cards, a playing dot, keys shown on hover or focus, concentric radii                                                    |
| M6  | The welcome screen as a landing-page stack              | Sentence-case buttons, one breath (the flame), a stronger centre scrim, a brighter tagline                                              |
| M7  | Portrait crops lose the subject                         | Per-scene `focus` (Ocean 72 %, Sky 60 %), set per layer                                                                                 |
| M8  | Text buttons out of line with the column                | Aligned to the column                                                                                                                   |
| M9  | Copy                                                    | US spelling throughout, a new meta description, "Sleep after", "About Hearth"                                                           |

Signature moments built: **the minute settles** (only the digits that changed fade in), **lighting the room** (the picture rises from near-black on Begin and on waking, and the text arrives last) and **through the alcove** (the mark's arch is the Scenes icon and the shape of every scene card). "Evening light" (ink warming with the hour) is the next step on top of night dimming.

## Code Reviewer, round 3 (this session's features)

Full report: [review-code-3.md](review-code-3.md). All findings are fixed:

- **H1 (lighting never showed; waking stayed dark for 90 s):** the rules are reordered so the starting frame wins. The 90 s night fade is now a temporary `night-fade` class, added only while the hour turns. New e2e test.
- **M1 (focus lost after Playback → Back):** the night note's button no longer shares the link's `data-goto`. Asserted in e2e.
- **M2 (blend couldn't be cleared on its own scene):** "None" stays unchecked while a blend is saved, and an unknown blend id counts as none (L6). New e2e test.
- **L1/L2/L3:** the night state reads the clock once per change, refreshes on visibility and focus, and the slow fade beats the sheet's quick transition.
- **L4:** Still picture doesn't pre-cache video.
- **L5:** a blend that fails offline isn't refetched on every slider step.
- **L7:** the night note's button has a full accessible name.
- **L8:** 9:59 → 10:00 settles every digit.
- **Older bugs:** the sleep timer's sound now fades over 30 s, as the picture does. With seconds shown, the colon is no longer rebuilt every second, so it actually breathes. Covered by a new unit test.

## Design critic round 2: the Low items

All of L2–L9 from [review-design-2.md](review-design-2.md) are done:

- **L2:** typeface tiles show each face's real weight at the chosen setting.
- **L3:** the shortcut list is spaced without dots.
- **L4:** the custom colour is a hairline ring with a "+", filled with the chosen colour once picked.
- **L5:** switches use about 60 % of the accent's chroma.
- **L6:** the bar's ring is an 18 % accent mix.
- **L7:** small spaced capitals use Inter's text optical size (opsz 14).
- **L8:** with the clock top-left, the title card announces above the bar.
- **L9:** new screenshots cover Serif, Geometric, and Mono at 24 h with seconds; the title card with the clock top-left; and the weather question.

## Long-run performance: forest and sky

| scene  | min | main CPU % | GPU proc % | dropped % | heap MB start→end | decoder    |
| ------ | --- | ---------- | ---------- | --------- | ----------------- | ---------- |
| forest | 5.0 | 0.14       | 7.7        | 0.011     | 1.88 → 1.72       | D3D11 (HW) |
| sky    | 5.0 | 0.12       | 6.8        | 0.022     | 1.76 → 2.01       | D3D11 (HW) |

These match the first three scenes. Raw data: `docs/perf/perf-forest.json`, `docs/perf/perf-sky.json`.

## New scene: Snowfall

- **First version, replaced:** two clips layered over each other, with quiet piano. It looked and sounded like an effect, not a place, and it was the only scene that wasn't simply filmed.
- **Picture:** one real shot of heavy snow over a farm ("A Farm House under a Heavy Snowstorm", Cyrus Photography, Pexels), with a camera that moves 0.1 px in 40 s. Only the contrast is graded. Where a flake smears across the lens for a single frame, the frame 1/60 s next to it is used.
- **Sound:** two field recordings: the bora in a pine forest at −8 °C (Bojan Marušič, public domain) and, quietly under it, the first snow of winter landing on dry leaves (thirdsilence, CC BY 3.0).
- **Pipeline fix:** ffmpeg 6's `acrossfade` returned nothing when both inputs were exactly as long as the overlap, which shortened the loop without an error. `process-media.sh` now uses `afade` and `amix`.

## The arch: a second look at the whole experience

Two critics judged the site before the work (design 7/10), and two more after it (design 8.2/10, plus a code review). The idea that came out of the first round: the mark's arch is how you see and enter every place, one quiet line says the time and the sky, the picker is where a moment is composed, and the sleep timer burns down.

### Design critic, after the first pass (8.2/10 before these fixes)

| Finding                                             | Fix                                                                                                                       |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| The arch became a rounded rectangle after 0.3 s     | It ends as a larger arch whose curve has passed outside the corners. Checked by an e2e test                               |
| Clock flashes, overlaps the title, snaps in         | The picker hides the clock itself, the title leaves before the clock returns, and the clock arrives once the arch is open |
| The bar upstages the opening, then hides at once    | It waits for the opening, then stays 8 s the first time                                                                   |
| Adding a sound while muted was silent               | Asking for a sound turns the sound on                                                                                     |
| The picker grew when a sound was added              | The level sits in the label's row; the timer stays in view on every size                                                  |
| The timer's flame read as a water drop              | Always the colour of fire, and it shrinks evenly                                                                          |
| The clock stayed bright while the picture sank      | The text sinks with it, down to the ember                                                                                 |
| Confirmation hidden behind the picker               | Messages move above it                                                                                                    |
| "Real sound" wasn't true of Snowfall                | It is now: the music was replaced with field recordings                                                                   |
| Text over the bright sky, top-left and centre       | Deeper, wider shade in those two positions                                                                                |
| _Suggested:_ name the place in the bar              | Done from 560 px up; phones have no room beside the volume                                                                |
| _Suggested:_ close the arch at the end of the night | Done: a minute after the light is out, unseen; waking opens it                                                            |

Not taken: limiting automatic full screen to touch devices. It is how Hearth has always started, and it now remembers when someone leaves it.

### Code reviewer

Twelve findings, all fixed. The serious ones:

- **Firefox never went silent at the end of the sleep timer,** and quick scene changes left old sounds playing: a running value curve can't be interrupted there. Fades are now short straight lines from the level being heard. Measured in Firefox and Chrome: both reach silence, with no stray voices.
- **An app update could reload the page behind another tab,** stopping the sound and losing the timer. It now waits.

The rest (links against Outside now, a late location refusal, the click that wakes the room, background tabs, focus) are covered by `tests/e2e/edges.spec.ts`.

### Checks

Unit tests 40/40, browser tests 43/43, Lighthouse 100 in all four categories (desktop preset). JS 27.2 KB and CSS 9.4 KB gzipped. Not tested on real devices or in Safari.

## Feedback from use, and a third design critic (8.1/10 before these fixes)

| Finding                                                        | Resolution                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ocean: "the pixels got into each other" once or twice per loop | The original clip has corrupt frames at 37.9 s and 39.8 s and a repeated one at 36.7 s, and the loop contained them. It is cut again from the clean part (25 s instead of 37 s). `media_qa.py` now looks for damaged and repeated frames; it finds these in the old file and nothing in the six current ones |
| Snowfall "doesn't look like real snow", and the music          | One real shot and two field recordings (see above)                                                                                                                                                                                                                                                           |
| Outside now could not be found again                           | Also in Settings, under Outside, with what it is following                                                                                                                                                                                                                                                   |
| The weather was never offered                                  | Asked once, 8 s after the place opens: use my location, choose a city, or no thanks. Never asked again                                                                                                                                                                                                       |
| A first visit at night opened into a dimmed picture            | Full light for the first minute, then it sinks slowly; the night dimming is 40 % instead of 50 %                                                                                                                                                                                                             |
| A card opened with a different crop than the one on it         | The arch opens from the card's own framing                                                                                                                                                                                                                                                                   |
| Turning on Outside now changed the scene behind the picker     | The picker steps aside, then the place is named                                                                                                                                                                                                                                                              |
| On a phone on its side, the bar sat on the date                | The bar moves to the right there, and on tablets                                                                                                                                                                                                                                                             |
| Text over the fire on phones                                   | A shade across the full width under it                                                                                                                                                                                                                                                                       |
| Seconds hung below the numerals                                | On their baseline, in all four typefaces                                                                                                                                                                                                                                                                     |
| 12/24 h ignored the visitor's locale                           | Taken from it; a saved choice is kept                                                                                                                                                                                                                                                                        |

## Two more critics, separately, on the same version (8.4 and 8.3/10 before these fixes)

Neither knew the earlier scores or what had changed. Both put footage first: 7.6 and 7.8, everything else 8.0 to 9.0.

| Finding                                                                     | Resolution                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ocean was the shortest loop (25 s) and one of three cold, blue scenes       | New shot: a dusk sea with an open horizon, real time, 52 s, warm. Levelled by 0.3°                                                                                                                                                         |
| Open sky "is almost a still and visibly resets"                             | Replaced by **Evening field**: tall grass in the wind before a low sun, 4K source on a tripod. The id is still `sky`, so links and saved choices keep working. Its loop is 21 s; nothing in it is an event that would be noticed returning |
| Fire: two see-through fires at the loop point                               | New loop points, and a crossfade of 0.5 s instead of 3 s                                                                                                                                                                                   |
| Snowfall and phones: half a barn wall                                       | `focusTall` in `scenes.json`: its own framing for tall screens                                                                                                                                                                             |
| The weather question came during the first calm minute, over the swipe hint | It waits until the controls have been away, then comes along the next time someone reaches for them. Still asked once                                                                                                                      |
| The bar stayed after Esc                                                    | Only moving through it by keyboard holds it                                                                                                                                                                                                |
| The arch lost its crown on wide screens                                     | It flattens against the top edge instead of growing past it                                                                                                                                                                                |
| "Weather" ticked but "Not set"; "Quality and motion" opened "Picture"       | The tick means it is showing, and leads to choosing a place; the names match                                                                                                                                                               |
| 720p on a 1440×900 screen                                                   | 1080p from 1360 pixels up                                                                                                                                                                                                                  |

**Considered and not used:** a meadow and a wheat field that were better pictures but filmed by moving cameras. Steadied on the far trees, the near grass slid across a third of the frame.

**Not taken:** more clock sizes and fewer typefaces (the critics asked for opposite things), and removing the weather question (it was asked for).

**Still open:** more scenes, above all a real night sky and a bright morning; 4K files for large screens.

## The next two critics (8.3 and 8.3/10), and what they caught

Footage again last, at 7.9 and 7.6; everything else 7.4 to 9.0.

| Finding                                                                                                            | Resolution                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Evening field stutters                                                                                             | True, and missed by us: 60% of the frames in that source are repeats, so it moved at about 12 pictures a second. Replaced by "A Wheat Field at Sunset": 25 real frames a second and a 60 s loop instead of 21 s. `media_qa.py` only knew single repeated frames; it now also finds a clip padded out with them, tested on this file |
| Snowfall soft, flat and grey; on phones only half a barn                                                           | New shot: a pine forest in the snow, sharp, fixed camera. The sound was already wind in a pine forest                                                                                                                                                                                                                               |
| No bright daytime place                                                                                            | New scene: **Mountain lake**, from a 4K source, with small waves and distant birds. Outside now uses it on clear days. One rowing boat is painted out, because it would jump back at every repeat                                                                                                                                   |
| A dark wedge behind the clock at top left; a heavy lower third on phones                                           | The top is shaded over its whole width; the shade under the date on phones is lighter                                                                                                                                                                                                                                               |
| Choosing a position on a phone showed nothing                                                                      | Position moved into Appearance, where the clock stays in sight. The first page of Settings now fits without scrolling                                                                                                                                                                                                               |
| "Outside now" without a location opened a form                                                                     | It follows the hour and says how to add a city                                                                                                                                                                                                                                                                                      |
| A hint lay across the open picker; "Weather" looked crossed out; panels ended mid-row; a stuck spark over the fire | Hints leave when a panel opens; plain text; a fade at the end; filled in from the dark around it                                                                                                                                                                                                                                    |

**Not taken:** dimming a first visit at night at once. It starts in full light on purpose, so the place can be seen first.

## The next two critics (8.6 and 8.2/10): snow you can see, and night

An average of 8.4, no real step up from 8.3. Footage last again, 7.9 and 7.4; everything else 7.8 to 9.1.

| Finding                                                             | Resolution                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Snowfall "barely snows": soft, grey, busy, and pale under the clock | New shot: large flakes past a street lamp at night, 46 s loop. Mirrored so the clock has the dark to itself. Its slow drift (4 px) and change of light are evened out                                                                                      |
| No real night                                                       | Snowfall is one now, and **Moonlit sea** is new: a full moon over breaking waves. Outside now shows it on clear nights. The original is an upright 15 s phone video; `scripts/moon_source.py` steadies it and joins it to its mirror image for a 24 s loop |
| The stuck spark over the fire                                       | Still there: our earlier "fix" never ran, because a second `VIDEO_GRADE` line in the recipe replaced it. Fixed and checked in the finished file                                                                                                            |
| A first night visit stays bright too long                           | Dims after 20 s instead of a minute                                                                                                                                                                                                                        |
| Opening one bright place over another looks pasted on               | The old picture dims ahead of the arch, and the title waits for the edge to pass                                                                                                                                                                           |
| Messages land on titles, the fire and the picker                    | They sit at the top everywhere. Setting the timer no longer sends one: the picker shows it                                                                                                                                                                 |
| Seconds hard to see                                                 | Larger, heavier, brighter                                                                                                                                                                                                                                  |
| Lake murky under the text                                           | A lighter shade                                                                                                                                                                                                                                            |

**Not taken:** removing the weather question (asked for), moving Outside now out of Settings (asked for), a calmer Forest stream (the other critic called it one of the three best), and two added sounds at once.

**Still open:** 1440p or 4K files for large and high-density screens. Mountain lake and Moonlit sea repeat after 22 to 24 s.
