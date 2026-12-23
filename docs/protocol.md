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

### 1.1 Viewing distance and head-position tolerance

Nominal **350 mm (35 cm)** (`protocol.viewing_distance_mm`, protocol 1.6.0; 380 mm up to 1.5.0), with a
documented tolerance of **±30 mm** (`setup.viewing_distance_tolerance_mm`). The nominal distance is the one
the stimuli are rendered for; the tolerance is what a vision centre can actually hold without a chin rest.
Its effect, computed for stimuli rendered at 350 mm:

| point | nominal | patient at 320 mm | at 380 mm | 30 mm lateral offset |
|---|---|---|---|---|
| nasal 27° | 27.1° | 29.3° | 25.3° | 26.0–28.0° |
| 21°/9° ring | 22.6° | 24.4° | 20.9° | 21.8–23.1° |
| blind-spot probe 15.5° | 15.6° | 16.9° | 14.4° | 15.1–15.8° |
| central 3°,3° | 4.2° | 4.6° | 3.9° | 4.2° |
| stimulus size | 0.43° | 0.47° (area ×1.20) | 0.40° (×0.85) | — |

At worst ±2° at the edge of a 6°-spaced grid, ±1° laterally and a ±0.05–0.08 log threshold shift from the
size change, all inside the 0.6 log screening margin; the blind-spot probe stays inside a 5–7° wide blind
spot. Head *turn* does not matter at all — only where the eye sits — so the angle check (§4.2) is a soft
check. A 350 mm card or tape from screen to brow at setup is the intended control; a chin rest is a
nice-to-have. 350 mm rather than 380 mm because the vision-centre target panel (§1.3) only hosts the ±21°
rows at the shorter distance.

### 1.2 Centred fixation and the ray-plane projection

The tested eye sits opposite the centre of the calibrated visible rectangle. Fixation is at the centre
(`setup.max_gaze_yaw_deg = 0`, protocol 1.6.0). Up to 1.5.0 the fixation target was offset horizontally as far
as the grid allowed (left of centre for OD, right for OS); on the target hardware that offset had no use — the
plain 24-2 has nothing beyond 21° temporally — and pushed the 27° nasal points furthest off the panel axis
(31° off-axis on a 24″, 43° on a 32″, with the apparent spot area falling to 0.63 and 0.39 of the central
spot), so the delivered stimulus depended on the monitor size and the hemifield. With fixation centred the
delivered geometry is identical on every panel size (decision log, 2026-09-12).

Coordinates use a gaze-relative tangent plane. With horizontal gaze yaw a, tx = tan(x), ty = tan(y), the ray is (sin(a) + tx*cos(a), ty, cos(a) - tx*sin(a)). Intersect it with the screen plane at distance d, then convert millimetres to CSS pixels. At zero yaw this reduces to independent d*tan(theta) axes; the projection code is retained so that a future temporal extension can reintroduce an offset by config. Stimulus physical diameter remains constant (2.63 mm at 350 mm); it is never enlarged with eccentricity. This does not imply constant retinal angular diameter off axis (about 0.71 of the central spot area at 27°).

### 1.3 Physical scale, display profiles and the target display

The operator adjusts a central line against a physical **150 mm ruler length**, then adjusts four visible corner markers. CSS pixels per millimetre = line pixels / 150. The physical width and height follow from the confirmed rectangle and this scale, assuming square display pixels. Reported resolution or CSS centimetres are not physical calibration.

**Target display** (`setup.target_display`): 23.5 inch or larger, 16:9, at least 1920×1080, IPS panel, brightness
100 %, automatic brightness / night-light / dynamic-contrast modes off. No stimulus is drawn closer than
**5 mm** to the calibrated edge (`setup.inner_margin_mm`), so a corner marker set a few millimetres inboard cannot
clip a spot. At 350 mm a 23.5″ panel keeps the ±21° rows with 10 mm to spare (5 mm after the margin); 22″ loses
the eight ±21° points and runs as a labelled reduced field; 21.5″ and smaller are not target hardware. No
luminance meter is assumed: the absolute level is taken from the manufacturer's specification at 100 % brightness
(§2.1), and the monitor settings rule is a device-check item.

Named display profiles are stored in browser-wide Dexie storage, survive reloads and application logins, and are reused without per-test confirmation. Different browser profiles/OS accounts are separate installations; clearing storage can remove calibration. Browser display information is a matching hint, not a permanent hardware serial. Optional Window Management detection requests permission only on explicit operator action; already-granted permission can be reused quietly. Unsupported/ambiguous monitor switching has an explicit Change display control.

A test stores its own calibration ID/date, visible bounds, pixel scale, eye origin, fixed gaze yaw and fixation coordinates. Geometry is checked after the final viewport/fullscreen settles. Detected changes to viewport, DPR, zoom or display during a run stop acquisition; an interrupted or out-of-bounds trial is not recorded as a patient miss.

### 1.4 The 24-2 grid and point-ID scheme

`src/lib/config/grid_24-2.json` (`version 1.0.0`) defines **54 points** on a 6° lattice offset 3° from
the horizontal and vertical meridians (rows/columns at ±3°, ±9°, ±15°, ±21°), plus two additional nasal
points at ±27° on the ±3° rows — the standard Humphrey/Octopus 24-2 pattern. Row point counts:
21°-row 4, 15°-row 6, 9°-row 8, 3°-row 9 (includes the ±27° pair) per hemifield-pair, mirrored top and
bottom, totalling 54. **52 of them are tested** since protocol 1.8.0: `P26` and `P35`, beside the blind spot, never counted
towards a result, so they are no longer shown. They stay in the grid file so that older tests can still be read
(`gridForResults()`).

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

### 1.5 Coverage and separate protocols

The standard test since protocol 1.8.0 is **24-2 with ten extra central points** (`24-2-custom-central`, 62 points tested: 22 inside 10° instead of 12). The ten points are our own selection and explicitly not the manufacturer's 24-2C coordinate set. Plain **24-2** (52 points tested) stays selectable; its points are part of the standard test, so either can be compared with SAP 24-2. Historical 24-2C-labelled records remain readable. A manufacturer-matched 24-2C protocol and additional temporal coordinates still need an explicit grid definition.

Fit uses actual projected whole-circle bounds inside the calibrated rectangle less the 5 mm inner margin, not stimulus centres alone. Fixation is centred (§1.2); the eye-specific offset search remains in the code but is capped at `setup.max_gaze_yaw_deg` (0). Reduced fields are allowed when at least 24 planned locations fit; omitted locations are stored and labelled, never treated as misses or assumed normal. On the target display (§1.3) the full grid fits; on a 27″ the temporal side has room to 40° without any offset, so future temporal points need no offset either.

The coarse gross phase requires all twelve large spots to fit. It is disabled when this cannot be achieved; its regional denominators are never reduced. No positive or negative conclusion is made about unmeasured regions.

## 2. Luminance model (`src/lib/psychophysics/luminance.ts`)

### 2.1 Background and contrast definition

The background is rendered at **5 % of maximum panel white** (`background_fraction = 0.05`, a linear
fraction of the display's full output, not a code value; 10 % up to protocol 1.5.0). Stimulus contrast is
**Weber contrast**:

```
C = ΔL / L_bg          stimulus_linear = min(1, L_bg · (1 + C))
```

At `C = 0`, `stimulus_linear = L_bg` (invisible, same as background). The panel saturates at
`stimulus_linear = 1` (full white), which bounds the largest producible contrast:

```
C_max = 1 / L_bg - 1 = 1/0.05 - 1 = 19
```

`c_max_device = 19` in `protocol.json` is this exact value for the 5 % background, not an independently
chosen number (`luminance.test.ts` asserts `cMaxForBackground(0.05) ≈ 19`). Weber contrast (rather than
Michelson contrast, used for periodic gratings) is the standard measure for a small increment stimulus
on a uniform field and matches Goldmann/HFA stimulus-on-background convention (see `docs/prior-art.md`).

The device's usable dynamic range in log units — the number of log10 units between the smallest
contrast the protocol will ever request (`c_min = 0.1`) and the largest the panel can show (`C_max = 19`)
— is `log10(19/0.1) = log10(190) ≈ 2.279`, about 3.2 dB more than the 1.954 the 10 % background gave.
That headroom is what the 5 % decision (2026-09-12) buys: the normal fall-off to 27° in a 70-year-old
(about 1.4 log) plus the 0.6 log screening margin no longer consumes the whole range, so a 70-year-old with
an anchor of 0.25 has 2 locations at the ceiling instead of 30, and the false-negative catch (§5.6) has room
to be scheduled. Absolute level: on a 250–350 cd/m² panel at 100 % brightness the background is about
12–17 cd/m², close to the Humphrey bowl's 10 cd/m² (31.5 asb); this is taken from the manufacturer's
specification, no meter being available, and the monitor settings rule in §1.3 is what makes it hold. If a
monitor were left at half brightness the background would fall to about 6 cd/m² — still photopic, thresholds a
little higher, the SAP comparison a little weaker. The costs of 5 %: the room must be controlled (§4.2's
reflection check), the panel's residual black is a larger fraction of the background, and 8-bit graphics give
25 rather than 33 distinct greys between the background and twice the background, which is why the anchor
records the contrast the panel can actually show (§5.3). Every stored test carries its own
`backgroundFraction` and `cMaxDevice`, so 1.5.0 records keep their 9-based dB scale on the report.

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

After the gamma match, the technician confirms five encoded grey levels (linear fractions 1 %, 2 %, 3 %,
4 %, 5 %, all at or below the 5 % background; `device_check.dark_step_linear`) render as five **visually
distinct** steps (`dark-steps-ok`, `luminance.test.ts` "dark steps 1..5 % are distinct 8-bit values at gamma 2.2"). This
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

The wizard route `/test/[patientId]?step=…` has four operator-facing steps, `eye → check → run → result`.
The `run` step is a single full-screen canvas that drives the headless `TestRunner`
(`src/lib/psychophysics/runner.ts`) through its phases `demo → (gross) → anchor → blindspot → main → done`;
the `gross` phase runs after a failed demonstration or as one explicitly linked gross recovery (§5.11). Wizard and runner agree on this sequence:

**4.1 Eye and setup selection.** Operator confirms which eye (`start-test-OD`/`start-test-OS`), near
correction, and fixation-target size before the canvas opens.

**4.2 Device check** (`step=check`; `session_check` table). A five-item checklist (`check-item-1..5`: room
light, clean screen, eye about 35 cm from the screen within 3 cm and opposite its centre, no light source
facing the screen, monitor brightness 100 % with automatic modes off), saved display ruler/corner
calibration (§1.3), two-point gamma match (§2.2, `gamma-slider`/`gamma-next`), dark-step confirmation (§2.3,
`dark-steps-ok`), viewing-angle check (`angle-ok`/`angle-not-ok` — the patient roughly square to the
screen; head turn itself does not change the geometry, §1.1), reflection check with a black field
(`ambient-ok`), then `check-done`. A device that has passed the brightness match before may reuse its
stored gamma (`gamma-reuse`); the session check records `gamma_source` as `measured` or `reused`. A
failed angle check does not block the test; instead `angleOk=false` is threaded through to
classification (§5.7).

**4.3 Demonstration** (`DemoPhase`, first phase of the `run` step). Five high-contrast presentations at
mid-periphery (`eccentricity_min/max_deg = 9–16`) at an **age-scaled contrast** (`screening.ts:demoContrast`,
2026-09-12): 1.0 log above the hill model's expected threshold at 16° for a reference normal fovea
(`demo.reference_foveal_contrast = 0.15`, `demo.margin_log = 1.0`), never below `demo.contrast_min = 4` and never
above C_max — about 9 at 45 years, 11 at 60, 13 at 70, 16 at 80 (a fixed C = 4 up to 1.5.0, which left a
70-year-old with a modest anchor only ~1 dB of margin on a comprehension check). One
point drawn per quadrant where the pool allows it so a single quadrant's field defect cannot by itself
fail the demonstration. **≥ 4 of 5 correct** (`min_correct = 4`) passes; one retry is allowed
(`max_attempts = 2`). The retry shows its five spots at the **four standard points nearest fixation**, (±3°, ±3°)
(`retry_eccentricity_min/max_deg = 4–4.5`, protocol 1.7.0; the first of them is shown again as the fifth spot),
so that an eye with severe peripheral loss can still show that it understands the task. Failing both attempts sets `abortReason = 'demo_failed'`: the anchor, blind-spot
and main phases are skipped and the **gross field check** (§5.11) runs in their place, so the tier is RED
when that check finds a dense region of loss with confirmed vision elsewhere and RETEST otherwise (§5.9
rule 1). See [Known consequences](#known-consequences-of-the-starting-constants)(c) for how often this
gate fires on real pathology and why the gross check was added.

**4.4 Foveal anchor** (`AnchorPhase`, `staircase.ts`). A 1-down/1-up staircase with two warm-up
presentations and a bracket stopping rule (dimmest level seen twice one step above the brightest level
missed twice) in the centre gap of the fixation target estimates a provisional foveal anchor `C_f` (§5.2
for its role); a high result is repeated once. Detailed in §5.3.

**4.5 Blind-spot mapping** (`BlindSpotPhase`). C_max probes locate the physiological
blind spot, used afterwards as the fixation-check location (§5.6). Detailed in §5.4.

**4.6 Main screening test** (`MainPhase`). Every grid point tested once at its
age-and-eccentricity-corrected screening level, missed points re-tested, reliability trials interleaved
throughout, with pause interventions and one rest offer. Detailed in §5.5–§5.8.

**4.7 Result** (`step=result`). `runner.result()` computes the final `TestResult` — point
classifications, clusters, reliability, tier, gross-check outcome — from the raw presentation log via
`computeResult()`, the same pure function the server's reprocessing endpoint calls later
(`POST /api/reprocess`, see `docs/validation-plan.md`). The result screen shows the tier and action
sentence (`result-tier`, `result-action`), the point map with the blind-spot ellipse and, after a failed
demonstration, the gross-check overlay (`result-gross-field`), a numeric dB-bracket view
(`result-map-mode`, §5.12), the interpretation line (`result-interpretation`, §5.13), the field summary
with a provisional weighted defect score, and the reliability table; the operator can start the fellow eye
(`result-next-eye`) or finish (`result-finish`).

## 5. Algorithms

### 5.1 Hill-of-vision starting model

All coefficients are **provisional priors**, accepted for research development on 2026-09-11. They have not been validated on the deployed screens. Current values: a 0.25 log fovea-to-parafovea offset for e > 0, plus slope(age)*e, where slope(age) = 0.033 + 0.005*max(0, floor((age-50)/10)). The screening margin remains +0.6 log. The literature supports age/eccentricity dependence, not these exact browser-specific coefficients.

The patient anchor adapts stimulus levels and can absorb diffuse depression. Its status and raised/floor-limited value remain separate warnings; an unreliable fallback anchor cannot produce a resolved normal field. Stronger anchor repeatability criteria and a normal reference distribution remain to be specified from a proper measurement study. Simulated eyes use the same hill model and therefore do not validate it.

### 5.2 Screening level (`screening.ts:screeningContrast`)

```
log10(C_screen) = log10(C_f) + Δ(e) + margin_log        margin_log = 0.6
C_screen = clamp(10^that, [C_min = 0.1, C_max_device = 19])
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
high clamp (`C_max_device = 19`) is the panel's physical ceiling (§2.1) — a "raw" (unclamped) level above
19 simply cannot be shown, and the point is instead screened at the device maximum. Under 1.6.0 a healthy
eye with an ordinary anchor (0.15) reaches the ceiling nowhere up to age 80, and an anchor of 0.25 reaches it at
two outer points at 70; `range_limited` needs an anchor of about 0.6 or more at 45, or 0.4 at 70.

**`range_limited`**: if **≥ 11** points (`screening.range_limited_min_clamped_points = 11`) have their
*raw* (pre-clamp) screening level above `C_max_device`, the whole test is flagged `range_limited = true`
on the result. This is a report-only flag — it is **not** consulted by tier assignment (§5.9) — that
tells whoever reads the result "a meaningful fraction of this test's points were screened at the
device's ceiling rather than at their intended suprathreshold level, so misses there carry less
information than misses elsewhere." §7(a) and §7(d) show how often, and why, this fires in practice.

### 5.3 Foveal anchor staircase (`staircase.ts`, protocol 1.6.0)

1-down/1-up staircase, run once per eye in the fixation-target gap. The anchor sets every screening level, so
the 1.6.0 rules are built to survive the commonest thing that happens at the start of a perimetry test: the
patient blinks or is not ready for the first spot. Under the 1.5.0 rules (two reversals, first miss counts) that
single lapse gave `C_f = 2.4` (`high`), and a lapse on the second spot gave `C_f = 1.2` labelled `ok` — either way
every stimulus went to the panel maximum and the test could only detect dense loss.

- **Warm-up**: the first `warmup_presentations = 2` presentations are at `C = 2.0` (`start_contrast`) and must
  be seen before the descent starts; a warm-up miss re-presents the same level and is not a reversal. After
  `warmup_max_misses = 2` misses the start contrast is treated as genuinely unseen and the staircase ascends
  from there (which ends `high`, below).
- **Descend** in **0.3 log-unit** steps (`step_down_log`) after every "seen" response, until the first
  miss; from then on both directions use the **fine 0.15 log step** (`step_up_log`), 1-down/1-up: seen →
  one step dimmer, missed → one step brighter.
- **Bracket estimator** (`estimator = "bracket"`, `bracket_confirmations = 2`): every level keeps a tally of
  seen and missed responses. The staircase stops when the dimmest level **seen twice** sits one fine step
  above the brightest level **missed twice**; `C_f` is the log midpoint of that bracket. A single lapse or a
  single stray press cannot move the bracket, only delay it by a presentation or two — that is why the
  mean-of-reversals estimator was dropped (a lapse during the descent inflated it by ~0.3 log for a typical
  patient).
- **Quantisation**: the contrast presented is the one the 8-bit panel can render at the session gamma
  (`quantise_to_display`, `realisableContrast()`), and the bracket records those presented values, so `C_f`
  is computed from what the patient saw. Near the floor a code value is worth 3–4 % of contrast.
- Both directions are clamped to `[C_min, C_max_device]` on every step.
- **No bracket within `max_presentations = 24`** → `status = 'unreliable'`, `C_f = fallback_c_f = 0.25`,
  and the test is RETEST (§5.9 rule 3).
- **Seen twice at the staircase's minimum (`C_min`)** → `status = 'floor'`, `C_f = C_min` — the observer is
  *at least* that sensitive. **Missed twice at `C_max`** → `status = 'high'` with `C_f = C_max`.
- A converged `C_f > high_threshold_contrast = 1.5` is **repeated once** (`repeat_when_high`): a fresh
  staircase replaces the first result. `status = 'high'` therefore means *high on both attempts*. It is not a
  failure condition, but it is reported as a finding ("central sensitivity reduced"), the interpretation line
  and a GREEN action sentence carry the caveat that the field was screened near the display maximum and
  moderate loss is not excluded, and such results must not be pooled with ordinary GREENs in validation.
- Cost: a clean run is 8 presentations (two warm-ups, three coarse, three fine), a lapse adds two, a repeat
  adds another run.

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

### 5.6 Reliability trials

Fixation checks retain their configured gap of 5–8 screening presentations. Blank-catch selection uses fp_catch_rate = 0.15; FN selection uses fn_check_rate = 0.12. These are scheduling priors, not guaranteed realised proportions.

An FN location must previously have been seen without a subsequent conflicting screening response, and must allow the complete increment within C_max. The increment is **+0.3 log** (`fn_check_increment_log`, protocol 1.6.0; 0.6 up to 1.5.0): the screening spot is already 0.6 log above the model threshold, so the catch sits 0.9 log (9 dB) above it, the same idea as the Humphrey FN stimulus 9 dB above threshold. Under the 1.5.0 rule (+0.6 above a screening level that is itself +0.6, inside a 9× ceiling) no location was eligible for any patient with an anchor of 0.25 or more, so the index and its tier gate existed only for young eyes with a low anchor. Eligible plain-24-2 locations under 1.6.0 (C_max 19, +0.3): anchor 0.15 — 54 at 45 y, 44 at 70 y; anchor 0.25 — 44 and 24; anchor 0.4 — 24 and 12. Otherwise no FN check/denominator is created. This avoids same-intensity ceiling repeats being interpreted as inattention. Absent eligible FN evidence is reported as not assessed. A check failure can still reflect disease-related variability; no claim is made that these checks isolate behaviour perfectly.

Blank responses are response false positives, distinct from a false-positive diagnostic result. The provisional reliability cutoffs remain FP >15%, FN >20% and FL >20%. See §5.14 for their tier consequences.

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

(Since protocol 1.8.0 these two points are not shown at all. The rules below still apply when an older test is read or rescored.)

The two points adjacent to the mapped blind spot, **`P26` and `P35`** (`grid_24-2.json`'s
`blind_spot_adjacent_ids`, at `(15, 3)` and `(15, -3)` in the OD frame — immediately either side of the
blind spot's expected `(15.5°, -1.5°)` centre), are **unconditionally excluded from cluster membership**,
because they lie partly or wholly inside the physiological blind spot in most eyes and a defect there is
expected in a normal visual field, not pathological. This exclusion is **not** controlled by the
`exclude_blind_spot_adjacent_from_counts` flag below — clusters exclude them regardless of that setting.

### 5.9 Tier assignment (`classification.ts:assignTier`, `protocol.json.tier`)

Evaluated in this order; the first matching rule wins:

1. Failed blank-catch FP index with `fp_failure_requires_retest` → **RETEST**, including gross checks.
2. `demo_failed` or `gross_recheck` → **RED** only for a complete qualifying `severe_loss` gross result; otherwise **RETEST**.
3. Any other abort, incomplete standard field, unreliable anchor or absent blank-catch evidence → **RETEST**.
4. Both FP and FN failed with the retained combined gate → **RETEST**.
5. Failed FN index with the retained FN gate → **RED** only when a cluster contains an absolute point; otherwise **RETEST**.
6. Any cluster, ≥7 non-normal points or ≥3 absolute points → **RED** (≥6 or ≥2 before protocol 1.9.0). Two absolute points are also **RED** when they are connected (§5.8's definition: neighbours in one hemifield; `tier.red_connected_absolute_min`, protocol 1.10.0). The same limits apply to the plain 24-2.
7. ≥3 non-normal points, ≥1 absolute point, or ≥2 non-normal points within 10° in one hemifield → **AMBER**. The central-10° clause applies to every tested point inside 10°, so on the plain 24-2 it covers the twelve standard points there (six per hemifield) as well as the custom central supplement (owner decision 2026-09-12; up to 1.5.0 the documentation said "central protocol only" while the code already applied it everywhere).
8. Other unreliable tests with ≥2 non-normal points → caveated **AMBER**; other unreliable tests → **RETEST**.
9. Otherwise → **GREEN**.

These are provisional classification rules. A reliability flag is retained even when a strong pattern receives RED/AMBER; such results must not be pooled with reliable fields in validation.

`actionSentence()` (`classification.ts`) attaches the operator-facing sentence: RED → "Refer within
2 weeks"; AMBER → "Routine referral"; GREEN → "No field-based priority" (with "central sensitivity reduced;
screened near maximum brightness, moderate loss not excluded" appended when the anchor is `high`, §5.3);
RETEST → "Repeat test". After a
failed demonstration the sentence carries the gross-check outcome instead ("Refer within 2 weeks (severe
loss suspected; demonstration not completed)" or "Repeat demonstration once today; if it fails again,
treat as possible severe loss and refer for formal perimetry"); any other abort names its reason ("Test
not completed (fullscreen lost). Repeat test").

**`exclude_blind_spot_adjacent_from_counts`** (default `true`): the non-normal and absolute counts used
in the pattern rules exclude `P26`/`P35` by default, for the same physiological reason as §5.8 — but unlike the
cluster exclusion, this one is a config flag (`countablePoints()`), so a site that wants those two points
counted (e.g. because their local normative blind-spot geometry differs) can disable it without a code
change. With it enabled — the shipped default — a solitary absolute defect at `P26` or `P35` alone never
raises the tier past GREEN (`classification.test.ts`, "blind-spot-adjacent points are excluded from
counts by default"); with it disabled, the same single point is enough to reach AMBER (the AMBER rule's
`≥ 1 absolute`).

### 5.10 Reliability (`classification.ts:assessReliability`, `protocol.json.reliability`/`intervention`)

Counted from the raw presentation log (`reliabilityCounts`): fixation-check "seen" rate (`flCount`/`flTotal`),
false-positive catch "seen" rate (`fpCount`/`fpTotal`), false-negative check "missed" rate
(`fnCount`/`fnTotal`) — note the asymmetry: FL and FP reliability count *responses* (over-responding),
while FN reliability counts *misses* (under-responding).

A test is **unreliable** if false positives or false negatives exceed their limit, or it has no blank catches, an unreliable
anchor or untested points. Fixation losses and pauses are **warnings only** (`reliability.warning_only`, protocol 1.11.0): they are
reported on the result and in the PDF and do not change the tier.

| Metric | Threshold | Rationale |
|---|---|---|
| Fixation losses (warning) | `> 20 %` (`fl_max_fraction`) | Standard HFA-era reliability convention (Heijl, Lindgren & Olsson) for the blind-spot method. |
| False positives | `> 15 %` (`fp_max_fraction`) | ditto. |
| False negatives | `> 20 %` (`fn_max_fraction`; the prompt's 33 % was tightened in config 1.3.0) | with 12–16 FN checks per eye for most patients under 1.6.0 (12 % of trials at eligible locations, §5.6), 20 % means three misses. FN checks re-present points the patient has already seen at +0.3 log, but disease-related variability may also affect responses. The threshold and gate remain provisional (sections 5.9 and 5.14). |
| Pauses taken (warning) | `≥ 3` (`max_pauses_before_unreliable`) | See intervention rules below. |

**Interventions**, tracked live during the main test (`runner.ts:trackIntervention`), pause the test and
replay the last instruction audio before resuming:

- **2 consecutive** fixation-check "seen" responses (`consecutive_fl_for_pause`) → pause,
  reason `fixation_losses`.
- **3** false-positive catches responded to since the last pause (`fp_for_pause`, need not be
  consecutive) → pause, reason `false_positives`.
- Both counters reset to zero whenever a pause is granted.
- Up to **3 pauses** (`max_pauses_before_unreliable`) are granted per test; a 4th trigger is **not**
  paused — the test runs to completion instead of pausing indefinitely — but by then `pauses ≥ 3`
  already satisfies the pause threshold, so the result carries that warning (it made the test unreliable
  before protocol 1.11.0). Pauses caused by false positives still end in RETEST, through the false-positive limit.

### 5.11 Gross field check and linked recovery (`phases/gross.ts`, `classifyGrossField`)

Added in protocol config 1.2.0 (decision log, section 8). Runs when the demonstration fails twice
(`abortReason = 'demo_failed'`) or as one operator-selected, same-eye, same-date recovery (`gross_recheck`) linked to the original result. The recovery preserves both records; no further linked repeat is permitted. The main test is not run in a gross-only attempt. Purpose: separate spatially coherent severe loss,
which the demonstration cannot distinguish from incomprehension, from a patient who did not understand the task.

- **Stimulus**: constant-size **Goldmann V-equivalent spot, 1.72° diameter**, at **C_max** (max white). The
  size is the same at every point (no scaling with eccentricity), so it stays within the IP constraints; it
  is about 16× the area of the size III spot and, by spatial summation, roughly 0.6 log units more effective.
- **Points** (`gross_field.points_od_frame`, OD frame, mirrored for OS): (±3, ±3), (±9, ±9), (±15, ±15) —
  twelve points, three per quadrant, six on each side of the vertical and of the horizontal midline. All are
  existing 24-2 points; they are logged with ids `G01`–`G12` and kind `gross_check`.
- **Presentation**: each point twice, in two consecutive quadrant-constrained random orders, with blank
  catches at 25 % (about 8 blanks, so a random presser trips the blank-press rule reliably). Response window **2000 ms** (`windowMs` is now carried per trial). Same ISI as the main test.
- **Scoring** requires all 12 expected locations with exactly two presentations each. A point is *seen* only with 2/2 responses, *missed* only with 0/2; mixed responses are unresolved and contribute to neither count:
  - `task_not_understood`: ≥ 10 of 12 points seen. The spots were visible; the demonstration failure was
    about timing or comprehension. Tier RETEST, action "Repeat demonstration once today…".
  - `no_signal`: ≥ 2 presses on blanks with a blank-press fraction > 15 % (random presser), or no coherent
    region as defined below (including a non-responder who sees nothing). Tier RETEST, same action.
  - `severe_loss`: a dense missed region **with confirmed vision elsewhere** — the tested locations in one half of the field
    (either split) with ≥ 4 of its 6 points missed while the opposite half has ≥ 4 seen (4 rather than 6 so
    that macular-sparing hemianopia, which leaves the two central points seen, still qualifies), or all three tested points in a
    quadrant missed while ≥ 7 of the other 9 points are seen, or all four outer points (±15, ±15) missed
    while ≥ 6 of the inner 8 are seen (concentric loss), or only the central island survives (the four
    innermost points seen with one lapse tolerated, at most one stray hit outside; ring scotoma / end-stage). Tier **RED**, action
    "Refer within 2 weeks (severe loss suspected; demonstration not completed)".
- The requirement for confirmed vision opposite the missed region is what protects specificity: a patient who
  never presses is `no_signal`, and one who presses at random trips the blank-press rule.
- Simulation (1000 hemianopes, `harness.test.ts`): RED in ≥ 95 % of runs overall; about 90 % of those via the
  gross check. Non-responders and slow responders never reach RED.

### 5.12 What the report can and cannot say

The report retains counts, spatial patterns, actual delivered screening contrasts, observed responses, anchor status, device-ceiling flags and omitted locations. Contrast-derived display units are not interchangeable with SAP dB.

The historical deviation calculation is now labelled **Weighted defect score (provisional)** and shown without dB units. Its legacy internal name remains for stored-code compatibility. It is an ordered research heuristic, not a proven lower bound on loss, a measured threshold or SAP MD. In particular, the requested screening margin may not be deliverable at device ceiling, and inconsistent responses are not a threshold bracket. Paired SAP ROC analyses must state exactly which score and population are used.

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
| diffuse | ≥ 6 defects without a cluster |
| connected absolute | fewer defects, no cluster, but two or more connected absolute points (the hemifield is named) |
| scattered | fewer, isolated points |

When the anchor is `high` (§5.3) a caveat sentence is appended to every completed-field interpretation:
"Central sensitivity was reduced (anchor high on repeat), so most locations were screened near the display
maximum: moderate loss is not excluded by this result."


### 5.14 Reliability and recovery amendment (protocol 1.5.0)

This amendment supersedes earlier descriptions of catch eligibility and zero denominators. FN checks require a previously seen location without a later conflicting screening response and the full configured brightness headroom (+0.3 log since 1.6.0, §5.6). Ceiling-clamped repeats that cannot deliver the increment are not scheduled as FN checks. No eligible checks means not assessed, not 0% error. FN rate 12% and failure threshold 20% remain priors; the existing FN gate/absolute-cluster exception is retained. A failed FP index (>15%) now forces RETEST before any pattern-based RED, including gross results. The owner chose this specificity trade-off after a comparative simulation; these are not clinical accuracy estimates.

Expected untested locations, an unreliable anchor or absent blank-catch evidence remain unresolved. Planned omissions are different from an incomplete test. A complete record is required for gross scoring. At each coarse location, 0/N = consistently missed, N/N = consistently seen, and mixed responses = unresolved. Mixed locations do not count as missed; other sufficient consistent regional evidence can still support the existing gross severe-loss rule.

After re-instruction, a positioning check and rest, the operator can initiate one explicit gross recovery linked to the original same-eye/same-date test. Linkage is stored and duplicate recovery is rejected locally and by a server unique constraint. The recovery remains a separate record; it never overwrites or clears the initial field. Seeing large spots does not establish normal 24-2 function. No responses anywhere remain unresolved: profound loss cannot be distinguished from inability to respond using repeated absence alone. New automatic triggers, repeat-confirmation requirements and referral urgency have not been invented.

The legacy index calculation is retained only as a unitless weighted defect score for research. It is not a proven lower bound, a threshold measurement or SAP MD; earlier lower-bound claims in this document are withdrawn. The current number cannot establish quantitative diffuse loss, particularly under contrast clamping. All normative levels and classification cutoffs require paired real-world validation before performance claims.

## 6. Config versioning (`config.ts:configVersion`)

```
configVersion(cfg) = `protocol@${cfg.protocol.version}+hov@${cfg.hillOfVision.version}+grid@${cfg.grid.version}`
```

Currently `protocol@1.11.0+hov@1.1.0+grid@1.1.0`. Every `TestResult` and every stored `test` row carries
the `configVersion` string of the constants that scored it (`domain.ts:TestRecord.configVersion`), so a
future change to any of the three files is traceable to exactly which historical tests it would have
scored differently, and `POST /api/reprocess` can re-run `computeResult()` against a *different*
`ConfigBundle` without touching the original stored result (`reprocess.test.ts`; `docs/validation-plan.md`
§4 covers the operational side of re-scoring under new tables). `sector_map.json` (§7 of
`docs/fhir.md`/the concordance module) is versioned independently and is **not** part of
`configVersion()`, because it never changes point classification, clustering, or tier — it only affects
the `priority` flag used for structure-function concordance reporting.

## 7. Historical experiments with earlier starting constants

The experiments below describe earlier configurations. Use the regenerated simulation report for protocol 1.5.0; these historical numbers are not current clinical accuracy.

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
marginal even for an otherwise-testable eye; it fails few focal (arcuate) scotomas (addressed in protocol
config 1.2.0 by routing a failed demonstration to the gross field check, §5.11, which sends most
hemianopes to RED; the gate itself was kept as written, and the numbers below describe 1.0.0).**

Across 500 simulated runs each: **complete temporal hemianopia fails the demonstration
(→ `abortReason = 'demo_failed'`, which under 1.0.0 meant an unconditional RETEST) 96.6 % of the time**, because the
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
**Consequence under 1.0.0: a hemianope who should be flagged RED for urgent referral would, in the
overwhelming majority of encounters, instead receive a RETEST with no field data at all** — the demo gate, intended
to weed out patients who do not understand the task, instead disproportionately screens out one of the
conditions the tool most needs to catch. A generalised depression sits in an uncomfortable middle: mostly
testable, but with a non-trivial chance of a spurious RETEST that a technician might reasonably (and
wrongly) attribute to patient unreliability rather than the demo's fixed, non-eccentricity/age-corrected
contrast. Protocol 1.6.0 scaled the contrast for age, and 1.7.0 moved the retry to the four central points: tunnel
fields and central islands now reach the main test. A complete hemianopia still fails, because two of the four central
points are in the blind half, and goes to the gross field check.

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
| 2026-09-11 | **Blank catch-trial rate raised from 8 % to 15 %** (`reliability_trials.fp_catch_rate`, protocol config 1.1.0). | About 13 blanks per eye instead of 6, so the 15 % false-positive flag now needs two stray presses. Adds roughly 12 s per eye. Rationale: the Humphrey full-threshold programs used few blanks with a 33 % flag; SITA uses every button press against listening windows so the 15 % flag has a large denominator. Raising the blank rate is the simplest way to give the 15 % flag a usable denominator. **Added 2026-12-23:** the same commit also restored three misses, instead of two, for points already at C_max, which this row did not record. On real fields that change, not the blanks, cut false referral from 19 % to 2 % and raised missed loss from 15 % to 25 % (`studies/README.md` section 1). |
| 2026-09-11 | **Gross field check added after a failed demonstration** (protocol config 1.2.0, section 5.11), with a constant-size Goldmann V-equivalent spot at C_max. | A hemianope who cannot pass the demonstration is now routed to RED instead of RETEST; RETEST after `demo_failed` carries the gross-check outcome and the same-day repeat instruction. |
| 2026-09-11 | **False-negative index strengthened and made to gate RED** (protocol config 1.3.0): `fn_check_rate` 0.06 → 0.12, `fn_max_fraction` 0.33 → 0.20, and two tier flags: `fn_failure_requires_absolute_cluster_for_red` (a false-negative failure means the misses are untrustworthy: RED stands only when a cluster contains an absolute point, any other non-normal pattern becomes RETEST) and `unusable_when_fp_and_fn_fail` (both indices failed: the presses carry no information, RETEST regardless of pattern). Originally proposed from persona simulation; retained as a provisional prior by owner approval in protocol 1.5.0 below. | Fatigued and inattentive healthy eyes: false RED roughly halved (26 % → 12 %, 20 % → 7 % in the experiment); random pressers: RED 68 % → 0 %. Cost: about 6 more trials (~15 s) per eye, and patients with scattered defects who also lapse heavily are sent to RETEST instead of RED. Cooperative patients are unaffected. |
| 2026-09-11 | **Central supplement (24-2C-style) added** (protocol config 1.4.0, grid 1.1.0): ten own-selection points inside 10 deg, five per hemifield, weighted to the nasal paracentral region (Hood 2013; Traynis 2014); grid variant `24-2C`; supplement points join clusters within 6.1 deg; two or more non-normal central points in one hemifield are AMBER (`central_supplement.relative_amber_min_per_hemifield`). Owner's emphasis on the central 10 deg. | A ~4 deg paracentral scotoma that the plain 24-2 sees as one absolute point (AMBER) is resolved as a 3-point cluster (RED). Adds about 25 s per eye; healthy-eye main test now ~4.3 min instead of the prompt's 4 min target. `central_supplement.enabled` turns it off per deployment. |
| 2026-09-11 | **Hill-of-vision table 1.1.0 proposed** (`hill_of_vision.json`): a 0.25 log fovea-to-parafovea step plus 0.033 log/deg (about 0.33 dB/deg, the published Humphrey normal fall-off, Heijl, Lindgren & Olsson 1987), replacing the prompt's 0.06 log/deg. The 1.0.0 values are kept in the file under `previous` for reprocessing. Prompted by the owner's observation that central screening stimuli looked too faint while the periphery saturated the device. Accepted as a provisional prior in protocol 1.5.0 below; browser-specific normative validation remains open. | Central screening levels about 1.8x brighter; peripheral levels now inside the device range for healthy eyes of any age (no `range_limited` on normals; the 21-degree row no longer comes out absolute on a healthy eye). Generalised depression is absorbed by the anchor and screens GREEN with a raised C_f. Sensitivity to the fixture defects unchanged because fixtures are defined relative to the model. Still a placeholder until the normative study. |
| 2026-09-11 | **Blind-spot-adjacent points P26/P35 excluded from tier counts** (`tier.exclude_blind_spot_adjacent_from_counts = true`). Confirmed. | They are tested and drawn on the map but do not count towards the non-normal or absolute totals, as in the Humphrey Glaucoma Hemifield Test. |
| 2026-09-11 | **Owner-approved provisional development protocol 1.5.0.** Saved 150 mm display calibration, stationary maximum feasible eye-specific offset, labelled reduced fields, default plain 24-2 and a separate custom central research protocol; incomplete and inconsistent evidence stays unresolved. Retain FN gate and add FP-failure RETEST gate. All levels/cutoffs are priors pending paired SAP data; fundus fusion deferred. | Corrects clipping and invalid catch evidence. After the final full-headroom FN correction, in 150 seeded simulations adding the FP gate moved 64/150 random-presser false RED results and 6/150 typical nasal-step RED results to RETEST. The earlier decision discussion used interim catch eligibility (48 and 5 respectively). These are simulated workflow effects, not specificity/sensitivity estimates. See Astra-audit.md and the regenerated report for limitations. |
| 2026-09-12 | **Target hardware and geometry (protocol 1.6.0).** Primary target: a vision centre with a 23.5–24″ or larger 16:9 IPS monitor at 1920×1080 or more, brightness 100 %, automatic modes off. Viewing distance 380 → **350 mm** with a documented **±30 mm** tolerance; fixation **centred** (`setup.max_gaze_yaw_deg = 0`); a **5 mm inner margin** inside the calibrated bounds (`setup.inner_margin_mm`). | At 380 mm the ±21° rows sat within 1–2 mm of the panel edge on 23.8–24″ and did not fit a 23.5″ at all; at 350 mm they fit with 10 mm to spare (5 mm after the margin). A ±30 mm head position moves the outer points by up to ±2° and the spot area by ±20 %, inside the 0.6 log margin, so distance is a tolerance to state, not a precision to enforce (a distance card, not a chin rest). The maximised offset gained nothing for the plain 24-2 and put the 27° nasal points 31–43° off the panel axis depending on monitor size; centred fixation makes the delivered geometry identical on every panel. No simulation cell changed (the reference screen already fitted everything). |
| 2026-09-12 | **Background 10 % → 5 %; C_max 9 → 19** (`background_fraction`, `c_max_device`); dark-step check 2–10 % → 1–5 % (`device_check.dark_step_linear`). Chosen without a luminance meter: the absolute level is taken from the panel specification at 100 % brightness (about 12–17 cd/m² on a 250–350 cd/m² monitor, near the Humphrey bowl's 10 cd/m²). | Doubles the ceiling (+3.2 dB). A 70-year-old with an anchor of 0.25 has 2 locations at the ceiling instead of 30; a healthy eye is `range_limited` only with an anchor of about 0.6 or more at 45 y. Measured cost (150 seeded runs, age 45): `temporal_wedge` (0.9–1.1 log loss on the 21° ring) detection in the typical persona 94 % → 74 %, because that ring is now screened at the intended +0.6 log margin instead of at the old ceiling and the typical persona's lapse-inflated anchor (+0.3 log) leaves those points at the edge of detection; the ideal persona stays at 97 %, and the other focal fixtures are unchanged (nasal step 95 %, arcuate 91 %). Healthy fatigued false abnormal 51 % → 52 %; healthy inattentive 54 % → 37 %; random presser 0 % RED with the FP gate. Costs: the room must be controlled (reflection check), the panel's residual black is a larger fraction of the background, and 8-bit graphics give 25 rather than 33 greys in the first log unit above background. |
| 2026-09-12 | **False-negative catch increment 0.6 → 0.3 log** (`reliability_trials.fn_check_increment_log`). | The catch sits 0.9 log (9 dB) above the model threshold, the Humphrey convention. Eligible plain-24-2 locations for an anchor of 0.25: 0 at any age under 1.5.0 → 44 at 45 y and 24 at 70 y; mean FN checks per eye in simulation 6.6 → 13.2, so the retained FN gate now has evidence to act on. On its own it moved no matrix cell by more than 2 points. |
| 2026-09-12 | **Anchor staircase rules** (`anchor`): two warm-up presentations that must be seen (a warm-up miss is re-presented, not a reversal; two misses → ascend); coarse 0.3 descent, then fine 0.15 steps in both directions; four reversals with C_f from the last three; at most 20 presentations; a `high` result is repeated once, so `high` now means high on both attempts and is reported as a finding ("central sensitivity reduced") with a caveat on the interpretation and on a GREEN action sentence; levels quantised to what the 8-bit panel renders at the session gamma, and C_f computed from the presented values. | A blink on the first spot no longer sends the whole eye to maximum brightness (under 1.5.0 it gave C_f 2.4 `high`, and a lapse on the second spot gave C_f 1.2 labelled `ok`). About four extra presentations per eye. Typical-persona mean anchor for a true 0.15: 0.33 → 0.29; the residual lapse bias during the coarse descent is the next anchor item. Normal/typical GREEN 87 % unchanged. |
| 2026-09-12 | **Central-10° AMBER rule applies to the plain 24-2** (`central_supplement.description`, §5.9 rule 7). | The code had applied it to every test since 1.4.0 while the description said "central protocol only"; the owner kept it: two relative points among the six standard points inside 10° in one hemifield are AMBER on the plain 24-2. Negligible cost for cooperative patients, a few percent AMBER in fatigued or inattentive ones (already in the matrix). Unit test added. |
| 2026-09-12 | **Recorded reference length validated as the record's own value** (`validation.ts`), not compared with today's constant. | A future change to `setup.reference_length_mm` can no longer reject a device's whole queued sync. |
| 2026-09-12 | **Anchor bracket estimator** (`anchor.estimator = "bracket"`, `bracket_confirmations = 2`, `max_presentations = 24`; replaces the four-reversal mean chosen earlier the same day). The staircase stops when the dimmest level seen twice sits one fine step above the brightest level missed twice; C_f is the log midpoint. | A single lapse or stray press cannot move the estimate, only delay it. Simulation (150 seeded runs, true anchor 0.15): ideal persona mean 0.166 / median 0.173; typical persona (4 % lapses) mean 0.26 / median 0.21, against 0.29 with the reversal mean and 0.33 under 1.5.0. About 11.5 anchor presentations per eye on average (7 under 1.5.0). `temporal_wedge`/typical detection recovers from 74 % to 83 % in the report's seeds (the cell varies by ±5 points with the seed set); `arcuate`/ideal RETEST falls from 10 % to 1 % together with the demonstration change below. |
| 2026-09-12 | **Age-scaled demonstration contrast** (`demo.reference_foveal_contrast 0.15`, `reference_eccentricity_deg 16`, `margin_log 1.0`, `contrast_min 4`; replaces the fixed C = 4). | The practice spots sit 1.0 log above the expected threshold at 16° for a normal fovea of the patient's age: about 9 at 45, 11 at 60, 13 at 70, 16 at 80. A 70-year-old with a modest anchor (0.4) had ~1 dB of margin on a comprehension check under the fixed value; it is now ~6 dB. Simulation: `arcuate` ideal/typical detection 90/91 % → 99/97 % because the demonstration no longer fails on sensitivity; `elderly_cataract` healthy GREEN 69 % → 78 %. |
| 2026-09-12 | **Display heterogeneity accepted.** One monitor model per fleet is not achievable; models will vary between sites and over time. | The per-display calibration every test carries (ruler and corner geometry, technician gamma match, model and brightness setting in the profile name) is what makes displays comparable; the display is a covariate in validation, not a fixed factor; the phone checks in `docs/validation-plan.md` are done once per model. |
| 2026-12-23 | **Second demonstration attempt moved to the four central points** (`demo.retry_eccentricity_min_deg 4`, `retry_eccentricity_max_deg 4.5`, protocol config 1.7.0). The first attempt, the pass mark (4 of 5), the contrast and the gross check after two failures are unchanged. | About 40 % of simulated clinic eyes with moderate or worse loss failed both attempts and got no field, because practice spots fell in blind areas. In 595 real fields with simulated cooperative patients, referral after a completed test rises from 55 to 68 % and failure of both attempts falls from 43 to 30 %; normal eyes are unchanged within noise (referred 12 and 13 %). Cost: these eyes now take the full test, so the mean time per eye rises from 3.4 to 4.4 minutes in moderate or worse loss and from 3.5 to 6.3 in tunnel, island and half-field patterns. Not known: how often a real patient who does not understand the task passes the easier retry; watch this in the pilot. Evidence: `studies/README.md` section 2. |
| 2026-12-23 | **The two points beside the blind spot are no longer shown** (`P26`, `P35`; protocol config 1.8.0). Owner: the number of points is not fixed; evidence decides it. | They never counted towards a result. In simulation with real fields, leaving them out changed no outcome beyond noise and saved about 0.4 minutes per normal eye. Older tests keep them on the map and in rescoring. |
| 2026-12-23 | **Ten extra central points become part of the standard test** (`default_pattern = "24-2-custom-central"`, protocol config 1.8.0). Owner: if published work says the centre needs more points, use more. The points themselves and all tier rules are unchanged; plain 24-2 stays selectable. | For: in eyes with mild glaucoma, 22 central points found upper central loss better than 12 (area under the curve 0.85 against 0.75), with no gain below on one of the two plots (Nishijima 2024); a review of eight studies found more central defects with the extra points (Jin 2025); 10-2 tests show defects in many eyes with a normal 24-2 (De Moraes 2017). Against: at matched specificity the 12 points of the 24-2 did as well as a full 10-2 (Wu 2018), and one direct comparison found no significant gain (Phu 2020). Those studies used threshold tests and other coordinates. In simulation with real normal fields: normal eyes referred 14 against 13 % (noise), central defects 7° wide referred 76 against 57 %, 4° wide 37 against 28 %, and 0.2 minutes more per normal eye than 1.7.0 after both changes. Cost: tired normal eyes are referred more often (43 to 49 %; RED 17 to 24 %). Evidence: `studies/real-fields/results/points.md` and `protocol-1.8.0.md`. |
| 2026-12-23 | **RED needs 7 non-normal or 3 absolute points, not 6 or 2** (`tier.red_non_normal_min`, `tier.red_absolute_min`, protocol config 1.9.0). Owner decision. Clusters, all AMBER rules and all reliability rules are unchanged. | The old limits were set for fewer points and were kept when ten were added in 1.8.0. In simulation with real normal fields, tired normal eyes called RED fall from 34 to 26 %. Who is referred does not change, because the eyes concerned become AMBER; in moderate or worse loss that is at most 1 % of eyes. **Price: small deep defects are more often a routine referral than a referral within two weeks.** This includes two neighbouring absolute points. Called RED: central defects 7° wide 42 to 27 %, early loss 43 to 35 % (real fields, cooperative patients); three-point nasal step 89 to 74 % (invented field, typical patient), all still referred as often as before. A rule that keeps two connected absolute points RED would restore most of this (next row). Fewer repeats of seen points, and a quick part followed by detail, were studied at the same time and are not adopted. Evidence: `studies/real-fields/results/tired.md`. |
| 2026-12-23 | **Two connected absolute points are RED** (`tier.red_connected_absolute_min = 2`, protocol config 1.10.0). Owner decision, the same day as 1.9.0. Connected means neighbours in one hemifield, as for clusters. After a failed false-negative check the older, stricter rule still applies: only a cluster of three with an absolute point is RED. The report names such points instead of calling them isolated. | Real defects are connected; chance misses are usually apart. In simulation it restores most of what 1.9.0 took from small deep defects (7° central defects called RED: 42 % in 1.8.0, 27 % in 1.9.0, 40 % now) and tired normal eyes called RED stay at 26 %. Early loss called RED recovers little (43, 35, 37 %). Who is referred does not change. The rule was thought of after the 1.9.0 result was seen. Evidence: `studies/real-fields/results/tired.md`. |
| 2026-12-24 | **Fixation losses and three pauses are warnings, not a reason for RETEST** (`reliability.warning_only`, protocol config 1.11.0). Owner decision. The limits (20 %, three pauses) and the pauses themselves stay. The fixation warning on the result and in the PDF now appears above 20 %, not 50 %. The pause rule had to change with it: three pauses for false presses already mean a failed false-positive check, so in practice that rule only added fixation losses. | A high fixation-loss score is often an artefact of the check and says little about the field (Sanabria 1991; Yohannan 2017). Three outside AI reviewers advised it; that is opinion, not evidence. In simulation with cooperative patients, RETEST in normal eyes falls from 13 to 14 % to 9 %, and referral does not change. **Price:** early loss called GREEN rises by 2 points (28 to 30 and 31 to 33 %) and central defects 4° wide by 3 to 4 points; moderate or worse loss does not change. Tired and difficult patients hardly change. **The price is larger in a patient who really cannot hold fixation** (invented fields, `docs/simulation-report.md`, unsteady and searching patients): normal eyes go from almost all RETEST to 94 % GREEN, but small defects are then often GREEN too, mostly instead of RETEST: one paracentral defect 57 to 73 %, a temporal wedge 39 to 47 %, a three-point nasal step 0 to 11 %. Large defects do not change. The result carries the fixation warning in most of these tests. The limits for acceptance (2 points for moderate or worse loss, 5 for early loss) were set before this run. The gain depends on an invented rate of fixation loss. Evidence: `studies/real-fields/results/tired.md`. |
