# Simulation model (bootstrap guide)

How the tool is exercised without patients, what the model contains, what it deliberately leaves out, and
how to extend it. Read this before changing anything in `src/lib/psychophysics/simulation/`,
`src/lib/psychophysics/fixtures/`, or `tests/e2e/scenarios.spec.ts`.

## 1. Three layers, one engine

Everything runs the same protocol engine (`TestRunner`, `src/lib/psychophysics/runner.ts`), so a rule
change is measured identically at every layer.

| Layer | What stands in for the patient | Where | Runs in |
|---|---|---|---|
| Headless harness | `SimulatedObserver` with a virtual clock | `simulation/harness.ts`, `harness.test.ts`, `matrix.test.ts` | `npx vitest run src/lib/psychophysics` (seconds) |
| Front-end scenarios | The same observer, plus behaviour drivers that fire real key events through `src/lib/canvas/input.ts` while the real canvas loop presents stimuli | `src/routes/(app)/test/[patientId]/+page.svelte` (`?sim=1`), `tests/e2e/scenarios.spec.ts` | Playwright, chromium, about 2 minutes per scenario with `fast=1` |
| Timing | The observer only; stimulus timing measured by the frame clock in a headed browser | `tests/e2e/timing.spec.ts` | `RUN_TIMING=1 npx playwright test --project=timing-headed` |

`npm run simulate:report` runs the full persona x field matrix and writes `docs/simulation-report.md`.
`SIM_RUNS=<n>` sets runs per cell (default 150).

## 2. The visual field: threshold maps (`fixtures/fields.ts`)

A field is a map from point id to a **log10 threshold elevation** relative to a normal hill of vision,
with `Infinity` for an absolute defect and an optional uniform depression:

```
log10 T(point) = log10 C_f,true + slope(age) * eccentricity + elevation(point) + uniform
```

`slope(age)` and the fovea-to-parafovea step are the same hill table the protocol uses
(`hill_of_vision.json`, 1.1.0: 0.25 log step + 0.033 log/deg), so a "normal" field is, by construction,
exactly what the screening level expects. The default true foveal contrast is 0.15.

Fields are keyed by the 24-2 point ids (`P01`-`P54`, OD frame, +x temporal). Central supplement points
(`C01`-`C10`) inherit the elevation of the nearest main-grid point unless the fixture sets them explicitly
(`single_paracentral` does, to stay a single point; `small_paracentral_scotoma` does not, so the supplement
resolves it as a cluster).

Families (`FIELD_FAMILIES`): control (normal, random noise, generalised depression), glaucoma (nasal step,
arcuate, paracentral, temporal wedge, double arcuate, concentric, tunnel, central island), neuro (hemianopia
with and without macular sparing, quadrantanopia, altitudinal), retinal (central scotoma, ring scotoma,
scattered), and archetypes from Kim et al. 2024 (24-2) and Wang et al. 2020 (10-2): superior depression
(ptosis), total loss, superonasal and inferonasal central loss. Each fixture carries `expectedTiers` and a
description; `docs/prior-art.md` lists the sources.

## 3. The patient: observer model (`simulation/observer.ts`)

For every trial the observer returns a response latency or `null`:

1. **Eye position.** Gaussian jitter (`fixationJitterSdDeg`) plus, with probability `saccadeProbability`,
   a saccade of `saccadeAmplitudeDeg` in a random direction. The stimulus is evaluated at its *retinal*
   position, i.e. the nearest grid point within 4.5 deg of (stimulus - eye displacement).
2. **Blind spot.** If the retinal position falls inside the observer's blind spot (centre at the expected
   location plus an optional offset, radius 2.6 deg), the response probability is `fixationLossRate`.
   Fixation checks therefore produce fixation losses both from the baseline rate and, naturally, from a
   displaced eye.
3. **Detection.** Otherwise `p = fp + (1 - fp - lapse) * Phi((log10 C - log10 T) / sigma)`. `sigma` is the
   psychometric slope (0.12 log for the ideal observer, 0.15 typical, 0.22 for media opacity). A
   size V-equivalent spot (gross check) lowers `log10 T` by `largeStimulusGainLog` (0.6).
4. **Blanks** are answered with probability `fp`.
5. **Lapses and latency** may vary with trial index (`lapseRateAt`, `latencyAt`) to model fatigue.
6. **Latency** is gaussian (`latencyMeanMs`, `latencySdMs`, floor 120 ms); a latency beyond the response
   window is a miss.
7. **Spurious presses** outside any window happen with probability `spuriousPressRate` per trial.

## 4. Personas (`simulation/personas.ts`)

| Persona | What it models | Key parameters |
|---|---|---|
| ideal | Attentive, steady, fast | fp 2 %, lapse 2 %, FL 5 %, latency 380 +- 90 ms |
| typical | Ordinary first-time patient | fp 4 %, lapse 4 %, FL 10 %, jitter 0.5 deg, latency 450 ms |
| anxious | Trigger-happy | fp 30 %, spurious 20 %/trial, latency 300 ms |
| unsteady_fixation | Cannot hold fixation | jitter 1.5 deg, FL 30 % |
| saccadic | Searches for the spots | saccade 6 deg on 25 % of trials, FL 35 % |
| fatigued | Tires over the run | lapse 3 % to 25 % by trial 120, latency 420 to 750 ms |
| slow | Slow reactions | latency 1100 +- 300 ms |
| elderly_cataract | Media opacity | sigma 0.22, latency 600 ms, lapse 6 %; pair with `generalised_depression` |
| inattentive | Constant inattention | lapse 20 % |
| non_responder | Never presses | lapse 100 % |
| random_presser | Presses at random | fp 60 %, lapse 40 %, FL 60 %, spurious 40 %/trial |

These are caricatures chosen to stress the reliability and tier rules. They are not measured
distributions; the validation study (docs/validation-plan.md) is where real behaviour gets estimated.

## 5. Time (`simulation/harness.ts`)

The harness advances a virtual clock: each trial costs ISI + stimulus duration + (response latency, or the
full window on a miss); the ISI restarts from the response time as the presenter does. Instruction audio
between phases is charged at 3 s, a pause at 12 s, the optional rest at 10 s. `mainDurationMs` isolates the
main screening test (protocol 4.6) from the demonstration, anchor and blind-spot phases.

## 6. Front-end scenarios (`?sim=1`)

The test page accepts `sim=1&persona=<name>&field=<name>&behaviour=<name>&seed=<n>&fast=1&eye=OD|OS`.
In sim mode the eye step and device check are completed with nominal values (gamma 2.2, all checks OK,
23.8 inch diagonal unless a device record exists) and the run starts without a click. The observer above
decides *whether* the patient sees a stimulus; a **behaviour driver** decides *what the hands do*, by
dispatching real `keydown` events:

| Behaviour | Driver |
|---|---|
| none | press after the observer's latency |
| constant_tapper | press every 350 ms regardless of the display |
| rhythmic | press every 2 s regardless of the display |
| late | observer latency + 1200 ms (misses windows, fails the demonstration) |
| irritated | normal for 40 trials, silent for 20, then a burst of six presses, then normal |
| double_press | a second press 150 ms after each response |
| half_only | responds only to stimuli on the right: misunderstood instructions; looks like a left hemianopia |

`fast=1` sets the ISI to 80 ms and scales every response window and driver interval by 400/1500. The
stimulus duration is never changed, so frame-clock timing in the presentation rows stays real; the runner's
telemetry keeps the protocol's nominal ISI and window values. `window.__perimetry` exposes
`{ presentations, result, scenario }` for the tests.

## 7. What the model does not capture

- Eccentric fixation in central scotoma (the observer keeps the fovea at the centre).
- Learning across sessions, and the first-test effect in particular.
- Pupil size, media scatter beyond a shallower psychometric slope, and display variance beyond the gamma
  and diagonal entered at the device check.
- Real audio timing, and the latency of a physical button or Bluetooth clicker.
- Correlated attention (a distracted minute), other than the fatigue and irritated caricatures.

## 8. Reading the results (`docs/simulation-report.md`)

- **Specificity** is the `normal` and `random_noise` rows. RED there is a false alarm. RETEST is a repeat,
  not a referral. With the 1.4.0 rules a healthy eye is never RED for cooperative personas; lapse-heavy
  personas (fatigued, inattentive) still reach RED in roughly a fifth of runs, because a screening test with
  two or three presentations per point cannot separate a 20 % lapse rate from scattered loss, and the
  false-negative index (about 11 checks per eye) only catches part of it.
- **Sensitivity** is the defect rows. Dense loss is RED in 90-100 % of runs for every cooperative persona,
  via the main test when the demonstration passes and via the gross field check when it does not. Focal
  three-point defects are RED or AMBER in 90 %+ of ideal and typical runs.
- **Difficult personas** mostly end in RETEST: unsteady fixation and searching eyes through fixation losses,
  anxious pressers through false positives. That is the intended failure mode: repeat, or refer for formal
  perimetry, rather than a wrong tier.
- **Duration.** A healthy eye's main test averages about 4 minutes with the standard grid, 15 % blanks and
  12 % false-negative checks; defect fields about 4.5 to 5 minutes. Disabling the central supplement
  (`protocol.central_supplement.enabled`) saves about 25 s; the reliability trials cost about 27 s.
- **Known limits** (decision log, protocol.md section 8): total loss is indistinguishable from a
  non-responder; a patient who reports only one side looks like a hemianope; healthy eyes over 60 saturate
  the device range under the placeholder hill table until normative data replace it.

## 9. How to extend

- **A new field:** add a `SyntheticField` to `FIELDS` (elevations by point id; use `pointsWhere`/`elev`),
  add it to a family in `FIELD_FAMILIES`, give it `expectedTiers`, and add an assertion in
  `matrix.test.ts` if it is a sensitivity or specificity claim. Cite the source in `docs/prior-art.md`.
- **A new persona:** add to `PERSONAS` with a one-line description; the report picks it up automatically.
- **A new behaviour:** add a branch in `setupSimulation()` in the test page and a scenario row in
  `tests/e2e/scenarios.spec.ts`; document it in the table above and in `tests/README.md`.
- **A protocol constant:** change `src/lib/config/*.json`, bump its `version`, add a decision-log row in
  `docs/protocol.md`, run `npx vitest run src/lib/psychophysics` and `npm run simulate:report`, and commit
  the regenerated report with the change so the effect is on record.

## 10. Bootstrap checklist for a new deployment

1. `npm run simulate:report` on the current config and read the `normal` row: it is the floor for
   specificity before any real data.
2. Run the normative study (docs/validation-plan.md), replace `hill_of_vision.json`, bump its version.
3. Reprocess the study's raw presentations under the new config (`POST /api/reprocess`) and compare with
   the simulation; where they disagree, fix the model first (observer parameters, foveal contrast), then
   the protocol.
4. Re-run the matrix and the scenario e2e suite; update the decision log.
