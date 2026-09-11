# Clinical protocol (as implemented)

This document describes the suprathreshold 24-2 screening protocol exactly as it is coded in
`src/lib/psychophysics/`, with every constant traced to its source file. It is not a specification
written ahead of the code; it is a description of the code, so that a reviewer can check the two
against each other. Where the starting constants have known, verified consequences for accuracy,
they are stated plainly in [Known consequences](#known-consequences-of-the-starting-constants) rather
than left implicit.

**What this tool is.** A browser-based suprathreshold screening test for glaucomatous and other
visual-field loss, intended to flag patients for referral to formal (Humphrey/Octopus) perimetry. It
is a triage instrument, not a diagnostic one: it reports a coarse tier (RED / AMBER / GREEN / RETEST)
and an action sentence, not thresholds in dB.

Every constant referenced below lives in a versioned JSON file under `src/lib/config/`:
`protocol.json`, `hill_of_vision.json`, `grid_24-2.json` (`sector_map.json` is versioned separately;
see [Config versioning](#config-versioning)). Numbers in this document were read from those files and
from the algorithm source on 2026-09-10, and the harness numbers in the final section were produced by
running `npx vitest run src/lib/psychophysics/simulation` and a throwaway `tsx` script against the
current `DEFAULT_CONFIG`.

## 1. Geometry (`src/lib/psychophysics/geometry.ts`, `grid.ts`)

### 1.1 Viewing distance

Fixed at **380 mm (38 cm)** (`protocol.viewing_distance_mm`). This is short for a perimeter (a Goldmann
bowl is typically 300 mm radius; an HFA uses a 330 mm test distance with a lens) but appropriate for a
laptop/monitor screen: at 380 mm a 24" 16:9 panel subtends roughly the ±27°/±21° field the 24-2 grid
needs (see 1.4) without requiring an unusually large or distant display.

### 1.2 Angle-to-screen conversion: `d·tan(θ)` per axis, independently

A visual-field position is stored as `(xDeg, yDeg)` in the OD frame, `+x` temporal, `+y` superior.
Conversion to millimetres from the fixation point is **per axis**, not radial:

```
mm_x = d · tan(xDeg),  mm_y = d · tan(yDeg)     (d = 380 mm)
```

`geometry.ts:degToPx` computes `x` and `y` independently and does not correct for the fact that a point
at `(10°, 10°)` is actually `~14.1°` from fixation along the diagonal — it is rendered at
`d·tan(10°)` horizontally and `d·tan(10°)` vertically, not `d·tan(14.1°)` along the radius
(`geometry.test.ts` asserts this explicitly). This is the standard flat-screen tangent-plane
approximation (see `docs/prior-art.md`, tangent-screen perimetry): it is exact on the horizontal and
vertical meridians and increasingly conservative (stimuli slightly closer to fixation than their true
angular eccentricity) off-axis, up to the grid's most eccentric points.

### 1.3 Pixels per millimetre, from the physical diagonal

The operator enters the panel's physical diagonal in inches during device check (`check-diagonal`).
Pixel density is derived from that diagonal and the **reported CSS pixel dimensions**, never assumed:

```
diag_mm   = diagonal_in × 25.4
diag_px   = hypot(cssWidth, cssHeight)
px_per_mm = diag_px / diag_mm
width_mm  = cssWidth / px_per_mm
height_mm = cssHeight / px_per_mm
```

This makes geometry independent of OS display scaling: a display reporting fewer CSS pixels at the same
physical size (e.g. a 1.5× OS scale factor) yields proportionally fewer `px_per_mm`, and the computed
physical width is unchanged (`geometry.test.ts`, "derives px/mm from the physical diagonal, not from
reported pixels").

Worked example, 23.8" 1920×1080: `diag_mm = 604.5`, `diag_px = 2202.9`, `px_per_mm = 3.644`,
`width_mm = 526.9`, `height_mm = 296.4`.

### 1.4 The 24-2 grid and point-ID scheme

`src/lib/config/grid_24-2.json` (`version 1.0.0`) defines **54 points** on a 6° lattice offset 3° from
the horizontal and vertical meridians (rows/columns at ±3°, ±9°, ±15°, ±21°), plus two additional nasal
points at ±27° on the ±3° rows — the standard Humphrey/Octopus 24-2 pattern. Row point counts:
21°-row 4, 15°-row 6, 9°-row 8, 3°-row 9 (includes the ±27° pair) per hemifield-pair, mirrored top and
bottom, totalling 54.

**Frame and point-ID scheme:** coordinates are stored once, **in the OD (right eye) frame**, `+x`
temporal (screen right for OD), `+y` superior. Point IDs are `P01`…`P54`, assigned anatomically — the
same ID names the same anatomical location in both eyes. For OS, `eyeX()` mirrors `x → -x` so that,
e.g., `P19` (nasal, OD `x = -27`) renders at `x = -27` on an OD test and `x = +27` on an OS test — nasal
in both eyes, because "nasal" flips screen side between eyes but "P19" does not (`geometry.test.ts`,
"mirrors x between eyes: the same point id lands on opposite sides").

`quadrantOf(x,y)` classifies each point into `UL`/`UR`/`LL`/`LR`; `hemifieldOf(y)` into `upper`/`lower`
(`y > 0` is upper). `neighbourIds()` treats two points as 8-connected neighbours when both `|Δx|` and
`|Δy|` are within the 6° lattice spacing — i.e. the usual chessboard/king-move adjacency on the lattice,
including diagonals.

### 1.5 Screen-fit rule

`fitGridToScreen()` **drops** (never rescales) any grid point whose position plus a stimulus-radius
margin (`stimulus_diameter_deg / 2 = 0.215°`) does not fit inside the panel's maximum half-angle on
either axis:

```
maxHalfAngleX = atan((width_mm/2) / d),   maxHalfAngleY = atan((height_mm/2) / d)
fits          = |xDeg| + 0.215 ≤ maxHalfAngleX  AND  |yDeg| + 0.215 ≤ maxHalfAngleY
```

If any point is dropped the grid variant is `24-2-reduced` and the test proceeds on the remaining
points (`omittedPoints` is recorded on the result); the tool never rescales a point's screen position to
force it onscreen, because that would silently move the stimulus off its true angular position.

Worked numbers, 16:9 panels at 1920×1080, 380 mm viewing distance (`geometry.test.ts`,
"screen-fit rule"):

| Diagonal | width\_mm | height\_mm | maxHalfAngleX | maxHalfAngleY | Grid variant | Omitted |
|---|---|---|---|---|---|---|
| 22" | 487.0 | 274.0 | 32.65° | 19.82° | `24-2-reduced` | **8** (the four points at `y = +21` and four at `y = -21`) |
| 23.8" | 526.9 | 296.4 | 34.73° | 21.30° | `24-2` | 0 |
| 24" | 531.3 | 298.9 | 34.96° | 21.47° | `24-2` | 0 |
| 27" | 597.7 | 336.2 | 38.18° | 23.86° | `24-2` | 0 |

A 22" 16:9 panel's half-height (19.82°) is less than the 21° row's outer edge (21° + 0.215° margin =
21.215°), so the 8 points on the `y = ±21°` rows do not fit and are dropped — the reduced grid always
loses exactly the top and bottom rows, never a partial row, because the panel is symmetric about
fixation. A 23.8"+ panel clears 21.30°+ of half-height and keeps the full grid; horizontally, even a 22"
panel clears the ±27° nasal points (32.65° > 27.215°) because 16:9 is wide relative to its height. A
22" **16:10** panel (1680×1050) keeps the full grid, because the extra vertical pixels raise the
half-height past 21.215° despite the smaller diagonal.

## 2. Luminance model (`src/lib/psychophysics/luminance.ts`)

### 2.1 Background and contrast definition

The background is rendered at **10 % of maximum panel white** (`background_fraction = 0.10`, a linear
fraction of the display's full output, not a code value). Stimulus contrast is **Weber contrast**:

```
C = ΔL / L_bg          stimulus_linear = min(1, L_bg · (1 + C))
```

At `C = 0`, `stimulus_linear = L_bg` (invisible, same as background). The panel saturates at
`stimulus_linear = 1` (full white), which bounds the largest producible contrast:

```
C_max = 1 / L_bg - 1 = 1/0.10 - 1 = 9
```

`c_max_device = 9` in `protocol.json` is this exact value for the 10 % background, not an independently
chosen number (`luminance.test.ts` asserts `cMaxForBackground(0.1) ≈ 9`). Weber contrast (rather than
Michelson contrast, used for periodic gratings) is the standard measure for a small increment stimulus
on a uniform field and matches Goldmann/HFA stimulus-on-background convention (see `docs/prior-art.md`).

The device's usable dynamic range in log units — the number of log10 units between the smallest
contrast the protocol will ever request (`c_min = 0.1`) and the largest the panel can show (`C_max = 9`)
— is `log10(9/0.1) = log10(90) ≈ 1.954`. This number recurs throughout
[Known consequences](#known-consequences-of-the-starting-constants) because it is the entire budget the
hill-of-vision model has to spend across 27° of eccentricity.

### 2.2 Gamma from a two-point brightness match

Consumer panels are not linear in their 8-bit drive value; a per-session gamma estimate linearises them.
The technician matches a solid grey patch, by eye, to two fine-stripe (dithered) patterns whose spatial
average is a known **linear** fraction: 50 % and 25 %. If the panel's transfer function is
`shown = v^γ` for encoded drive `v ∈ (0,1)`, then matching `v^γ = target` gives:

```
γ = ln(target) / ln(v)          (gammaFromMatch — the code computes this as ln, equivalently log)
```

Two independent estimates (`gamma1` from the 50 % match, `gamma2` from the 25 % match) are averaged into
`gammaUsed`. The estimate is rejected if either value falls outside **[1.6, 2.8]** (`GAMMA_MIN`/`GAMMA_MAX`
— consumer LCD/OLED panels are almost always in the 1.8–2.4 region; 1.6–2.8 is a wide but bounded sanity
band) or if the two estimates **disagree by more than 0.3** log-gamma units (`GAMMA_MAX_DISAGREEMENT` —
large disagreement between the two patches usually means the technician mismatched a patch, not that the
panel has an unusual gamma curve). A rejected estimate blocks device check (`gamma-slider`/`gamma-next`
must be redone).

### 2.3 Dark-step chart

After the gamma match, the technician confirms five encoded grey levels (linear fractions 2 %, 4 %, 6 %,
8 %, 10 %, all at or below the 10 % background) render as five **visually distinct** steps
(`dark-steps-ok`, `luminance.test.ts` "dark steps 2..10 % are distinct 8-bit values at gamma 2.2"). This
catches panels whose black-level lift, local-dimming, or aggressive contrast enhancement crushes the
near-black range the background itself sits in — a fault that would not show up in the gamma match
(which uses two much higher-luminance patches) but would silently reduce the effective Weber contrast of
every stimulus in the test.

## 3. Fixation target

`protocol.json.fixation_target`: a `small` (1.0°) and `large` (3.0°) variant, a central `dot` (0.2°), and
a fixed colour (`linear_rgb = [0.28, 0.16, 0.03]`, an amber/brown chosen to be visually distinct from the
grey background and white stimuli). `domain.ts` records which variant was used per test
(`FixationTarget = 'standard' | 'large'`) so the operator can offer the large target to patients with
reduced central acuity. The foveal anchor stimulus (§5.2) is presented in the centre gap of this target
(`phases/anchor.ts`). Rendering the target itself — the diamond outline, the gap, the dot — is the
canvas layer's responsibility (`src/lib/canvas/render.ts`); the psychophysics engine only carries the
geometry constants and records which variant was selected.

## 4. Session workflow

The wizard route `/test/[patientId]?step=…` and the headless `TestRunner` agree on this sequence
(`src/lib/psychophysics/runner.ts`, phase enum `demo → anchor → blindspot → main → done`):

**4.1 Eye and setup selection.** Operator confirms which eye (`start-test-OD`/`start-test-OS`), near
correction, and fixation-target size before the canvas opens.

**4.2 Device check** (`step=check`; `session_check` table). Panel diagonal entry (`check-diagonal`),
two-point gamma match (§2.2, `gamma-slider`/`gamma-next`), dark-step confirmation (§2.3,
`dark-steps-ok`), viewing-angle check (`angle-ok`/`angle-not-ok` — the patient must be square to the
screen, since §1.2's `d·tan(θ)` conversion assumes normal incidence), ambient-light check
(`ambient-ok`), then `check-done`. A failed angle check does not block the test; instead `angleOk=false`
is threaded through to classification (§5.7).

**4.3 Demonstration** (`step=demo`; `DemoPhase`). Five high-contrast (`demo.contrast = 4`, fixed, not
age/eccentricity-corrected) presentations at mid-periphery (`eccentricity_min/max_deg = 9–16`), one
point drawn per quadrant where the pool allows it so a single quadrant's field defect cannot by itself
fail the demonstration. **≥ 4 of 5 correct** (`min_correct = 4`) passes; one retry is allowed
(`max_attempts = 2`); failing both attempts sets `abortReason = 'demo_failed'`, which forces
`tier = RETEST` unconditionally (§5.9) and skips every remaining phase — no anchor, no field data is
collected. See [Known consequences](#known-consequences-of-the-starting-constants)(c) for how often this
gate fires on real pathology.

**4.4 Foveal anchor** (`step=anchor`; `AnchorPhase`, `staircase.ts`). A classic 1-down/1-up staircase in
the centre gap of the fixation target measures the true foveal threshold `C_f` (§5.2 for its role).
Detailed in §5.3.

**4.5 Blind-spot mapping** (`step=blindspot`; `BlindSpotPhase`). C_max probes locate the physiological
blind spot, used afterwards as the fixation-check location (§5.6). Detailed in §5.4.

**4.6 Main screening test** (`step=main`; `MainPhase`). Every grid point tested once at its
age-and-eccentricity-corrected screening level, missed points re-tested, reliability trials interleaved
throughout, with pause interventions and one rest offer. Detailed in §5.5–§5.8.

**4.7 Result** (`step=result`). `runner.result()` computes the final `TestResult` — point
classifications, clusters, reliability, tier — from the raw presentation log via `computeResult()`, the
same pure function the server's reprocessing endpoint calls later (`POST /api/reprocess`, see
`docs/validation-plan.md`). The result screen shows the tier and action sentence
(`result-tier`); the operator can start the fellow eye (`result-next-eye`) or finish
(`result-finish`).

## 5. Algorithms

### 5.1 Hill of vision (`hill_of_vision.json`, `screening.ts:hillSlope`/`hillDelta`)

Expected sensitivity loss with eccentricity is modelled as a straight line in log-contrast:

```
Δ(e) = slope(age) · e
slope(age) = 0.06 + 0.005 · max(0, floor((age - 50) / 10))      [log10 units / degree]
```

Base slope **0.06 log/deg** applies at any age ≤ 50 (`hillSlope(30) = hillSlope(55) = 0.06`
— the breakpoint is at exactly 50, so ages up to and including 50 get the base slope). Above 50, the
slope increases **0.005 per completed decade** (`hillSlope(60) = 0.065`, `hillSlope(75) = 0.07`): a
technician-entered age of, say, 61 gives the same slope as 60 (one completed decade), because
`floor((61-50)/10) = 1`, not a fractional decade. This is a straight-line approximation to the age- and
eccentricity-related normal decline documented in the Armaly–Drance / HFA screening literature (age-
corrected normal limits) and in Heijl's normative hill-of-vision studies — deliberately the simplest
model that could be shipped, and explicitly named in its own source file as a placeholder: `hill_of_vision.json`'s
`source` field reads *"starting model from development prompt; to be replaced by site-derived normative
data"*. Its practical consequences are quantified in §7(a).

### 5.2 Screening level (`screening.ts:screeningContrast`)

```
log10(C_screen) = log10(C_f) + Δ(e) + margin_log        margin_log = 0.6
C_screen = clamp(10^that, [C_min = 0.1, C_max_device = 9])
```

`C_f` is the patient's own measured foveal threshold (§5.3), not a population constant — the hill model
only predicts the *shape* of the fall-off from that individual anchor. The **+0.6 log unit margin**
(a factor of ~4×) is what makes this a *suprathreshold* screening test rather than a threshold test: a
point is screened at roughly 4× the contrast the hill model predicts is needed, so a truly normal point
is expected to be seen comfortably, and a miss is a stronger signal of loss than a threshold-level miss
would be. Two-zone/three-zone suprathreshold screening at a fixed offset above an age-corrected
expected threshold is the classic Armaly–Drance-derived HFA screening-strategy design (`docs/prior-art.md`).

Both clamps are load-bearing: the low clamp (`C_min = 0.1`) stops the screening level from requesting a
contrast lower than the device's own measurement floor (the anchor staircase's own floor, §5.3); the
high clamp (`C_max_device = 9`) is the panel's physical ceiling (§2.1) — a "raw" (unclamped) level above
9 simply cannot be shown, and the point is instead screened at the device maximum.

**`range_limited`**: if **≥ 11** points (`screening.range_limited_min_clamped_points = 11`) have their
*raw* (pre-clamp) screening level above `C_max_device`, the whole test is flagged `range_limited = true`
on the result. This is a report-only flag — it is **not** consulted by tier assignment (§5.9) — that
tells whoever reads the result "a meaningful fraction of this test's points were screened at the
device's ceiling rather than at their intended suprathreshold level, so misses there carry less
information than misses elsewhere." §7(a) and §7(d) show how often, and why, this fires in practice.

### 5.3 Foveal anchor staircase (`staircase.ts`)

Classic 1-down/1-up (Cornsweet-style) staircase, run once per eye in the fixation-target gap:

- Start at `C = 2.0` (`start_contrast`).
- **Descend** in **0.3 log-unit** steps (`step_down_log`) after every "seen" response, until the first
  miss — that miss is reversal 1, and direction flips to ascending.
- **Ascend** in **0.15 log-unit** steps (`step_up_log`, half the descent step — standard staircase
  practice for asymmetric coarse/fine search) after every miss, until the point is seen again — that hit
  is reversal 2, and the staircase stops (`reversals = 2`).
- `C_f = 10^(mean of the log-contrasts at the two reversals)`.
- Both the descent and ascent are clamped to `[C_min, C_max_device]` on every step.
- **Terminates without 2 reversals within `max_presentations = 14`** → `status = 'unreliable'`,
  `C_f = fallback_c_f = 0.25` (a generic starting value used only when the anchor itself could not be
  measured — the test still proceeds on the rest of the field, but every screening level derived from
  it is now based on an assumed rather than measured foveal threshold).
- **Seen while already at the staircase's minimum (`C_min`)** → `status = 'floor'` immediately (no
  further descent is possible), `C_f = C_min` — the observer is *at least* that sensitive; the true
  threshold could be lower still but the device cannot probe below `C_min`.
- A converged `C_f > high_threshold_contrast = 1.5` → `status = 'high'` (reported, not itself a failure
  condition) — flags an anchor that needed unusually high contrast, which may indicate media opacity,
  poor near correction, or genuine central loss worth noting alongside the field result.

### 5.4 Blind-spot mapping (`phases/blindspot.ts`)

Adapted from Heijl & Krakau's blind-spot fixation-monitoring technique (`docs/prior-art.md`): the
physiological blind spot is located once per eye and then reused as a fixation-monitoring probe
location throughout the main test (§5.6), on the logic that a stimulus placed exactly in the blind spot
should never be seen by a fixating eye — a "seen" response there means the eye (or its projection onto
the screen) has moved.

- Expected centre `(15.5°, -1.5°)` in the OD frame (`blind_spot_expected`), mirrored to `(-15.5°, -1.5°)`
  for OS.
- **Stage 1**: five C_max probes — the expected centre, plus four points offset **±2°**
  (`search_offset_deg`) along each axis from it — presented in random order.
- If **any** of the five are missed, the blind spot is **mapped**: its centre is recorded as the
  centroid of the *missed* probes (not the expected location), and mapping stops. A single missed probe
  maps the spot to exactly that probe's coordinates.
- If **all five** are seen, **stage 2** re-probes at an extended **±3°** offset
  (`extended_offset_deg`), this time **without** repeating the centre (4 probes only, 9 probes total
  across both stages).
- If stage 2 also finds nothing missed, the search gives up: `status = 'not_found'`, and the centre
  falls back to the expected `(15.5°, -1.5°)` location — the fixation-check probe still needs *some*
  coordinate, so the expected physiological location is used even though it was not verified for this
  patient.

### 5.5 Main screening test — pass 1 (`phases/main.ts`)

Every grid point (or the reduced set from §1.5) is presented once, at its own screening level (§5.2), in
an order built by `orderWithQuadrantConstraint` (`scheduler.ts`): fully randomised subject to **no two
consecutive stimulus presentations sharing a quadrant**. This is enforced by forcing the next pick from
whichever quadrant holds at least half the remaining points whenever that quadrant is not the one just
shown (otherwise the constraint would become infeasible near the end of the queue); the rule is provably
satisfiable for pass 1's full, evenly-spread point set and `scheduler.test.ts` confirms 200 random seeds
never violate it. Randomised, unpredictable presentation order (rather than a fixed left-to-right raster)
follows standard automated-perimetry practice and prevents the patient from anticipating stimulus
timing/location.

### 5.6 Reliability trials, interleaved throughout the main test

Two independent mechanisms share the same trial stream, both interleaved among the ordinary stimulus
trials (`main.ts:nextTrial`):

**Fixation checks.** Every **5th to 8th** trial (`fixation_check_gap_min/max`, a new random gap drawn
after each check), the next trial is a C_max probe at the **mapped blind-spot location** (§5.4) instead
of the next scheduled stimulus. A "seen" response there is a fixation loss.

**False-positive / false-negative catch trials.** On every trial slot that is *not* a fixation check, a
**single uniform random draw** decides the trial's fate before falling through to the next scheduled
stimulus:

```
draw < 0.15                              → fp_catch  (blank presentation, contrast = null)
0.15 ≤ draw < 0.15 + 0.12 = 0.27          → fn_check  (only if ≥1 point has been seen already this test)
draw ≥ 0.27, or no point seen yet         → ordinary scheduled stimulus
```

`fp_catch_rate = 0.15` (raised from the prompt's 0.08 in protocol config 1.1.0, see section 8) and
`fn_check_rate = 0.12` (raised from 0.06 in 1.3.0) are drawn from the **same** per-slot random number,
not independently — the two are mutually exclusive outcomes of one draw, consistent with
`randomisation.test.ts`'s check that both rates land within ±2 percentage points of target **among
non-fixation-check trials**. A false-negative check re-presents a point the patient has already
responded to at least once, raised **+0.6 log units** above its screening contrast
(`fn_check_increment_log`, clamped to `C_max_device`) — a point already established as visible should be
seen again more easily at higher contrast; a miss there (an `fnCount`) is a stronger reliability signal
than an ordinary screening miss. Because `fn_check` requires a previously-seen point, the effective
false-negative rate is **lower than 6 % early in the test**, before any point has been confirmed seen;
those draws silently fall through to an ordinary stimulus instead.

Neither catch-trial type affects point classification (`classifyPoint` only ever looks at
`kind === 'stimulus'` presentations); they exist solely to populate `reliabilityCounts` (§5.8).

### 5.7 Point classification (`classification.ts:classifyPoint`)

For each grid point, only its `stimulus`-kind presentations matter:

- **No stimulus presentations** → `untested` (point omitted by the screen-fit rule, or the test aborted
  before reaching it).
- **Any C_max-labelled presentation exists** (`classificationPass === 'cmax'`) → the **last** one decides:
  seen → `relative`, missed → `absolute`. (There is at most one `cmax` presentation per point in normal
  operation; "last" makes the rule well-defined even if that ever changed.)
- **Otherwise, seen at least once at screening level** → `normal`, *unless* the point was also missed
  twice at screening level without ever reaching a C_max decision, in which case it is `untested` (this
  can only happen if the test was aborted mid-point, since two screening misses normally escalate to a
  `cmax` presentation per §5.5b below).
- **Missed every screening presentation, never escalated** → `untested` (same abort-mid-point case).

**Escalation to C_max**, and the pass-2 rules that produce the presentations classification reads
(§5.5's pass 1 covers the first presentation of each point; the rest happens in what the code calls
"pass 2", started once pass 1's queue is empty):

- A point missed once in pass 1 is queued for a **second presentation at the same screening contrast**
  (not raised) once pass 2 begins.
- **Lucky-hit guard**: a point *seen* in pass 1 whose 8-connected neighbours include **≥ 2** pass-1
  misses (`pass2.lucky_hit_neighbour_misses = 2`) is *also* queued for a pass-2 repeat, even though it
  was not itself missed — an isolated hit inside a cluster of misses is more likely a lapse or brief
  fixation slip than a genuinely spared point, so it is re-checked once before being trusted.
- A point that reaches **two** screening-level misses (whether from the original miss-then-miss, or a
  lucky-hit re-check that is itself missed) is escalated to a **C_max** presentation, which decides
  `relative`/`absolute` directly.
- **No C_max-clamp shortcut.** A point whose screening level was itself clamped to `C_max_device` still
  receives the full sequence (`screen1`, `screen2`, then `cmax`) before it can be called `absolute`. The
  third presentation is at the same physical contrast as the first two, so it adds no new stimulus
  information, but it does require three independent misses rather than two. An earlier build labelled
  the second miss of a pre-clamped point as the C_max decision to save one trial per affected point; it
  was reverted on 2026-09-11 because it produced RED in about 1 in 1000 simulated healthy eyes and the
  clinical priority is specificity (section 8).

Every point's `presentationsCount` and final `classification` are stored verbatim
(`point_result` table), so §5.7's rule can be re-run later by `computeResult()` against a different
config version without re-testing the patient (`reprocess.test.ts`; see `docs/validation-plan.md`).

**Confidence** (`confidence: 'normal' | 'low'`): if the device-check viewing-angle check failed
(`angleOk = false`, §4.2), every point at eccentricity **≥ 21°** (`low_confidence_eccentricity_deg`) is
flagged `confidence: 'low'` — reported, not dropped — because an off-axis patient invalidates the
`d·tan(θ)` per-axis geometry (§1.2) more severely the further a point sits from fixation. The report's
`PointMap` renders these as hollow symbols (`ARCHITECTURE.md`).

### 5.8 Clusters (`classification.ts:findClusters`)

A cluster is **≥ 3** (`tier.cluster_min_size`) `relative`/`absolute` points that are 8-connected
(§1.4's neighbour definition) **within the same hemifield** — clusters never span the horizontal
meridian, even between two vertically-adjacent points that straddle it (`classification.test.ts`, "does
not connect across the horizontal meridian"), matching the physiological convention that a nerve-fibre-
bundle defect respects the horizontal raphe.

The two points adjacent to the mapped blind spot, **`P26` and `P35`** (`grid_24-2.json`'s
`blind_spot_adjacent_ids`, at `(15, 3)` and `(15, -3)` in the OD frame — immediately either side of the
blind spot's expected `(15.5°, -1.5°)` centre), are **unconditionally excluded from cluster membership**,
because they lie partly or wholly inside the physiological blind spot in most eyes and a defect there is
expected in a normal visual field, not pathological. This exclusion is **not** controlled by the
`exclude_blind_spot_adjacent_from_counts` flag below — clusters exclude them regardless of that setting.

### 5.9 Tier assignment (`classification.ts:assignTier`, `protocol.json.tier`)

Evaluated in this order; the first matching rule wins:

1. `abortReason === 'demo_failed'` → **RETEST** (unconditionally — no field data exists to grade).
2. Any cluster (§5.8) exists, **or** ≥ 6 non-normal points (`red_non_normal_min`), **or** ≥ 2 absolute
   points (`red_absolute_min`) → **RED**.
3. ≥ 3 non-normal points (`amber_non_normal_min`), **or** ≥ 1 absolute point → **AMBER**.
4. Test is **not reliable** (§5.10) *and* ≥ 2 non-normal points (`amber_unreliable_non_normal_min`) →
   **AMBER** — an unreliable test with a borderline number of defects is reported as a caveated AMBER
   rather than a bare RETEST, since a supervisor may judge the pattern real despite the reliability
   flags.
5. Test is **not reliable** (and none of the above matched) → **RETEST**.
6. Otherwise → **GREEN**.

`TIER_ACTION` (`classification.ts`) attaches the operator-facing sentence: RED → "Refer within 2 weeks";
AMBER → "Routine referral"; GREEN → "No field-based priority"; RETEST → "Repeat test".

**`exclude_blind_spot_adjacent_from_counts`** (default `true`): the non-normal and absolute counts used
in rules 2–4 exclude `P26`/`P35` by default, for the same physiological reason as §5.8 — but unlike the
cluster exclusion, this one is a config flag (`countablePoints()`), so a site that wants those two points
counted (e.g. because their local normative blind-spot geometry differs) can disable it without a code
change. With it enabled — the shipped default — a solitary absolute defect at `P26` or `P35` alone never
raises the tier past GREEN (`classification.test.ts`, "blind-spot-adjacent points are excluded from
counts by default"); with it disabled, the same single point is enough to reach AMBER (rule 3's
`≥ 1 absolute`).

### 5.10 Reliability (`classification.ts:assessReliability`, `protocol.json.reliability`/`intervention`)

Counted from the raw presentation log (`reliabilityCounts`): fixation-check "seen" rate (`flCount`/`flTotal`),
false-positive catch "seen" rate (`fpCount`/`fpTotal`), false-negative check "missed" rate
(`fnCount`/`fnTotal`) — note the asymmetry: FL and FP reliability count *responses* (over-responding),
while FN reliability counts *misses* (under-responding).

A test is **unreliable** if any of:

| Metric | Threshold | Rationale |
|---|---|---|
| Fixation losses | `> 20 %` (`fl_max_fraction`) | Standard HFA-era reliability convention (Heijl, Lindgren & Olsson) for the blind-spot method. |
| False positives | `> 15 %` (`fp_max_fraction`) | ditto. |
| False negatives | `> 20 %` (`fn_max_fraction`; the prompt's 33 % was tightened in config 1.3.0) | with ~11 FN checks per eye (12 % of trials), 20 % means three misses. FN checks re-present points the patient has already seen at +0.6 log, so real field loss does not inflate the index; lapses do, and in a 2-3-presentation screening test lapses masquerade as scattered defects, which is why a FN failure also gates RED (section 5.9). |
| Pauses taken | `≥ 3` (`max_pauses_before_unreliable`) | See intervention rules below. |

**Interventions**, tracked live during the main test (`runner.ts:trackIntervention`), pause the test and
replay the last instruction audio before resuming:

- **2 consecutive** fixation-check "seen" responses (`consecutive_fl_for_pause`) → pause,
  reason `fixation_losses`.
- **3** false-positive catches responded to since the last pause (`fp_for_pause`, need not be
  consecutive) → pause, reason `false_positives`.
- Both counters reset to zero whenever a pause is granted.
- Up to **3 pauses** (`max_pauses_before_unreliable`) are granted per test; a 4th trigger is **not**
  paused — the test runs to completion instead of pausing indefinitely — but by then `pauses ≥ 3`
  already satisfies the reliability table's own pause threshold, so the test is marked unreliable
  regardless of the FL/FP/FN fractions individually (`runner.test.ts`, "3 pauses -> unreliable").

### 5.11 Gross field check after a failed demonstration (`phases/gross.ts`, `classifyGrossField`)

Added in protocol config 1.2.0 (decision log, section 8). Runs **only** when the demonstration fails twice
(`abortReason = 'demo_failed'`); the main test is not run. Purpose: separate spatially coherent severe loss,
which the demonstration cannot distinguish from incomprehension, from a patient who did not understand the task.

- **Stimulus**: constant-size **Goldmann V-equivalent spot, 1.72° diameter**, at **C_max** (max white). The
  size is the same at every point (no scaling with eccentricity), so it stays within the IP constraints; it
  is about 16× the area of the size III spot and, by spatial summation, roughly 0.6 log units more effective.
- **Points** (`gross_field.points_od_frame`, OD frame, mirrored for OS): (±3, ±3), (±9, ±9), (±15, ±15) —
  twelve points, three per quadrant, six on each side of the vertical and of the horizontal midline. All are
  existing 24-2 points; they are logged with ids `G01`–`G12` and kind `gross_check`.
- **Presentation**: each point twice, in two consecutive quadrant-constrained random orders, with blank
  catches at 25 % (about 8 blanks, so a random presser trips the blank-press rule reliably). Response window **2000 ms** (`windowMs` is now carried per trial). Same ISI as the main test.
- **Scoring** (a point is *seen* only if seen on both presentations, so one stray press on a blind location
  cannot break up a missed region):
  - `task_not_understood`: ≥ 10 of 12 points seen. The spots were visible; the demonstration failure was
    about timing or comprehension. Tier RETEST, action "Repeat demonstration once today…".
  - `no_signal`: ≥ 2 presses on blanks with a blank-press fraction > 15 % (random presser), or no coherent
    region as defined below (including a non-responder who sees nothing). Tier RETEST, same action.
  - `severe_loss`: a dense missed region **with confirmed vision elsewhere** — one half of the field
    (either split) with ≥ 4 of its 6 points missed while the opposite half has ≥ 4 seen (4 rather than 6 so
    that macular-sparing hemianopia, which leaves the two central points seen, still qualifies), or a whole
    quadrant missed while ≥ 7 of the other 9 points are seen, or all four outer points (±15, ±15) missed
    while ≥ 6 of the inner 8 are seen (concentric loss), or only the central island survives (the four
    innermost points seen with one lapse tolerated, at most one stray hit outside; ring scotoma / end-stage). Tier **RED**, action
    "Refer within 2 weeks (severe loss suspected; demonstration not completed)".
- The requirement for confirmed vision opposite the missed region is what protects specificity: a patient who
  never presses is `no_signal`, and one who presses at random trips the blank-press rule.
- Simulation (1000 hemianopes, `harness.test.ts`): RED in ≥ 95 % of runs overall; about 90 % of those via the
  gross check. Non-responders and slow responders never reach RED.

### 5.12 What the report can and cannot say (`indices.ts`)

A suprathreshold screen shows each point at one level, plus the device maximum when missed twice. It
therefore measures a **bracket**, not a threshold, and the report is written in those terms:

| Classification | Meaning at that point | Loss bracket (dB-equivalent, 10 x log10 units) |
|---|---|---|
| normal | seen at the screening level (expected threshold + 6 dB) | less than 6 dB |
| relative | missed twice at the screening level, seen at C_max | 6 dB up to 6 dB + the device range at that point |
| absolute | missed at C_max | more than 6 dB + the device range (beyond what the screen can show) |

The dB scale used on the numeric map is `10 x log10(C_max / C)`, so the device maximum is 0 dB and the
screening level of a point is written as "at least N dB" when seen. The **deviation index (lower bound)**
is the mean over tested countable points of the smallest loss consistent with each bracket (0, 6, or 6 +
range), reported negative like a mean deviation. It can only understate loss and is meant for
comparing visits of the same eye, never for a diagnosis. The two blind-spot-adjacent points are excluded
from all counts and from the index.

### 5.13 Interpretation line (`interpretation.ts`)

Under the map the report prints one or two sentences naming where the loss sits and which classical
pattern it resembles, in visual-field terms for the tested eye (nasal / temporal, superior / inferior).
The wording is always "a pattern consistent with"; it is a description for the referring technician and
the receiving clinician, never a diagnosis. Rules, in order:

| Pattern | Rule (countable, tested points; defects = relative or absolute) |
|---|---|
| gross-check patterns | demonstration failed: the region behind the gross verdict (one half, one quadrant, the outer ring, or a central island) is named; task-not-understood and no-signal outcomes give the same-day repeat instruction instead |
| normal | no defective points |
| hemianopic | ≥ 6 defects, at most 1 on the other side of the vertical meridian, present above and below the horizontal, covering ≥ 60 % of that hemifield's tested points |
| quadrantanopic | ≥ 5 defects confined to one quadrant, covering ≥ 70 % of its tested points, at least half absolute |
| altitudinal | ≥ 6 defects confined to one hemifield across nasal and temporal field, covering ≥ 60 % of it |
| peripheral | ≥ 6 defects, ≥ 80 % of them at ≥ 21°, none within 10° (the range-limited flag is mentioned) |
| central island | ≥ 20 defects with the central points spared |
| paracentral | largest cluster entirely within 10° |
| nasal step | largest cluster entirely nasal, ≥ 15°, within 9° of the horizontal meridian |
| arcuate | any other cluster of ≥ 3 (the hemifield and nasal/temporal side are named) |
| diffuse / scattered | ≥ 6 defects without a cluster / fewer, isolated points |

## 6. Config versioning (`config.ts:configVersion`)

```
configVersion(cfg) = `protocol@${cfg.protocol.version}+hov@${cfg.hillOfVision.version}+grid@${cfg.grid.version}`
```

Currently `protocol@1.0.0+hov@1.0.0+grid@1.0.0`. Every `TestResult` and every stored `test` row carries
the `configVersion` string of the constants that scored it (`domain.ts:TestRecord.configVersion`), so a
future change to any of the three files is traceable to exactly which historical tests it would have
scored differently, and `POST /api/reprocess` can re-run `computeResult()` against a *different*
`ConfigBundle` without touching the original stored result (`reprocess.test.ts`; `docs/validation-plan.md`
§4 covers the operational side of re-scoring under new tables). `sector_map.json` (§7 of
`docs/fhir.md`/the concordance module) is versioned independently and is **not** part of
`configVersion()`, because it never changes point classification, clustering, or tier — it only affects
the `priority` flag used for structure-function concordance reporting.

## 7. Known consequences of the starting constants

These are measured properties of the *current* `DEFAULT_CONFIG`, obtained by running
`npx vitest run src/lib/psychophysics/simulation` (`simulation/harness.test.ts`, 1000-run batches per
synthetic field) and a temporary `tsx` script driving `planScreeningLevels`/`simulateTest` directly
against the same config (script not committed — its output is reproduced verbatim below). They are
reported here because a screening tool whose starting constants are wrong in a way that is invisible
until a normative study runs is worse than one that says so up front.

**(a) The 0.06 log/deg hill-of-vision slope consumes most of the device's usable log range by 27°, and
plausible normal variation in foveal threshold already saturates it.**

The device's usable range is `log10(C_max/C_min) = log10(9/0.1) ≈ 1.954` log units (§2.1). At the grid's
most eccentric points (27.17°, the ±27° nasal pair), the base slope alone predicts a fall-off of
`0.06 × 27.17 ≈ 1.62` log units — **83 % of the entire device range** — before any per-patient foveal
threshold or the +0.6 log screening margin is added. For a plausible normal foveal contrast threshold
`C_f` in the 0.1–0.2 range (log10 −1.0 to −0.70), the *true* threshold the hill model predicts at 27.17°
sits only **0.03 to 0.33 log units** below `log10(C_max) = 0.954` — i.e. the model already predicts
healthy young eyes are within a third of a log unit of the panel's ceiling at the field's edge, before
any screening margin. Measured directly against `DEFAULT_CONFIG` (`C_f = 0.15`, age 45, the simulation
harness's own defaults): **22 of 54 points (41 %)** have a raw (pre-clamp) screening level above
`C_max_device` — exactly double the 11-point `range_limited` threshold. Across 500 simulated
normal-field runs at ages 25 and 45, **`range_limited = true` fires in 89.6 % and 90.4 % of runs
respectively** — i.e. under the shipped constants, a fully healthy eye is `range_limited` in essence *by
default*, not as an edge case (`§5.2` — recall `range_limited` does not itself change the tier, but it
does mean the great majority of every test's peripheral misses are decided at the device ceiling rather
than at a true suprathreshold level). For an elderly normal (age ≥ 70, slope 0.07 —
`hillSlope(70) = 0.07`), the *predicted true threshold itself* already exceeds `C_max` at the grid's edge
even for `C_f = 0.15` (`log10 threshold = 1.078` vs `log10(C_max) = 0.954`, a deficit of 0.123 log units
before the screening margin is even applied) — the model does not merely approach saturation for older
normals, it predicts values the device cannot produce at all. **Conclusion: `hill_of_vision.json` must
be replaced with site-derived normative data (§6, the `site_config` mechanism and `POST
/api/reprocess`) before this protocol can be trusted to distinguish a healthy periphery from a device
ceiling artefact.** Until then, treat any RED/AMBER driven predominantly by outer-ring points with
suspicion, and prefer the `range_limited` flag as a caveat on every report, not an exception.

**(b) A single false positive typically exceeded the 15 % reliability threshold on its own (resolved in
protocol config 1.1.0 by raising `fp_catch_rate` from 0.08 to 0.15; the numbers below describe 1.0.0).**

Measured over 500 normal-field simulations, a test presents a mean of **5.6 false-positive catch
trials** (`fpTotal`). Because the reliability check is `fpCount/fpTotal > 0.15`, a *single* false
positive already exceeds threshold whenever `fpTotal < 1/0.15 ≈ 6.67`, i.e. whenever `fpTotal ≤ 6` — which
happened in **66.5 %** of the simulated runs that had at least one catch trial at all. In practice this
means: **one false-positive response is, more often than not, enough on its own to fail reliability and
send an otherwise-normal test to RETEST** (rule 5, since a clean normal field rarely has the ≥ 2
non-normal points rule 4 needs to promote it to AMBER instead). This is a direct, mechanical consequence
of running relatively few catch trials (`fp_catch_rate = 0.08` applied to the ~90–120 non-fixation-check
trial slots a typical 24-2 test presents) against a fairly strict percentage threshold, not a defect in
any single constant — but it means the reliability gate is considerably more sensitive to a single lapse
of attention than the "15 %" figure alone suggests, and any RETEST driven by exactly one false positive
should be reviewed rather than treated as inherently suspicious of the patient.

**(c) The 4-of-5 demonstration gate fails most hemianopes, and a moderate generalised depression makes it
marginal even for an otherwise-testable eye; it fails few focal (arcuate) scotomas.**

Across 500 simulated runs each: **complete temporal hemianopia fails the demonstration
(→ `abortReason = 'demo_failed'` → unconditional RETEST, §5.9 rule 1) 96.6 % of the time**, because the
demo draws its 5 points from mid-periphery across all four quadrants and a true hemianope can only ever
see the points in their intact hemifield — reliably fewer than the 4-of-5 the gate requires. By contrast,
a **superior arcuate scotoma** (`FIELDS.arcuate`, two absolute points, a cluster confined to the upper
hemifield) fails the demo only **4.4 %** of the time, because 2 of the demo's 4 spread quadrants are
unaffected and a focal defect rarely denies 2 of the 5 chosen points. A **0.5 log-unit generalised
depression** (`FIELDS.generalised_depression`) fails the demo in **11.4 %** of runs — occasional but not
rare — because the analytic margin between the fixed demo contrast (`C = 4`, `log10 = 0.602`) and the
depressed true threshold at a typical demo eccentricity of 15° is only **0.026 log units**
(`log10 threshold = 0.576` for `C_f = 0.15`, age 45, +0.5 log depression), i.e. the demo point sits
almost exactly at the simulated observer's 50 %-detection contrast (with a psychometric slope
`σ = 0.12` and the simulated observer's 2 % false-positive/2 % lapse rates, a 0.026 log-unit margin
corresponds to roughly 58 % single-presentation detection probability) — the demo is not comfortably
suprathreshold for this field, it is marginal.
**Consequence: a hemianope who should be flagged RED for urgent referral will, in the overwhelming
majority of encounters, instead receive a RETEST with no field data at all** — the demo gate, intended
to weed out patients who do not understand the task, instead disproportionately screens out one of the
conditions the tool most needs to catch. A generalised depression sits in an uncomfortable middle: mostly
testable, but with a non-trivial chance of a spurious RETEST that a technician might reasonably (and
wrongly) attribute to patient unreliability rather than the demo's fixed, non-eccentricity/age-corrected
contrast.

**(d) Generalised depression cannot be distinguished, by this protocol's own outputs, from an artefact
of the device ceiling — both present identically as `range_limited = true` with a RED/AMBER periphery.**

A uniform 0.5 log-unit depression (`FIELDS.generalised_depression`) produces `range_limited = true` in
**> 95 %** of runs that complete the demonstration (`harness.test.ts`), and **RED in 100 %**
(`441` of `441` completed runs — `500` total less `59` `demo_failed`) of the runs that get past the
demonstration, with a mean measured `C_f` of **0.438** (`log10 = −0.358`), close to the field's true
foveal threshold `0.15 × 10^0.5 ≈ 0.474` (the small downward bias is staircase measurement noise around
the anchor's coarse 0.3/0.15 log step sizes) — i.e. the periphery is driven `relative`/`absolute` not because
of a focal lesion but because a uniform loss, once added to the already-large eccentricity-driven
fall-off from §7(a), pushes the true threshold past `C_max` everywhere except near fixation. **This is
by construction indistinguishable, from `tier`/`clusters`/`nonNormalCount` alone, from a healthy eye on
an under-specified hill-of-vision model (§7(a)) — both produce a RED/AMBER periphery with
`range_limited = true` and no meridian-respecting cluster shape.** The `range_limited` flag is the only
signal the result carries that should make a reader pause before reading "diffuse peripheral loss" as
pathological; until §7(a) is addressed with real normative data, a RED/AMBER result whose defective
points are diffusely peripheral (not clustered, no absolute points inside 15°) should be read as
"possible generalised depression *or* device-range artefact — cannot be distinguished by this tool,"
not as a specific finding.

## 8. Decision log

Decisions taken with the clinical owner after reviewing the simulation results in section 7. The tool is a
vision-centre screening test: good enough is the target, edge cases may be missed, and the priority is
adequate sensitivity with the highest achievable specificity.

| Date | Decision | Effect |
|---|---|---|
| 2026-09-11 | **Demonstration gate kept as written** (4 of 5, one repeat, then `demo_failed` → RETEST). RETEST is understood to partly mean "possible severe loss". | No code change. The result screen and operator guide instruct: repeat the demonstration once the same day; if it fails again, treat as possible severe field loss and refer for formal perimetry rather than repeating further. |
| 2026-09-11 | **Blank catch-trial rate raised from 8 % to 15 %** (`reliability_trials.fp_catch_rate`, protocol config 1.1.0). | About 13 blanks per eye instead of 6, so the 15 % false-positive flag now needs two stray presses. Adds roughly 12 s per eye. Rationale: the Humphrey full-threshold programs used few blanks with a 33 % flag; SITA uses every button press against listening windows so the 15 % flag has a large denominator. Raising the blank rate is the simplest way to give the 15 % flag a usable denominator. |
| 2026-09-11 | **Gross field check added after a failed demonstration** (protocol config 1.2.0, section 5.11), with a constant-size Goldmann V-equivalent spot at C_max. | A hemianope who cannot pass the demonstration is now routed to RED instead of RETEST; RETEST after `demo_failed` carries the gross-check outcome and the same-day repeat instruction. |
| 2026-09-11 | **False-negative index strengthened and made to gate RED** (protocol config 1.3.0): `fn_check_rate` 0.06 → 0.12, `fn_max_fraction` 0.33 → 0.20, and two tier flags: `fn_failure_requires_absolute_cluster_for_red` (a false-negative failure means the misses are untrustworthy: RED stands only when a cluster contains an absolute point, any other non-normal pattern becomes RETEST) and `unusable_when_fp_and_fn_fail` (both indices failed: the presses carry no information, RETEST regardless of pattern). Proposed from the persona simulation; awaiting confirmation. | Fatigued and inattentive healthy eyes: false RED roughly halved (26 % → 12 %, 20 % → 7 % in the experiment); random pressers: RED 68 % → 0 %. Cost: about 6 more trials (~15 s) per eye, and patients with scattered defects who also lapse heavily are sent to RETEST instead of RED. Cooperative patients are unaffected. |
| 2026-09-11 | **Central supplement (24-2C-style) added** (protocol config 1.4.0, grid 1.1.0): ten own-selection points inside 10 deg, five per hemifield, weighted to the nasal paracentral region (Hood 2013; Traynis 2014); grid variant `24-2C`; supplement points join clusters within 6.1 deg; two or more non-normal central points in one hemifield are AMBER (`central_supplement.relative_amber_min_per_hemifield`). Owner's emphasis on the central 10 deg. | A ~4 deg paracentral scotoma that the plain 24-2 sees as one absolute point (AMBER) is resolved as a 3-point cluster (RED). Adds about 25 s per eye; healthy-eye main test now ~4.3 min instead of the prompt's 4 min target. `central_supplement.enabled` turns it off per deployment. |
| 2026-09-11 | **Hill-of-vision table 1.1.0 proposed** (`hill_of_vision.json`): a 0.25 log fovea-to-parafovea step plus 0.033 log/deg (about 0.33 dB/deg, the published Humphrey normal fall-off, Heijl, Lindgren & Olsson 1987), replacing the prompt's 0.06 log/deg. The 1.0.0 values are kept in the file under `previous` for reprocessing. Prompted by the owner's observation that central screening stimuli looked too faint while the periphery saturated the device. Awaiting confirmation. | Central screening levels about 1.8x brighter; peripheral levels now inside the device range for healthy eyes of any age (no `range_limited` on normals; the 21-degree row no longer comes out absolute on a healthy eye). Generalised depression is absorbed by the anchor and screens GREEN with a raised C_f. Sensitivity to the fixture defects unchanged because fixtures are defined relative to the model. Still a placeholder until the normative study. |
| 2026-09-11 | **Blind-spot-adjacent points P26/P35 excluded from tier counts** (`tier.exclude_blind_spot_adjacent_from_counts = true`). Confirmed. | They are tested and drawn on the map but do not count towards the non-normal or absolute totals, as in the Humphrey Glaucoma Hemifield Test. |
