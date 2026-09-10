# E2E tests

`tests/e2e/` (Playwright, `playwright.config.ts`) tests the built app end to end across Chromium,
Firefox, and WebKit. This file documents two things every spec in this folder depends on: the seeded
accounts/data the tests log in as, and the **simulated-observer test-page contract** — a convention this
test suite defines and depends on, described below so whoever implements the test route/canvas
(`src/routes/(app)/test/[patientId]`, `src/lib/canvas/`) can build against it exactly.

**Status**: these tests are written against `docs/ARCHITECTURE.md`'s route map and `data-testid` list,
not against a working implementation — at the time this suite was written, `src/routes/**` and
`src/lib/canvas/` were still being built out. They are not expected to pass until those are in place and
until the sim-mode contract below is implemented. Treat a failing run as "not implemented yet", check
against this contract, before assuming the test itself is wrong.

## Seed data (`node scripts/seed.mjs`)

The e2e suite assumes a technician account exists: **username `tech`, password `tech123`**, role
`technician`, at a seeded site. `scripts/seed.mjs` is expected to create this (and whatever minimal
`site`/`device` rows the app needs to function) against `DATABASE_URL` before the server starts — see
`.github/workflows/ci.yml`'s `e2e` job. `scripts/seed.mjs` is not part of this test suite's ownership;
if it doesn't exist yet, these tests cannot log in and everything past `workflow.spec.ts`'s first step
will fail there, not later.

## The `?sim=1` simulated-observer contract

Running a full test session (~90–130 trials, `docs/protocol.md` §7b) by simulating real key presses in
Playwright would make the suite slow and — worse — would make `randomisation.spec.ts` and
`timing.spec.ts` depend on Playwright's own input-injection timing rather than the thing they're actually
trying to test. Instead, the test page supports a **simulated observer** mode, driven by the pure
`SimulatedObserver` class that already exists for exactly this purpose
(`src/lib/psychophysics/simulation/observer.ts`, `harness.ts`) — the same code the psychophysics test
suite uses to validate scoring logic against synthetic fields.

**Activation**: the test page (`/test/[patientId]?step=...`) checks for `?sim=1` in the URL. When
present, instead of waiting for real pointer/key/touch input, each presented trial's outcome (seen/not
seen, response latency) is decided by a `SimulatedObserver` running inside the page, using `FIELDS.normal`
(`src/lib/psychophysics/fixtures/fields.ts`) as the ground-truth field unless a `?field=` override is
given (see below) — i.e. sim mode drives the *same* `TestRunner`/canvas presenter loop production code
uses, just with a synthetic decision-maker standing in for the patient, so timing and randomisation
behaviour is representative of a real session.

**Query parameters** (all only meaningful together with `?sim=1`):

| Param | Meaning | Used by |
|---|---|---|
| `sim=1` | Activate simulated-observer mode. Required for every other param below. | all sim-mode tests |
| `field=<name>` | Ground-truth field, any `FieldName` in `src/lib/psychophysics/fixtures/fields.ts` (`normal`, `arcuate`, `nasal_step`, `hemianopia`, `random_noise`, ...). Defaults to `normal`. | `scenarios.spec.ts` |
| `persona=<name>` | Observer persona from `src/lib/psychophysics/simulation/personas.ts` (`ideal`, `typical`, `anxious`, `unsteady_fixation`, `saccadic`, `fatigued`, `slow`, `elderly_cataract`, `inattentive`, `non_responder`, `random_presser`). Defaults to `ideal`. | `scenarios.spec.ts` |
| `behaviour=<name>` | Front-end driver producing real key events: `none`, `constant_tapper`, `rhythmic`, `late`, `irritated`, `double_press`, `half_only`. See docs/simulation-model.md section 6. | `scenarios.spec.ts` |
| `fast=1` | ISI 80 ms and response windows scaled by 400/1500 (stimulus duration unchanged). Not for the timing test. | `scenarios.spec.ts`, `workflow.spec.ts` may use it |
| `eye=OD|OS` | Eye to test; the eye step is auto-completed in sim mode. | all sim-mode tests |
| `seed=<n>` | Observer RNG seed for a reproducible scenario (the runner's own seed stays random, as in production). Defaults to 42. | `scenarios.spec.ts` |

The earlier `presentations=<n>` idea was dropped: a full 24-2C run already presents 130-170 stimuli, and
`timing.spec.ts` now samples one complete run per eye (>= 120 stimulus presentations) instead of looping.

**Exposed state**: while (and after) a `?sim=1` run, the page must set `window.__perimetry` to:

```ts
interface PerimetryTestGlobal {
  /** Mirrors TestRunner.presentations verbatim — grows as the run progresses. */
  presentations: PresentationRecord[];
  /** Set once the run reaches the result step; undefined before that. */
  result?: TestResult;
}
```

(`PresentationRecord`/`TestResult` from `src/lib/psychophysics/types.ts`.) This is the only piece of
test-only surface area this suite asks for — everything else is driven through the same `data-testid`
elements (`tests/e2e/selectors.ts`) a real technician uses. `randomisation.spec.ts` derives each stimulus
trial's quadrant itself (via `gridForEye('OD')`/`quadrantOf` from `src/lib/psychophysics/grid.ts`,
imported directly — pure logic, safe to import from a test file) from `presentations[i].pointId`, rather
than asking the page to expose quadrant directly, to keep the exposed surface minimal.

Sim mode should still write a real `TestBundle` to Dexie/the sync queue like a normal session, and still
run the actual `TestRunner`/canvas presenter loop end to end — the point of `?sim=1` is to replace *who*
supplies each answer, not to bypass persistence, since `offline.spec.ts` and `workflow.spec.ts` both rely
on a sim-mode test producing a normal, syncable result.

**Timing is real for the stimulus, accelerated for everything else.** `timing.spec.ts` needs genuine
rAF-measured onset/offset for the 200ms stimulus presentation itself, so sim mode should still render
each stimulus for its real, full configured duration. It does **not** need to wait out the real
inter-stimulus interval (600–1400ms of nothing shown) or a full 1500ms response window for a trial the
synthetic observer has already decided is a miss — those are dead time from a rendering-correctness
point of view, and waiting them out in real wall-clock time would make every other sim-mode test
(`workflow.spec.ts`, `offline.spec.ts`, `randomisation.spec.ts`) take minutes per run for no benefit. So:
under `?sim=1`, compress the ISI to a short fixed delay (tens of milliseconds is enough to let a frame
paint) and, once the synthetic observer's decision is known, do not wait out the remainder of the real
response window before moving on — advance as soon as the decision and (if "seen") its synthetic latency
have elapsed. A normal ~100–130 trial test should then complete in well under a minute; this is what
makes running several full sim tests per spec (`randomisation.spec.ts`) practical.

**Device check is auto-completed, not simulated per-step.** The device-check screen (`step=check`)
asks for inherently human-judged input (a gamma-matching slider, a subjective dark-step read, an
eyeballed viewing angle) that a synthetic observer cannot meaningfully answer, and stepping through 6
UI-driven sub-steps in every e2e run would make the suite slow without testing anything the psychophysics
unit tests don't already cover more directly. So under `?sim=1`, the test page should skip straight past
`step=check` with fixed, passing synthetic values (e.g. a nominal diagonal matching whatever `ScreenSpec`
the harness/browser reports, `gammaUsed` around 2.2, `darkStepsOk`/`angleOk`/`ambientOk` all `true`) and
land on the first canvas step (`step=demo`) already past device check — `session_check` still gets a real
row (with those synthetic values recorded, so a report reader can tell this was a sim run rather than a
real device check), it is just never rendered as an interactive UI step. `tests/e2e/workflow.spec.ts`
does not interact with any `check-*` selector for this reason; it goes directly from clicking
`start-test-OD`/`start-test-OS` to waiting for `test-canvas`/`result-tier`.
