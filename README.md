# Hearth

A quiet window onto real places: a calm ambient "living wallpaper" for tablets and laptops,
with filmed scenes, recorded sound, and a clock and the weather if you want them. Open it, tap
once, and leave it running.

**Live:** https://candanumut.github.io/ambient/

![Hearth – fireplace scene on a laptop](docs/screenshots/fireplace-laptop-1440.jpg)

- **Scenes:** Fireside · Rain on glass · Ocean at dusk · Forest stream · Mountain lake ·
  Evening field · Snowfall · Moonlit sea.
  Seamless video loops with their real sound, looping gaplessly. No music.
- **Outside now:** let the real sky choose the place. Rain outside is rain on the glass, snow is
  snowfall, a clear day is the mountain lake, sunset is the evening field, a clear night is the moonlit
  sea, and on other nights the fire is lit. It uses the current weather and the
  sun's own times where you are (or just the hour, if you'd rather not say where that is). It is in
  the scene picker and in Settings.
- **Make the moment yours, in one place:** open the picker, choose a scene, add a second sound
  under it (rain on the fire, waves under the snow) at its own level, and set when it all fades out.
- **A sleep timer that burns down:** a small flame in the bar shows how long is left. In the last ten
  minutes the light and the sound sink slowly, then go out. The place then closes back into its arch, and any tap opens it again.
- **A clock that speaks:** "Tuesday evening, December 22. Light snow, −2°." Show the clock, the
  date and the weather, or any mix, down to the picture alone. Four typefaces, six colours or your own, three
  weights and sizes, 12h/24h, seconds, and a slowly breathing colon.
- **Follows the day:** the text warms in the evening and cools at dawn, and the picture dims late at
  night. A still-picture option suits those who prefer less motion.
- **Share a moment:** the address holds it (unless Outside now is choosing). `…/ambient/#fireplace+rain` opens the fire with
  rain; copy the address to send what you are hearing.
- **Gentle on screens:** burn-in protection moves the text a few pixels every 5 minutes, and a
  soft shade keeps it readable on bright scenes.
- **Made to run for hours:** hardware-decoded H.264, no per-frame JavaScript, no WebGL, and the
  screen is kept awake (Wake Lock). The video pauses when hidden and resumes smoothly.
- **Works offline** after the first visit. Each scene you play is cached.
- **Private:** no accounts, ads, tracking or analytics. A location, if you give one, is rounded to
  about a kilometre and only sent to Open-Meteo for the weather.

## Using it

| Action                   | How                                                                                                  |
| ------------------------ | ---------------------------------------------------------------------------------------------------- |
| Start                    | Tap anywhere: it keeps the screen awake, and fades the sound in if sound is on                       |
| Show the controls        | Tap, move the mouse or press a key. They fade away after 4 s, or tap the picture again               |
| Change scene             | Scenes button, swipe left/right on a touch screen, or **← →** and **1–9** on a laptop                |
| Add a sound, sleep timer | Under the scenes, behind the Scenes button                                                           |
| Pause                    | Pause button, **P** or **Space**: picture and sound both rest until you press it again               |
| Sound on/off and volume  | Speaker button and its slider, or **S**                                                              |
| Full screen              | Its button in the bar, or **F**. It never happens by itself                                          |
| Settings                 | Sliders button: what's on screen, position, dim, then Appearance, Weather, Picture and About         |
| Picture only             | Turn off Clock, Date and Weather in Settings, press **H** on a laptop, or press and hold the picture |
| Close a panel            | Tap outside it, pull the sheet down, or **Esc**                                                      |

On a laptop the sound carries on when you switch to another tab or window; the speaker icon on the
browser tab mutes it. On tablets and phones Hearth pauses when you leave it.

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
   ≥ 1080p and shot on a tripod, and sound that is ≥ 1 minute with no voices or music. Both
   need a license that allows free use and redistribution, such as CC0, CC BY, or the Pexels, Pixabay or Mixkit licenses.
2. Create `scripts/recipes/<scene-id>.env`, copying an existing one. Set the source files, the
   start offsets and the loop and crossfade lengths, plus an optional grade or crop, or a second
   recording to mix under the first (`AUDIO_LAYER_SRC`, see `snow.env`).
3. Run `bash scripts/process-media.sh <scene-id>`. It writes `public/media/<scene-id>/` with the
   1080p and 720p videos, the poster, and AAC and Opus audio, and prints the loop values.
4. Run `python -I scripts/media_qa.py <scene-id>`. It checks the loop seams, damaged or
   repeated frames, loudness and size budgets.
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
