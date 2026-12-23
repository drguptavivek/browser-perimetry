# E2E tests

`tests/e2e/` (Playwright, `playwright.config.ts`) tests the built app end to end across Chromium,
Firefox, and WebKit. This file documents two things every spec in this folder depends on: the seeded
accounts/data the tests log in as, and the **simulated-observer test-page contract** — a convention this
test suite defines and depends on, described below so whoever implements the test route/canvas
(`src/routes/(app)/test/[patientId]`, `src/lib/canvas/`) can build against it exactly.

**Status**: the suite passes against the current implementation on Chromium (`workflow`, `offline`,
`randomisation`, the 15 patient scenarios in `scenarios`, and the `samples` gallery); CI runs Chromium,
Firefox and WebKit. `timing.spec.ts` is opt-in and headed (`RUN_TIMING=1 npx playwright test
--project=timing-headed`). The sim-mode contract below is implemented by
`src/routes/(app)/test/[patientId]/+page.svelte`; change the two together.

| Spec | What it proves |
|---|---|
| `workflow.spec.ts` | Register a patient, run a simulated OD test, sync, open the report. |
| `offline.spec.ts` | Log out, log in offline against the cached credential, run a test offline, sync once back online without duplicating. |
| `randomisation.spec.ts` | Three full runs: quadrant rule, fixation-check gap, blank and false-negative rates within bounds. |
| `scenarios.spec.ts` | Fifteen persona / field / behaviour combinations through the real page, each with an expected tier set. |
| `samples.spec.ts` | Screenshots every sample report to `samples/png` and writes `samples/index.html` (run via `npm run samples`). |
| `timing.spec.ts` | Headed only: measured stimulus onset-to-offset within tolerance of 200 ms. |

## Seed data (`node scripts/seed.mjs`)

The e2e suite logs in as **username `tech`, password `tech123`**, role `technician`, at the seeded site.
`scripts/seed.mjs` creates that account (plus `supervisor`/`super123` and `admin`/`admin123`) and the
site and device rows against `DATABASE_URL` before the server starts; `playwright.config.ts` runs
`node build` on `./data/e2e.db` or reuses a server already listening on :3000, so a manual `npm start`
with the same `DATABASE_URL` is shared with the tests. CI seeds in the `e2e` job.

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
| `seed=<n>` | Fixes both the simulated observer and the runner's trial order, for a reproducible scenario. Without it the observer uses 42 and the trial order stays random, as in production. | `scenarios.spec.ts` |

The earlier `presentations=<n>` idea was dropped: a full 24-2C run already presents 130-170 stimuli, and
`timing.spec.ts` now samples one complete run per eye (>= 120 stimulus presentations) instead of looping.

**Exposed state**: while (and after) a `?sim=1` run, the page must set `window.__perimetry` to:

```ts
interface PerimetryTestGlobal {
  /** Mirrors TestRunner.presentations verbatim — grows as the run progresses. */
  presentations: PresentationRecord[];
  /** Set once the run reaches the result step; undefined before that. */
  result?: TestResult;
  /** The persona, field, behaviour, seed and fast flag the page resolved from the query string. */
  scenario?: { persona: string; field: string; behaviour: string; seed: number; fast: boolean };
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
land on the canvas step (`step=run`) already past device check — `session_check` still gets a real
row (with those synthetic values recorded, so a report reader can tell this was a sim run rather than a
real device check), it is just never rendered as an interactive UI step. `tests/e2e/workflow.spec.ts`
does not interact with any `check-*` selector for this reason; it goes directly from clicking
`start-test-OD`/`start-test-OS` to waiting for `test-canvas`/`result-tier`.

### Protocol 1.5.0 audit checks

`display-setup.spec.ts` checks the centred ruler, fullscreen-unavailable fallback, resize invalidation, persisted calibration after reload, and reuse across application users. The non-responder scenario also checks one linked gross recovery and preservation of both records. `display-recovery.test.ts` checks SQLite round trips, duplicate/chained/cross-eye recovery rejection, and that the API rejects any test without display geometry. Presenter unit tests cover interrupted geometry and clipped-trial rejection. These software checks do not validate physical display scale or clinical sensitivity/specificity.

The numeric map uses response codes S/R/M with recorded device-relative levels, not threshold inequalities or SAP dB. `npm run samples` includes an explicitly plain 24-2 example alongside the standard examples with extra central points. `COMPARE_PRIORS=1 npx vitest run src/lib/psychophysics/simulation/prior-comparison.test.ts` regenerates the separate interim-policy comparison at fixed seeds; all attempts remain in its denominator.

## Navigation waits (Firefox)

Firefox commits client-side navigations later than Chromium relative to the `load` event, and the sim page
navigates again during mount. Two waits keep the specs deterministic on all three engines and must stay:
`waitForURL(/\/patients\//)` after `patient-save` before touching the patient page, and
`{ waitUntil: 'commit' }` when opening the `?sim=1` URL (the canvas assertion that follows has its own
timeout). The `unsynced-count` badge renders the store's initial 0 before the Dexie count resolves, so read
it with a retrying `expect`, never with a one-shot `textContent()`. Session cookies are `Secure` only on an
https origin (`ORIGIN`), so the http e2e server works on WebKit too.

## Data durability checks

`bundle-capacity.spec.ts` pushes and reads back 20,000 measured presentations through the production
HTTP server, and finds a patient registered by another device in a fresh browser. `sync-conflicts.spec.ts`
checks the manual-retry panel at desktop/mobile sizes and the expired-session/fresh-login transition.
Start with `npm start`, whose launcher allows a 32 MB request body; direct `node build` uses adapter defaults.

`src/lib/offline/*.test.ts` uses fake IndexedDB to exercise transaction rollback, existing-store upgrades,
acknowledgement integrity, retries, concurrent saves and ownership boundaries. To exercise PostgreSQL
repositories, set `DATABASE_URL` to a disposable PostgreSQL database and run
`npx vitest run src/lib/db/client.test.ts src/lib/db/postgres.test.ts src/lib/server/exports/rows.test.ts`.

September 15 local result: 23/24 focused browser checks passed. Cached WebKit rejects offline `reload()`
with an internal error, also reproduced in a standalone service worker returning static HTML. The
offline test is still enabled; no browser download, skip, or weakened assertion was used to hide it.
