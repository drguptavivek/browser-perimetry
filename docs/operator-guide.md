# Operator guide

For technicians running the screening test. This is a step-by-step procedure, not a general
introduction — for *why* each step exists (the geometry, luminance, and reliability reasoning behind
it), see `docs/protocol.md`. Every UI reference below names the on-screen `data-testid` so this guide
stays in sync with what is actually in `docs/ARCHITECTURE.md`'s route map.

## 1. Room setup

- **Monitor**: a 23.5-inch or larger 16:9 IPS monitor at its native resolution (1920×1080 or more), with
  the monitor's own **brightness at 100 %**, contrast at its default, and every automatic feature off:
  eco/adaptive brightness, ambient light sensor, night light or blue-light filter (also the operating
  system's), HDR and "dynamic contrast". The test background is a dark grey at 5 % of the panel's white; a
  monitor left at half brightness makes it too dim. Put the monitor model and the brightness setting in the
  display profile's name so the report records them (`display-label`, §3).
- **Lighting**: dim, even ambient light — bright enough to read a chart but well below the display's own
  brightness. No window or lamp reflected in the screen from the patient's seat; lights behind the patient
  off. The device check's reflection step (`ambient-ok`, §3) shows a black screen for exactly this look.
- **Seating**: a stable chair for the patient, positioned so the tested eye sits opposite the centre of
  the screen at its centre height.
- **Distance**: about **35 cm (350 mm)** from the eye to the screen surface, within 3 cm. Check it with a
  35 cm card or tape from the screen to the brow at the start of each eye. A chin rest is helpful but not
  required: a 3 cm error moves the outermost points by up to 2° on a grid spaced 6° apart, which the
  screening margin absorbs (`docs/protocol.md` §1.1). Head *turn* does not change the geometry — only where
  the eye sits.
- **Occluder**: a clean, opaque eye patch or occluder for the eye **not** being tested. Confirm it fully
  blocks vision (no gap at the nasal bridge) before starting — a patient who can see anything with the
  occluded eye may respond to stimuli intended only for the eye under test.
- **Input device**: whatever response device the site uses (keyboard key, on-screen tap, or a paired
  clicker — §6 covers the Bluetooth clicker specifically for iPad) should be within easy reach without
  the patient needing to lean forward, which would change their distance from the screen.

## 2. Patient instructions (before starting)

Explain, in the patient's own language (§7 has the audio scripts), before the demonstration begins:

- They will see small flashes of light on the screen and should press the button every time they see
  one, and **not** press if they are not sure.
- They should try to keep looking at the mark in the centre of the screen at all times, even though the
  lights will appear away from where they are looking — that is expected and correct.
- The test has a practice round first, will pause partway for an optional rest, and will tell them when
  it is finished.
- If they need a genuine break for any reason, they should tell the technician — the test can be paused.

## 3. Device check (`step=check`)

Each step must **pass** before `check-done` is available. What "pass" looks like:

0. **Checklist** (`check-item-1` to `check-item-5`): room light dim and stable; screen clean and free of
   glare; the patient's eye about 35 cm from the screen (within 3 cm) opposite its centre; no light source
   facing the screen; monitor brightness 100 % with automatic modes off (§1).
1. **Display setup**: select a saved display, or calibrate it once with a physical ruler. If using fullscreen, enter fullscreen **before** measuring. Adjust the central line to exactly 15 cm and move all four corner markers to the true visible edge of the panel (the app keeps every spot 5 mm inside them; markers set well inboard can drop the outermost row on a 23.5-inch panel — the coverage preview says so before the run). Save a display name that includes the monitor model and its brightness setting. The app reuses this profile across reloads and application users without a per-test confirmation. Use Change display after switching identical monitors if your browser cannot detect the switch. Resizing or changing zoom requires updated calibration. Place the tested eye about 350 mm from the screen, opposite the visible rectangle centre; the fixation mark is at the centre.
2. **Brightness match** (`gamma-slider`, `gamma-minus`, `gamma-plus`, `gamma-next`): a square of solid
   grey sits in the middle of a field of fine black-and-white stripes. Move the slider until the square
   **disappears into the stripes** — neither lighter nor darker than its surroundings. Judge it from about
   a metre away, or with half-closed eyes, so the stripes blur into an even grey; the − and + buttons (or
   the arrow keys) make fine steps. Confirm, then repeat with a darker stripe pattern. **Pass**: both
   matches are accepted automatically. If the two disagree, the step asks for one repeat; if it fails
   again, check that the display is at full brightness with night-light and "vivid"/"dynamic contrast"
   modes off, then restart the check. If a previous calibration exists for this same screen, the app
   offers to **reuse it** (`gamma-reuse`); accept only if the screen and its settings have not changed
   since — the reuse is recorded on the session check (`gamma_source = reused`).
3. **Dark steps** (`dark-steps-ok`): five grey bars are shown, each slightly brighter than the last, all
   very dark (1 % to 5 % of white — the brightest one is the test background). **Pass**: the technician can
   see all five as visibly distinct steps, not just 3 or 4 blurred together. If two adjacent steps look
   identical, the panel is crushing near-black detail or the room is too bright — check for a display
   "black level" or "gamma" setting, dim the room, or try a different panel.
4. **Viewing angle** (`angle-ok` / `angle-not-ok`): confirm the patient is sitting roughly square to the
   screen with the tested eye opposite its centre. **Pass** (`angle-ok`): patient's face and shoulders are
   parallel to the screen. If the patient cannot be positioned that way (severe neck/spine limitation),
   mark `angle-not-ok` — the test still runs, but every outer-ring point (≥ 21° from centre) is reported at
   reduced confidence rather than being treated as a reliable result (`docs/protocol.md` §5.7).
5. **Reflections** (`ambient-ok`): with the black field showing, look at the screen from the patient's seat.
   **Pass**: no window, lamp or ceiling light is visible reflected in the panel. If one is, move or shade it
   rather than accepting it — the 5 % background is dark enough for a reflection to matter.
6. **`check-done`**: only available once all of the above are resolved (passed, or explicitly accepted
   as `angle-not-ok`).

## 4. Running the test

- Select the eye (`start-test-OD` / `start-test-OS`), confirm near correction and fixation-target size,
  and occlude the fellow eye. Leave the pattern on **24-2 with ten extra central points (standard)**.
- **Demonstration**: a short practice round at a bright, easy contrast (brighter for older patients, since it
  is a check of the task, not of sensitivity). If the patient does not respond
  correctly to enough of the practice flashes, it repeats once automatically, this time close to the centre,
  so that a patient with narrowed vision can still show that they understand; if it fails a second time,
  the test ends and reports **RETEST** — this usually means the instructions were not understood (try
  re-explaining, more slowly, in the patient's preferred language) rather than a field defect
  (`docs/protocol.md` §7c covers a specific, important exception: real hemianopia very often fails this
  practice round too, since half the practice flashes fall in a hemifield the patient cannot see at all —
  do not assume a demo failure rules out serious pathology).
- **Foveal anchor**: a short sequence of central flashes measuring the patient's own baseline. The first
  two flashes are a warm-up that must be seen (a blink there is simply repeated), and if the baseline comes
  out unusually high the sequence runs a second time. No technician action needed beyond watching that the
  patient stays engaged; if the report later says "central sensitivity reduced", the baseline was high on
  both runs (see §8).
- **Blind-spot mapping**: a handful of bright flashes off to one side. Again no technician action needed.
- **Main test**: the bulk of the session (`test-canvas`, `test-start`). This is where pauses and the rest
  offer occur (§5).

## 5. Handling pauses and the rest offer

- **Automatic pauses**: the test itself will pause and replay an instruction if the patient's responses
  suggest they have lost fixation repeatedly, or pressed the button too many times when nothing was
  shown (`docs/protocol.md` §5.10). When this happens, reassure the patient verbally as needed, let the
  replayed audio instruction finish, and let the test resume on its own — do not restart the test. Up to
  3 such pauses are built into the protocol; after that the test runs to the end without pausing. Too many
  presses when nothing was shown give **RETEST**. Repeated loss of fixation gives a warning on the result, not a
  RETEST: check that the patient looked at the centre, and read the outer points with caution.
- **Rest offer**: partway through the main test, the patient is offered a short break. If they take it,
  simply wait — the test resumes automatically when the rest period ends. If they decline, the test
  continues immediately.
- **Technician-initiated pause**: if the patient needs an unplanned break (coughing fit, discomfort),
  use the operator pause control rather than closing the browser tab or navigating away — leaving the
  test mid-session without pausing it correctly risks an incomplete, unscoreable record.

## 6. External-display setup

### Android + external display

- Connect via the device's native display-output method (USB-C/DisplayPort, or wireless casting only if
  it supports a genuine extended-desktop mode — most casting protocols only **mirror**, which is not
  sufficient here).
- Set the external display to **extend**, not **mirror**, the device screen, and move the browser window
  to the external display before starting device check.
- Set the external display to its **native resolution** in the OS display settings — a scaled resolution
  changes the CSS pixel dimensions reported to the geometry calculation (`docs/protocol.md` §1.3) without
  changing the panel's physical size, silently corrupting the px/mm conversion.
- Re-run device check (§3) after connecting the external display; a device-check completed on the
  phone/tablet's own screen does not carry over.

### iPadOS + external display

- Run the app as a **standalone PWA** (added to the Home Screen), not inside a Safari browser tab — a
  Safari tab's address bar and toolbar can show/hide during the test and change the visible viewport
  size mid-session.
- Connect the external display and use **Stage Manager** (or the equivalent external-display mode on
  the iPadOS version in use) to move the standalone app to the external display, at the display's
  **native resolution**.
- Pair the **Bluetooth clicker** in iPadOS Bluetooth settings before starting the app; confirm during
  device check that a test press registers (it should appear as a keyboard-equivalent response).
- As with Android, re-run device check after connecting the external display.
- See `docs/platform-matrix.md` for which of these combinations have been verified and which are still
  pending manual sign-off.

## 7. Patient-facing instruction audio scripts

Every key below corresponds to `patient.<key>` in `src/lib/i18n/{en,hi,mr}.json` and is played through
`src/lib/i18n/audio.ts` (recorded audio first, falling back to text-to-speech, falling back to on-screen
text). **The Hindi and Marathi text below is a working draft only and must be reviewed by a native
clinical speaker before recording or shipping** — it has not been checked by one.

| Key | English |
|---|---|
| `instruction_main` | You will see small flashes of light on the screen. Each time you see a flash, press the button. If you do not see anything, do not press the button. Please keep looking at the centre of the screen the whole time. |
| `demo_intro` | First, we will practice. Press the button every time you see a bright light. |
| `anchor_intro` | Now look at the small mark in the centre. Press the button when you see a light appear right in the middle. |
| `blindspot_intro` | Keep looking at the centre. You may not see every light — that is normal. Press the button only when you actually see one. |
| `main_intro` | Now the real test will begin. Keep looking at the centre mark at all times. Press the button every time you see a flash of light, anywhere on the screen. |
| `rest_offer` | You are halfway through. Would you like to rest for a moment before we continue? |
| `pause_fixation` | Please look at the centre mark and try to keep your eye still. We will continue in a moment. |
| `pause_fp` | Please press the button only when you actually see a light. Do not press if you are not sure. We will continue in a moment. |
| `done` | The test is complete. Thank you. Please keep your eye still until the screen changes. |

**Hindi (हिन्दी) — draft, pending native clinical speaker review:**

| Key | Hindi |
|---|---|
| `instruction_main` | आपको स्क्रीन पर छोटी-छोटी रोशनी की झलकें दिखाई देंगी। जब भी आपको रोशनी दिखे, बटन दबाएँ। यदि कुछ न दिखे, तो बटन न दबाएँ। कृपया पूरे समय स्क्रीन के बीच वाले निशान को देखते रहें। |
| `demo_intro` | पहले हम अभ्यास करेंगे। जब भी आपको तेज़ रोशनी दिखे, बटन दबाएँ। |
| `anchor_intro` | अब बीच में बने छोटे निशान को देखें। जब ठीक बीच में रोशनी दिखे, तो बटन दबाएँ। |
| `blindspot_intro` | बीच के निशान को देखते रहें। हो सकता है आपको हर रोशनी न दिखे — यह सामान्य है। बटन तभी दबाएँ जब आपको सच में रोशनी दिखे। |
| `main_intro` | अब असली जाँच शुरू होगी। हर समय बीच वाले निशान को देखते रहें। स्क्रीन पर कहीं भी रोशनी की झलक दिखे, तो बटन दबाएँ। |
| `rest_offer` | आपकी आधी जाँच पूरी हो गई है। क्या आप आगे बढ़ने से पहले थोड़ा आराम करना चाहेंगे? |
| `pause_fixation` | कृपया बीच वाले निशान को देखें और अपनी आँख को स्थिर रखने की कोशिश करें। हम थोड़ी देर में जारी रखेंगे। |
| `pause_fp` | कृपया बटन तभी दबाएँ जब आपको सच में रोशनी दिखे। यदि पक्का न हो तो न दबाएँ। हम थोड़ी देर में जारी रखेंगे। |
| `done` | जाँच पूरी हो गई है। धन्यवाद। कृपया स्क्रीन बदलने तक अपनी आँख स्थिर रखें। |

**Marathi (मराठी) — draft, pending native clinical speaker review:**

| Key | Marathi |
|---|---|
| `instruction_main` | तुम्हाला स्क्रीनवर लहान लहान प्रकाशाच्या झलका दिसतील. जेव्हा जेव्हा तुम्हाला प्रकाश दिसेल, तेव्हा बटण दाबा. काही न दिसल्यास बटण दाबू नका. कृपया संपूर्ण वेळ स्क्रीनच्या मध्यभागी असलेल्या खुणेकडे पाहत रहा. |
| `demo_intro` | प्रथम आपण सराव करू. जेव्हा तुम्हाला तेजस्वी प्रकाश दिसेल तेव्हा बटण दाबा. |
| `anchor_intro` | आता मध्यभागी असलेल्या लहान खुणेकडे पहा. अगदी मध्यभागी प्रकाश दिसल्यावर बटण दाबा. |
| `blindspot_intro` | मध्यभागाच्या खुणेकडे पाहत रहा. तुम्हाला प्रत्येक प्रकाश दिसणार नाही — हे सामान्य आहे. प्रकाश खरोखर दिसला तरच बटण दाबा. |
| `main_intro` | आता खरी तपासणी सुरू होईल. नेहमी मध्यभागाच्या खुणेकडे पाहत रहा. स्क्रीनवर कुठेही प्रकाशाची झलक दिसली की बटण दाबा. |
| `rest_offer` | तुमची अर्धी तपासणी पूर्ण झाली आहे. पुढे जाण्यापूर्वी तुम्हाला थोडी विश्रांती घ्यायची आहे का? |
| `pause_fixation` | कृपया मध्यभागाच्या खुणेकडे पहा आणि डोळा स्थिर ठेवण्याचा प्रयत्न करा. आपण थोड्याच वेळात पुढे सुरू करू. |
| `pause_fp` | कृपया प्रकाश खरोखर दिसला तरच बटण दाबा. खात्री नसल्यास दाबू नका. आपण थोड्याच वेळात पुढे सुरू करू. |
| `done` | तपासणी पूर्ण झाली आहे. धन्यवाद. स्क्रीन बदलेपर्यंत कृपया डोळा स्थिर ठेवा. |

## 8. Reading the result

- `result-tier` shows one of four values. Read it together with its action sentence
  (`docs/protocol.md` §5.9):

  | Tier | Action |
  |---|---|
  | RED | Refer within 2 weeks |
  | AMBER | Routine referral |
  | GREEN | No field-based priority |
  | RETEST | Repeat test |

- A **RETEST** is not a diagnosis of anything — it means the test itself did not produce a trustworthy
  result (failed demonstration, or a reliability threshold breached, `docs/protocol.md` §5.10 and §7b).
  Explain to the patient that the test needs to be repeated, and try to identify and fix the likely cause
  (instructions unclear, patient fatigued, positioning drifted) before repeating.
- The map draws every point at one size; the fill carries the meaning: open circle = seen at its
  screening level, half-filled = seen only at the screen's maximum, filled square = not seen, hollow
  dashed = low confidence, grey = not counted (next to the blind spot). The dashed ellipse is the expected
  blind spot. `result-map-mode` switches to the numeric view, which shows the delivered contrast level and response category at each point.
- The sentence under the map (`result-interpretation`) names the pattern in visual-field terms, for
  example "superior arcuate defect" or "nasal step". It describes the map and is never a diagnosis. Copy
  it onto the referral together with the tier.
- The summary shows the counts of normal, relative, absolute and untested points and a **provisional unitless weighted defect score**. This is a research heuristic, not a measured threshold, SAP mean deviation, or a proven bound on loss. A test that
  clamped many points to the screen's maximum carries a `range_limited` warning; treat it as a caveat on
  the report, not as a reason to ignore it.
- **"Central sensitivity reduced"** (anchor high on both runs): the patient needed an unusually bright
  central spot, so most of the field was screened near the screen's maximum brightness. A GREEN with this
  note means only that dense loss was not found — moderate loss is not excluded. Note it on the referral
  or repeat with near correction checked; a persistent high anchor is itself a finding (media opacity,
  poor near correction, or central loss).
- `result-next-eye` starts the fellow eye's test; `result-finish` ends the session for this patient.

## 9. Syncing

- `sync-now` pushes any completed but not-yet-synced tests to the server. Sync automatically retries
  in the background when connectivity returns, but a technician should trigger `sync-now` explicitly at
  the end of each patient and at the end of each shift, and confirm `unsynced-count` returns to 0 (or as
  close to 0 as current connectivity allows) before closing the device.
- **The device blocks starting a new patient once more than 20 tests are unsynced** — this is a
  deliberate limit, not a bug, to stop a device from silently accumulating an unbounded backlog of
  at-risk local-only data. If blocked, connect to the network and run `sync-now` before continuing; do
  not work around it by clearing local data, which would permanently lose the unsynced tests.
- A successful sync is idempotent — re-running `sync-now` (including automatically, on reconnect) never
  duplicates a test already accepted by the server.

## If the demonstration fails

The patient gets two attempts at the demonstration. If both fail, the main test does not run. Instead the
app runs a short **gross field check** (about 70 seconds): twelve large, very bright spots, each shown twice.
Nothing changes for you: keep the patient at the same distance and looking at the diamond.

The result screen then shows one of three messages:

- **Severe loss suspected** (tier RED): a whole region of the field was not seen while the opposite region was.
  Refer within 2 weeks and note "demonstration not completed" on the referral.
- **Large spots were seen** (tier RETEST): the patient can see the spots but did not manage the demonstration.
  Re-explain the task in the patient's language, then repeat the demonstration once the same day.
- **No usable pattern** (tier RETEST): the patient pressed at random, or not at all. Repeat the demonstration
  once the same day. If it fails again, treat as possible severe loss and refer for formal perimetry rather
  than repeating further.

Do not repeat a failed demonstration more than once on the same day.

The result screen still shows a map after a failed demonstration: the twelve large spots of the gross field
check are drawn in blue, open circle = seen, filled square = not seen, over the untested grid, and the
sentence under the map says which region was missed (for example "the whole temporal half of the field was
not seen"). Put that sentence on the referral.

## Full screen

Pressing **Start** asks the browser for full screen and locks the pointer. This only works from a normal
browser window (Chrome, Edge, Firefox, Safari on macOS); browsers embedded in other applications, and Safari
on iPad outside the installed app, may refuse. If the request is refused the test shows a message with
**Retry** and **Continue without full screen**. Use a calibrated windowed viewport when fullscreen is unavailable; keep browser controls clear of the calibrated bounds. On iPad, install the app to the home screen first; it then runs full screen on its own.

If the calibrated viewport, zoom, DPR or detected display changes during acquisition, the run stops as unresolved. The interrupted stimulus is discarded rather than counted as a miss. Restore/update the display setup before a new attempt. A calibrated windowed viewport is allowed; its actual reduced coverage is labelled. Starting a test does not request a different viewport mode.
