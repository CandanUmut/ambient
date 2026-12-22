# Hearth

A quiet window onto real places: a calm ambient "living wallpaper" for tablets and laptops,
with filmed scenes, recorded sound, and a clock and the weather if you want them. Open it, tap
once, and leave it running.

**Live:** https://candanumut.github.io/ambient/

![Hearth – fireplace scene on a laptop](docs/screenshots/fireplace-laptop-1440.jpg)

- **Scenes:** Fireside · Rain on glass · Ocean at dusk · Forest stream · Open sky · Snowfall. Seamless video loops with matching
  ambient sound that loops gaplessly (Snowfall, nearly silent in life, has quiet piano instead).
- **Simple by default, yours if you want:** show the clock, the date and the weather, or any mix,
  down to the picture alone. Choose from four typefaces (Modern, Serif, Geometric, Mono), six colours or
  your own, three weights and three sizes, 12h/24h, seconds, and a slowly breathing colon.
- **Weather:** the current temperature and conditions in a corner, from Open-Meteo. It asks for
  your location once, or you can pick a city instead.
- **Sound to taste:** blend a second sound under the scene's own (rain on the fire, wind over
  the sea), with its own level.
- **Follows the day:** the text warms in the evening and cools at dawn, and the picture dims late at
  night. A sleep timer fades sound and light, and a still-picture option suits those who prefer
  less motion.
- **Gentle on screens:** burn-in protection moves the text a few pixels every 5 minutes, and a
  soft shade keeps it readable on bright scenes.
- **Made to run for hours:** hardware-decoded H.264, no per-frame JavaScript, no WebGL, and the
  screen is kept awake (Wake Lock). It pauses when hidden and resumes smoothly.
- **Works offline** after the first visit. Each scene you play is cached.
- **Private:** no accounts, ads, tracking or analytics.

## Using it

| Action                  | How                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| Start                   | Tap anywhere: it goes full screen, keeps the screen awake, and fades the sound in if sound is on |
| Show the controls       | Tap, move the mouse or press a key. They fade away after 4 s                                     |
| Change scene            | Scenes button, swipe left/right on a tablet, or keys **1–9** on a laptop                         |
| Sound on/off and volume | Speaker button and its slider, or **S**                                                          |
| Full screen             | Corner button, or **F**                                                                          |
| Settings                | Sliders button: what's on screen, position, dim, then Appearance, Weather, Playback and About    |
| Picture only            | Turn off Clock, Date and Weather in Settings, or press **H** on a laptop                         |
| Close a panel           | Tap outside it, or **Esc**                                                                       |

Sound is off on the very first visit; after that, Hearth remembers your choice, your volume,
the last scene and all settings.

### Install on an Android tablet

1. Open the live link in **Chrome**.
2. Tap **⋮** (top right) and choose **Add to Home screen**, then **Install**.
3. Launch Hearth from the home screen. It opens full screen like an app and works offline for
   scenes you have already watched.

Tip: in Android settings, **Display → Screen timeout** can stay as it is. Hearth keeps the
screen on while it is open. For an always-on bedside or desk display, plug the tablet in.

## Development

Requirements: Node 20+, ffmpeg 6+ (for media), Python 3 with numpy (for media QA), and Google
Chrome (or Microsoft Edge on Windows) for the end-to-end tests.

```bash
npm install
npm run dev            # local dev server
npm run build          # typecheck + production build + size budgets
npm run preview:host   # serve the build on your network (open it on the tablet)
npm run lint           # ESLint + Prettier
npm test               # unit tests (Vitest)
npm run test:e2e       # end-to-end tests (Playwright)
npm run screenshots    # docs/screenshots/*
npm run lhci           # Lighthouse CI
```

Pushing to `main` runs every check, then builds with the `/ambient/` base path and deploys to
GitHub Pages (`.github/workflows/ci.yml`). Pull requests run the same checks.

## Adding a scene

1. Put the raw video and sound in `assets-raw/<scene-id>/` (git-ignored). Use footage that is
   ≥ 1080p and shot on a tripod, and sound that is ≥ 1 minute with no voices or music (Snowfall's quiet
   piano is the one exception). Both need a
   license that allows free use and redistribution, such as CC0, CC BY, or the Pexels or Mixkit licenses.
2. Create `scripts/recipes/<scene-id>.env`, copying an existing one. Set the source files, the
   start offsets and the loop and crossfade lengths, plus an optional grade or crop, or a second
   clip filmed against black to layer over the picture (`VIDEO_LAYER_SRC`, see `snow.env`).
3. Run `bash scripts/process-media.sh <scene-id>`. It writes `public/media/<scene-id>/` with the
   1080p and 720p videos, the poster, and AAC and Opus audio, and prints the loop values.
4. Run `python -I scripts/media_qa.py <scene-id>`. It checks the loop seams, loudness and size budgets.
5. Add one entry to `src/scenes.json` with the id, name, accent color, files, loop values from
   step 3, and credits. The scene shows up in the picker, the keyboard shortcuts and the About page.

`docs/PLAN.md` explains how the loops are built: each file carries a short "handle" of its own
loop, so the player can switch between two copies without a visible or audible seam.

## Credits

Every video and sound is listed with its author, source and license in [CREDITS.md](CREDITS.md)
and in the app under **Settings → About Hearth**. Typefaces: Inter, Fraunces, Jost and Geist
Mono (all SIL Open Font License 1.1). Weather data by [Open-Meteo.com](https://open-meteo.com/)
(CC BY 4.0).

Code: MIT. The media files are **not** covered by the MIT license; see the media license note in
[CREDITS.md](CREDITS.md).
