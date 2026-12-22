# Platform matrix

This is the manual sign-off matrix for platform/browser combinations this tool is expected to run on in
the field, plus what the automated Playwright suite already covers so sign-off effort isn't duplicated.

## Display requirement (protocol 1.6.0)

Target hardware is a 23.5-inch or larger 16:9 IPS monitor at its native resolution (1920×1080 or more), brightness 100 %, automatic brightness / night-light / dynamic-contrast modes off, viewed from about 35 cm (±3 cm) with fixation centred. The full 54-point 24-2 fits on every such panel with the 5 mm inner margin; a 22-inch panel runs a labelled 46-point reduced field; laptops and tablets are not target hardware for the primary protocol (they run reduced fields and are listed below only for completeness). See `docs/protocol.md` §1 and `docs/operator-guide.md` §1.

## What the automated Playwright matrix covers, and what it cannot

`playwright.config.ts` runs three **browser engines** — Chromium, Firefox, WebKit — against a
`node build` server, in CI on a **Linux** runner (`.github/workflows/ci.yml`, `e2e` job). That gives
real, repeatable coverage of:

- Application logic and routing across all three rendering engines (`tests/e2e/workflow.spec.ts`).
- Offline/sync behaviour under Chromium (`tests/e2e/offline.spec.ts`).
- Randomisation and reliability-rate properties of a simulated test run (`tests/e2e/randomisation.spec.ts`).
- Frame-timing accuracy under one specific, controlled environment (`tests/e2e/timing.spec.ts`,
  headed Chromium only, opt-in via `RUN_TIMING=1`).

It **cannot** stand in for the rows below, because each of the five checks below is either OS-specific
behaviour that Playwright's bundled browser binaries do not fully reproduce, or hardware-dependent
behaviour (real refresh rate, real GPU compositor, real touch digitiser) that a CI runner's virtual
display and software rendering cannot exercise:

- **Fullscreen** and **pointer lock**: the Fullscreen API and Pointer Lock API are gated by
  browser-vendor and OS-specific permission prompts and window-manager behaviour that differ between a
  real desktop session and a CI runner's virtual display (and are unavailable at all in some mobile
  contexts — see the matrix).
- **Refresh-rate measurement** (`src/lib/canvas/timing.ts`) depends on the real display's actual
  vertical refresh rate and the OS/GPU compositor's `requestAnimationFrame` scheduling, neither of which
  a headless or software-rendered CI browser reproduces meaningfully.
- **IndexedDB persistence**, in particular **Safari's 7-day inactivity eviction** of all site data
  (including IndexedDB) for sites not visited in a rolling 7-day window — a real-Safari, real-macOS/iOS
  policy that Playwright's WebKit build does not necessarily enforce identically, and that cannot be
  verified in a single CI run regardless (it requires a 7-day gap).
- **Audio autoplay** policy (`src/lib/i18n/audio.ts`'s instruction playback, and its `speechSynthesis`
  fallback) varies by real browser + OS combination in ways tied to user-gesture heuristics that differ
  from Playwright's default automation flags.

Every row below therefore needs a person, on the real device, confirming behaviour once per app release
that touches fullscreen, timing, storage, or audio — the sign-off columns are for that.

## Desktop: Windows / macOS / Linux × Chromium / Firefox / WebKit

| Platform | Browser | Fullscreen | Pointer lock | Refresh-rate measurement | IndexedDB persistence | Audio autoplay | Date | Tester | App version |
|---|---|---|---|---|---|---|---|---|---|
| Windows | Chromium (Edge/Chrome) | | | | | | | | |
| Windows | Firefox | | | | | | | | |
| Windows | WebKit | *(no consumer WebKit browser ships on Windows; verify only if a Playwright-WebKit-based kiosk build is ever deployed — otherwise mark N/A)* | | | | | | | |
| macOS | Chromium (Chrome/Edge) | | | | | | | | |
| macOS | Firefox | | | | | | | | |
| macOS | WebKit (Safari) | | | | Confirm 7-day eviction behaviour explicitly (see note below) | | | | |
| Linux | Chromium (Chrome/Edge) | | | | | | | | |
| Linux | Firefox | | | | | | | | |
| Linux | WebKit | *(no mainstream consumer WebKit browser on Linux; N/A unless a specific distro build is targeted)* | | | | | | | |

**Fullscreen / pointer lock notes to check by hand:** whether the Fullscreen API request needs a second
user gesture on first use per browser; whether the OS shows a "press Esc to exit fullscreen" overlay
that could confuse a patient mid-test; whether pointer lock (if used for a mouse-based response device)
is available at all inside a fullscreen canvas on each engine.

**Refresh-rate measurement notes:** confirm the measured Hz matches the panel's actual advertised
refresh rate (60/75/120/144 Hz) within a small tolerance, and that `src/lib/canvas/timing.ts`'s
measurement window is long enough to be stable on the slowest CPU expected in the field.

**IndexedDB / Safari note:** macOS Safari is the only desktop combination where the 7-day inactivity
eviction policy applies. A device that is used daily is never at risk; a device left idle for a week
(e.g. over a holiday) could silently lose cached credentials and unsynced tests. Sign-off should include
an explicit test: leave a test unsynced, do not open the app for 7+ days on that device, confirm whether
Dexie data survived — and if it did not, confirm the operator-guide's "sync before end of shift" guidance
is sufficient mitigation rather than relying on client-side persistence alone.

**Audio autoplay notes:** confirm the first instruction-audio playback of a session (which typically
follows a user gesture — the technician tapping "start") is not blocked, and that the `speechSynthesis`
fallback (and, failing that, on-screen text — `src/lib/i18n/audio.ts`) actually fires when autoplay is
blocked, rather than failing silently.

## Mobile + external display: Android and iPadOS

The operator guide (`docs/operator-guide.md`) specifies **extend, not mirror**, native resolution, for
both platforms — this matrix assumes that configuration, since a mirrored or non-native-resolution
external display invalidates the device-check geometry (`docs/protocol.md` §1.3) regardless of browser.

| Platform | Browser | Fullscreen | Pointer lock | Refresh-rate measurement | IndexedDB persistence | Audio autoplay | Date | Tester | App version |
|---|---|---|---|---|---|---|---|---|---|
| Android + external display | Chromium (Chrome) | | *(N/A — no mouse pointer in the typical touch + external-monitor-as-canvas-only setup unless a Bluetooth mouse is paired; verify keyboard/touch response paths instead)* | | | | | | |
| Android + external display | Firefox for Android | | *(N/A, as above)* | | | | | | |
| Android + external display | WebKit | *(N/A — no standalone WebKit-engine browser ships on Android)* | | | | | | | |
| iPadOS + external display | WebKit (Safari, standalone PWA) | | *(N/A — no pointer-lock-relevant input device in the standard clicker/touch setup)* | | | | | | |
| iPadOS + external display | Chromium (Chrome for iOS) | *(N/A for engine-level differences — all iOS browsers, Chrome included, use WebKit under Apple's App Store policy; if tested, expect identical results to the WebKit row and do not double-count as independent coverage)* | | | | | | | |
| iPadOS + external display | Firefox for iOS | *(N/A, as above — WebKit-backed)* | | | | | | | |

**Additional checks specific to this section:**

- Confirm the app actually renders on the **external display**, not the device's own screen (an
  "extend" configuration can default the fullscreen window to either display depending on OS and prior
  state) — this should be part of every sign-off, not just a one-time check.
- Confirm native resolution is in effect on the external display (no OS-level scaling that would change
  the CSS pixel dimensions reported to `computeGeometry()`, `docs/protocol.md` §1.3) — check the reported
  `cssWidth`/`cssHeight` against the display's known native resolution during device check.
- iPadOS: confirm the PWA runs standalone (added to Home Screen, not a Safari tab — a Safari tab is
  subject to browser-chrome-driven layout changes and address-bar show/hide that a standalone PWA
  avoids), and that a paired Bluetooth clicker registers as a keyboard/pointer response source
  (`ResponseSource`) rather than being silently dropped.
- Android: confirm the on-screen software keyboard (if any input field is focused during device check)
  does not resize the viewport in a way that shifts the canvas's assumed centre point mid-check.
- IndexedDB persistence on Android Chrome and iPadOS Safari: Android Chrome does not apply an
  eviction-by-inactivity policy comparable to Safari's; iPadOS Safari **does** (same 7-day policy as
  macOS Safari, since both are the same WebKit storage stack) — treat the iPadOS row's IndexedDB
  check with the same explicit 7-day test described above for macOS Safari.

## Sign-off

Each row's Date / Tester / App version columns are filled in manually when a person on the actual
device/browser combination confirms the five behaviours for a given release. A blank row means that
combination has not yet been verified for the current app version and should not be assumed to work.
