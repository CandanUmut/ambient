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
