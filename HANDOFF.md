# Handoff

Updated 2026-12-24. **This first part is current. Sections 1 to 16 are history**, kept for the reasons and evidence behind past
changes; where they disagree with this part, this part is right.

`README.md` says what the tool is and how to run it, `Tech.md` how it is built, `docs/protocol.md` is the clinical protocol with
its decision log, and `CLAUDE.md` holds the rules for automated agents.

## Current state

- **Purpose.** Screening for visual field loss in vision centres, on an ordinary PC monitor, in one visit. Second use: known
  glaucoma. Few false referrals matter most, accuracy comes before speed, and moderate or worse loss must not be missed.
- **Live protocol: 1.11.0.** 62 points (the 24-2 without the two points beside the blind spot, plus ten central points).
- **No patient has been tested.** Every accuracy figure is a simulation: real Humphrey fields, assumed patient behaviour.
- **Git.** Branch `vg-work/simulation-study`, ahead of `main` and **not pushed**; no pull request. `main` equals `origin/main` as
  last fetched (`428ca81`). `.claude/` and `.serena/` are untracked on purpose. Never push `vg-work/pre-public-literature-backup`,
  and never use `git push --all` or `--mirror`: that branch contains copyrighted papers.

| Protocol | Change since `main` |
|---|---|
| 1.7.0 | Second practice attempt at the four central points |
| 1.8.0 | 62 points: ten central points added, two beside the blind spot dropped |
| 1.9.0 | RED needs 7 defective or 3 absolute points, not 6 or 2 |
| 1.10.0 | Two connected absolute points are RED as well |
| 1.11.0 | Fixation losses and three pauses are warnings, not a reason for RETEST |

## Read next

1. [`studies/LESSONS.md`](studies/LESSONS.md): what the simulations taught us, on one page.
2. [`studies/README.md`](studies/README.md): every version and trial, refuted assumptions, evidence gaps, open decisions.
3. [`docs/protocol.md`](docs/protocol.md) section 8: the decision log.
4. [`docs/validation-plan.md`](docs/validation-plan.md): how to test on people.

## Recommended next step

**Stop changing rules and run a small pilot.** Three outside AI reviewers and the last session all advised this; the owner has not
yet decided. Starting guesses, not calculated sample sizes: 20 to 30 normal first-time patients, both eyes, repeated the same day,
on one 24 inch IPS monitor; then about 20 glaucoma eyes against Humphrey 24-2. It would show how often patients tire, lose
fixation or fail the practice, how often the anchor ends at the panel minimum, and whether a repeat agrees.

## Decisions waiting for the owner

- Go-ahead for the pilot, and the targets for false referral and detection (5 % and 80 % are provisional).
- Push the branch and open a pull request.
- Practice passed at 3 of 5: more severe loss gets a field (referred 69 to 81 %), but no simulated patient misunderstands the task.
  Add one before deciding.
- What to do with the 30 % of eyes with moderate or worse loss that fail both practice attempts.
- Two points of section 15: a chin rest or 350 mm spacer, and recording pupil size and near lens.
- The full list is in `studies/README.md` section 6. The quick 36-point part and fewer rechecks were studied and are **not adopted**.

## Known limits and gaps

- **1.11.0 has a price.** In a patient who cannot hold fixation, small defects are often GREEN with a warning, where they used to be
  RETEST (figures in the decision log). Technicians must know that such a GREEN is weaker evidence.
- **Known glaucoma:** the brightest spot equals about 12 dB on a Humphrey, so deeper loss cannot be graded.
- **The simulations do not cover** a whole visit (both eyes and the repeat), a patient who misunderstands, a lid or lens rim, or a
  wrong gamma match. Values at the ten central points are filled in from their neighbours.
- **`limits.md`, `assumptions.md`, `proposals.md` and `trade-offs.md`** in `studies/real-fields/results/` describe protocol 1.6.0.
- **Browser tests** of patients use simulation mode, which skips the real screen check.
- **Translations.** Hindi and Marathi need a clinical read; `_meta.reviewed` is still `false`. Strings added or changed on
  2026-12-23 are not back-translated (marked in `docs/translation-review.md`).
- **Not started:** recorded audio, light measurement of a target monitor, checks on real devices.

## Last checks (protocol 1.11.0, 2026-12-24)

| Check | Result |
|---|---|
| `npm run check` | 0 errors, 0 warnings |
| `npm test` | 281 passed, 4 skipped (the PostgreSQL tests) |
| `npm run build`, `npm run simulate:report`, `npm run samples` | passed |
| Playwright, Chromium | 26 passed |
| Playwright, Firefox and WebKit | not run since protocol 1.9.0; last recorded pass is in section 14 |
| PostgreSQL tests, headed `timing`, remote CI | not run |
| `studies/real-fields/run.ts` | `--quick` passed; the full run was stopped to spare the laptop, and only the affected results were made again |

## Working notes

- **Keep the laptop usable.** The owner complained about load. `run.ts` runs four low-priority processes (`CORES`); rerun only the
  script whose input changed, and do not run the study, browser tests and samples together.
- **When a RED or RETEST rule changes, read `docs/simulation-report.md` before and after**, including the unsteady and searching
  patients. Twice the real-field study hid a price that this report showed.
- **Restart the server on :3000 and reload open tabs** after every build, or the service worker shows the old version.
- Run commands are in section 2, environment variables in section 7 and other traps in section 8.

---

# History

## 1. Where things stood on 2026-09-11 (commit `f1edaed`)

The baseline development prompt was implemented at the commit above in the original local history. The protocol 1.5.0 audit fixes described below are included in the public-source publication. Public history excludes the local literature library, so its commit identifiers differ from the original local history.

- **Engine** (`src/lib/psychophysics/`): demonstration gate, gross field check after a failed
  demonstration, foveal anchor staircase, blind-spot mapping, main screening test with interleaved
  fixation checks, blank catches and false-negative checks, point brackets, clusters, reliability, tiers
  with an action sentence, response categories and a provisional unitless weighted defect score, an interpretation line, and
  reprocessing of any test under any config version.
- **App**: full-screen canvas test with rAF timing and measured onset/offset, device check with the
  vanishing-square brightness match and gamma reuse, Dexie offline store with push-only sync, local
  argon2id and OIDC login with offline cached credentials, patient registry, result screen, HTML and PDF
  reports, comparison view, supervisor dashboard, CSV and Parquet exports, nightly backup, Docker
  Compose (app, Keycloak, optional Postgres) and GitHub Actions CI.
- **Simulation**: observer model, eleven personas, synthetic fields including the Kim 2024 and
  Wang 2020 archetypes, the persona x field matrix in `docs/simulation-report.md`, front-end scenario
  tests, and a sample-report gallery (28 scenarios, both eyes).
- **Docs**: protocol, prior art, validation plan, platform matrix, operator guide, FHIR mapping,
  simulation model, architecture, and the external audit with a disposition table.

Historical baseline checks at the original handoff (see section 9 for the current audit implementation):

| Check | Result |
|---|---|
| `npm run check` | 0 errors, 0 warnings |
| `npm test` | 181 tests passing (engine, simulation, server, offline, components) |
| Playwright, chromium | `workflow`, `offline`, `randomisation`, 15 `scenarios`, `samples` all passing |
| Playwright, firefox and webkit | not re-run after the last round of report and sync changes; CI runs all three |
| `timing.spec.ts` (headed, opt-in) | not run in the last session |
| `npm run samples` | 56 report PNGs and JSONs regenerated, gallery at `/samples/index.html` |

The last session's changes, most recent first: randomisation spec rate bounds; readable gross-field
header on the report; session rebuild from a valid server cookie; gross-check overlay and
interpretation line on screen and in the PDF; one symbol size on the map; the audit fixes listed in
`docs/glm_adit.md`; sync remapping of conflicting patient ids; unique sample UHIDs.

## 2. Run it

```bash
npm install
```

```bash
npm run seed
```

```bash
npm run build && npm start
```

Open http://localhost:3000. Accounts: `tech`/`tech123`, `supervisor`/`super123`, `admin`/`admin123`.
`npm run dev` for live reload. The manual server and Playwright share `./data/e2e.db` when started with
`DATABASE_URL=./data/e2e.db`; Playwright reuses a server already on :3000.

After every rebuild, restart the server and reload any open tab. The service worker keeps serving the
previous shell until the tab reloads, which looks like "my change did nothing".

## 3. Rules that must not be broken

The full list is in `CLAUDE.md`. The ones that matter most:

- Patent avoidance: no moving fixation target; no flickering, ring or contrast-pattern stimuli; stimulus
  size never scales with eccentricity; no Bayesian (ZEST-style) thresholding with size scaling.
- One stack, SvelteKit + TypeScript; no Python, Go, WASM or ML, tooling included.
- Ask the owner before deviating from a MUST or changing what a protocol constant means.
- Screening stance: adequate sensitivity, maximum specificity. Prefer specificity in a trade-off.

## 4. Decisions already taken with the owner

All dated 2026-09-11, all in the decision log (`docs/protocol.md` section 8) with their measured effect:

| Decision | Config |
|---|---|
| Demonstration gate kept as written; a second failure the same day means "possible severe loss, refer" | none |
| Blank catch-trial rate 8 % to 15 % | protocol 1.1.0 |
| Gross field check after a failed demonstration, Goldmann V-equivalent spots at C_max; severe loss goes RED | protocol 1.2.0 |
| Blind-spot-adjacent points P26/P35 excluded from tier counts | protocol tier flag |
| Central 10 degree supplement (24-2C style), two central non-normal points in a hemifield are AMBER | protocol 1.4.0, grid 1.1.0 |

## 5. Provisional approval and audit follow-up (2026-09-11)

The owner accepted HOV and reliability values as **priors only**, to be finalised against real-world SAP. Plain SAP 24-2 is the primary comparator; 24-2C is an additional protocol direction. Fundus fusion is deferred. Protocol 1.5.0 adds saved per-display 150 mm ruler/corner calibration, stationary eye-specific geometry, explicit reduced fields, valid FN headroom, incomplete-evidence safeguards and one linked gross recovery. The existing FN gate is retained; a failed FP index now forces RETEST. See `Astra-audit.md` for evidence, accepted trade-offs and remaining work.

Remaining clinical design: exact manufacturer-matched central and added temporal coordinates, stronger anchor repeatability criteria, normative location/device distributions, prospective paired SAP endpoints/ROC thresholds and referral urgency for unresolved episodes. The current optional central grid is explicitly labelled custom. No clinical sensitivity/specificity claim is established by simulations.

### Historical proposals, now accepted only as provisional priors

Both are in the code as versioned proposals; each is a one-line revert.

- **Hill-of-vision 1.1.0** (`src/lib/config/hill_of_vision.json`): a 0.25 log fovea-to-parafovea step
  plus 0.033 log/deg replaces the prompt's 0.06 log/deg. Central stimuli about 1.8x brighter,
  peripheral levels inside the device range for healthy eyes. The 1.0.0 values sit under `previous`.
- **False-negative rules 1.3.0** (`src/lib/config/protocol.json`): FN checks 6 % to 12 %, threshold
  33 % to 20 %, a failed FN index gates RED unless a cluster contains an absolute point, and FP plus FN
  failure is RETEST regardless of pattern. Halves false RED in fatigued and inattentive healthy eyes and
  removes it for random pressers; costs about 15 s per eye.

Put the answer in the decision log either way.

## 6. Open work, in suggested order

Audit numbers refer to `docs/glm_adit.md`; keep its disposition table current when closing one.

1. **Sync recovery (M5, M15, H5): closed locally.** Implemented in the September 15 hardening pass; see section 12
   for final validation and scope. Durable per-entity outcomes distinguish scheduled retries from manual conflicts.
2. **Operator-UI localisation (M19): closed**, see section 14.
3. **Postgres runtime (M8): closed locally.** Both URL schemes select a migrated PostgreSQL repository;
   runtime tests exercise real PostgreSQL, not only the schema mirror.
4. **Large bundles (M9): closed locally.** Child inserts are chunked within one transaction. The production
   launcher accepts up to 32 MB by default; the 20,000-presentation HTTP path was exercised on both databases.
5. **Smaller audit items**: M2 byte-deterministic PDF, M17 stale-async races in other `$effect` loaders,
   and the LOW list (L1, L2, L5, L8 to L12, L14 to L22) remain. M16 patient/session-check atomic enqueue
   and M20 online patient search/detail are implemented; final evidence is in section 12.
6. **`.env.example`** could not be written by the automated session (permission rule on `.env*`). The
   intended content is in section 7; create the file by hand.
7. **Recorded audio** for the patient instructions under `static/audio/<locale>/<key>.mp3`; the app
   falls back to speech synthesis today. Hindi and Marathi strings, now covering the operator
   screens too, need a clinical read: `docs/translation-review.md`.
8. **Validation** (`docs/validation-plan.md`): the normative study that replaces the placeholder hill
   table, the agreement study against Humphrey, and the manual platform sign-off in
   `docs/platform-matrix.md`, none of which has started.
9. **Housekeeping**: `Lit/` holds local cited papers and is excluded from public Git history and Docker build context; `tests/e2e/selectors.ts` lists only the ids the suite uses, the full list is in
   `docs/ARCHITECTURE.md`.

## 7. Environment variables (intended `.env.example`)

```bash
# Database. SQLite file path by default; postgres:// and postgresql:// URLs select PostgreSQL.
DATABASE_URL=./data/perimetry.db

# Reserved for future server-side signing. The current session model is an opaque id in the `session`
# cookie (src/lib/server/auth/session.ts) and does not consume this value.
SESSION_SECRET=change-me

# OpenID Connect (Keycloak-compatible). Leave OIDC_ISSUER unset to disable the OIDC routes
# (GET /api/auth/oidc/start answers 501).
OIDC_ISSUER=
OIDC_CLIENT_ID=
OIDC_CLIENT_SECRET=
# Only needed to pin an exact public callback URL behind a reverse proxy; otherwise derived from the
# request origin, which must already be correct (adapter-node's ORIGIN).
OIDC_REDIRECT_URI=
# Claim holding the caller's roles (array, or Keycloak's realm_access.roles).
OIDC_ROLE_CLAIM=roles
# Claim holding the caller's site code (matched against site.code).
OIDC_SITE_CLAIM=site

# Nightly SQLite backup (src/lib/server/backup.ts). BACKUP_ENABLED=1 starts an in-process scheduler at
# boot; scripts/backup.mjs runs one backup on demand regardless.
BACKUP_ENABLED=0
BACKUP_DIR=./data/backups

# Shown in the operator UI.
PUBLIC_APP_NAME=Perimetry
```

`ORIGIN` and `PORT` are adapter-node's own and are set in `docker-compose.yml` and `playwright.config.ts`.

## 8. Gotchas

- **Playwright** is pinned to exactly 1.66.1. Its three browser builds are in `~/Library/Caches/ms-playwright`
  (the owner approved the download on 2026-12-22). Ask before downloading others.
- **Full screen** must come from a real click and may neither succeed nor fail inside embedded browsers.
  The start button races the request against a 1.5 s timeout and offers retry or continue.
- **Geometry** comes from the saved 150 mm ruler and visible-corner calibration; stimuli are rendered for 350 mm (±30 mm tolerance documented in `docs/protocol.md` §1.1), fixation is centred, and nothing is drawn within 5 mm of the calibrated edge. A viewport, zoom, DPR or detected display change stops acquisition; it never silently rescales. Use Change display when the browser cannot distinguish identical monitors.
- **Sim mode** (`?sim=1&persona=&field=&behaviour=&seed=&fast=1&eye=`) replaces the patient inside the
  real page and exposes `window.__perimetry`; the contract is in `tests/README.md` and any change to the
  test page's flow must keep it.
- **Config version** is stamped on every test. Changing a constant without bumping the version makes
  old and new tests indistinguishable; the checklist is in `CLAUDE.md`.
- **The gallery and its inputs** (`samples/`, `static/samples/`) are gitignored. `npm run samples` needs
  the server up on :3000 and rewrites them.
- **Audit disposition** and **decision log** are the two places the owner reads to see what changed and
  why. Update them in the same commit as the change.
- **Randomisation spec bounds** are sized for three runs (plus or minus 4 points on the blank and
  false-negative rates). If the catch rates in `protocol.json` change, update the bounds in
  `tests/e2e/randomisation.spec.ts` too.

## 9. Astra technical audit implementation — 2026-09-11

The owner approved protocol 1.5.0 as provisional priors: plain 24-2 primary, separate custom central research protocol, saved 150 mm ruler/corner calibration, stationary maximum feasible eye-specific fixation offset, labelled reduced fields, retained FN gate and new FP-failure repeat gate. All clinical accuracy claims await paired SAP data. `Astra-audit.md` records findings, decisions, final synthetic trade-offs and remaining work; `docs/validation-plan.md` specifies the validation design.

Changes include whole-stimulus viewport fitting and acquisition aborts on geometry change; actual full-headroom FN catches; unresolved incomplete/anchor/catch evidence; one linked gross recovery; immutable geometry and repeat provenance in SQLite/Postgres migrations, offline storage and exports; and observed-response report wording with a provisional unitless score. Incomplete/mixed gross points remain unresolved. Plain 24-2 and custom central reports have distinct titles.

The final full-headroom correction supersedes the interim simulation counts discussed with the owner: with the FN gate retained, adding the FP gate changes random-presser RED from 64/150 to 0/150, and typical nasal-step RED from 147/150 to 141/150 (six RETEST, one GREEN remains). Reproduce `docs/prior-comparison.json` using `COMPARE_PRIORS=1 npx vitest run src/lib/psychophysics/simulation/prior-comparison.test.ts`. The broad regenerated matrix includes all attempted tests and is not clinical sensitivity/specificity.

Verification on this machine: 212 unit/simulation/server tests pass; type check has zero errors/warnings; production build succeeds. The Chromium scenario matrix, including the linked same-eye gross recovery, and Chromium workflow pass. Chromium/Firefox calibration reuse passes. Firefox automatic sim-step navigation exposed a fixture race (`NS_BINDING_ABORTED`); waiting for navigation commit fixes it. Final Chromium/Firefox workflow and calibration checks pass (4/4), including fullscreen-unavailable fallback and resize invalidation. WebKit did not get past login on the local HTTP server; it is not signed off. Android/iPad/Linux physical-device, multiple-monitor, photometric and photon-timing validation remain outstanding.

The live development server uses `data/e2e.db` on port 3000. Existing data and pre-existing changes are preserved. The owner subsequently authorised public-source publication, excluding all `lit` folders (case-insensitive). The local literature files and original history are retained locally; only the filtered `main` branch is published. Source publication is not an application deployment.

Final report checks: 58 HTML sample reports regenerated and copied to `static/samples`; representative plain, custom-central and gross-only PDFs fetched from the live endpoint and rendered with Poppler. Footer recursion/extra pages, table wrapping and header collisions were corrected. The injected offline queue-write failure rolls back cleanly; Retry saving followed by one linked gross recovery preserves exactly two records (Playwright passed). Final audit recheck found no additional material code defects. Physical-device and clinical validation limitations above remain.

## 10. Session close: public publication and next steps — 2026-09-11

### Published state

- Created the public repository: https://github.com/drguptavivek/browser-perimetry.
- Published only `main`, at `57630c69c14b121d580403731a4b7eeb101172c3`:
  **Improve calibrated perimetry geometry and provisional reliability assessment**.
  Local `main` tracks `origin/main`. This contains the implementation and audit described in section 9,
  plus the existing documentation/CI-comment changes present before the audit.
- Added case-insensitive `lit` directory exclusions to `.gitignore` and `.dockerignore`, and ignored
  `.DS_Store`. Removed the tracked literature PDFs and `.DS_Store` from all 36 published commits.
  A check of the filtered history found no literature paths or database/key/env files; a credential-pattern
  check covered 522 unique blobs. This was a publication check, not a comprehensive security audit.
- Local `Lit/` files remain intact. Branch `vg-work/pre-public-literature-backup` retains the original
  local history through `d24287d`; **keep this backup local and do not push it or use `git push --all`
  or `--mirror`**, because its ancestry contains the excluded papers. Filtering changed commit hashes;
  older hashes in audit evidence refer to this local history.
- Verified GitHub visibility is PUBLIC and its only published branch is `main`, matching local HEAD.
  The working tree was clean after publication. This handoff-only follow-up is not yet committed or pushed.
  No hosted application deployment was performed.

### Remote CI: failed, not signed off

Run: https://github.com/drguptavivek/browser-perimetry/actions/runs/34603212365
at the published commit above.

- **Passed:** unit tests + type check; Docker image build; Postgres schema portability.
- **Browser suite:** 7 failed, 1 flaky, 33 skipped, 19 passed (51.6 minutes).
- **Firefox failures:** `display-setup.spec.ts`, `offline.spec.ts`, `workflow.spec.ts`.
- **WebKit failures:** `display-setup.spec.ts`, `offline.spec.ts`, `randomisation.spec.ts`,
  `workflow.spec.ts`.
- **Chromium flaky:** `offline.spec.ts`.
- Logs show click/navigation timeouts and assertion failures. Root causes have not been diagnosed;
  do not attribute every failure to the previously observed local WebKit login issue. Local passing
  Chromium/Firefox checks in section 9 do not establish that the Linux CI workflows pass.
- The run contains a `playwright-report` artifact. A convenience copy of the failed-job text is at
  `/tmp/perimetry-ci-failed.log` on this machine; re-fetch if absent:
  `gh run view 34603212365 --repo drguptavivek/browser-perimetry --log-failed`.

### Next-session priorities

1. Diagnose the failed browser workflows using the CI traces and screenshots, then reproduce the
   affected paths. Check the Chromium offline flake as well. Make evidence-based fixes and rerun the
   affected tests and remote CI; do not hide failures by skipping browsers or weakening assertions.
   Read `AGENTS.md` first and retain its no-browser-download rule for local tooling.
2. Perform actual-device checks: ruler accuracy, profile reuse, monitor switching, fixed off-centre
   fixation and clipping; then luminance/contrast and stimulus-timing measurements. Android, iPad,
   Linux hardware and multiple monitors are not yet validated.
3. Discuss stronger anchor repeatability and blind-spot confirmation before changing clinical
   constants. These remain unresolved audit items, not already approved numeric changes.
4. Prepare paired SAP **plain 24-2** data collection with prespecified location matching, test order,
   repeat rules and unresolved-result denominators. Keep the custom central protocol separate;
   exact manufacturer 24-2C and additional temporal coordinates remain undecided.
5. Use collected data for repeatability, false-abnormal patterns and ROC operating-point selection,
   then evaluate on held-out patients. All present HOV/reliability/classification settings are priors.
   Fundus-positive prioritisation remains a later objective; the owner's reported fundus sensitivity
   91% and specificity 82% are not validated performance estimates for this test or a combined pathway.

The next-step list was discussed as a recommendation. No CI repair, new protocol adjustment or
clinical validation work was performed after publication in this session.

## 11. Review, owner decisions and protocol 1.6.0 — 2026-09-12

### Review of the methods and of commit `57630c6`

A physics/maths review of the protocol and a code review of the commit (three read-only review agents plus
direct recomputation against `DEFAULT_CONFIG`) found, in order of consequence:

- **F1** The +0.6 log false-negative catch could not be scheduled for any patient with an anchor ≥ 0.25 (zero
  eligible locations at any age; 4 locations for a 60-year-old with 0.15), so the FN index and its tier gate
  existed only for young eyes with a low anchor.
- **F2** The maximised fixation offset gained nothing for the plain 24-2 and put the 27° nasal points 31° (24″)
  to 43° (32″) off the panel axis, so the delivered stimulus depended on monitor size and hemifield.
- **F3** With C_max 9 a 70-year-old with an anchor of 0.25 had 30 of 54 locations at the ceiling; "no
  range_limited on normals at any age" held only for an anchor ≤ 0.15.
- **F4** A single miss on the first anchor presentation gave C_f 2.4 (`high`), a miss on the second C_f 1.2
  labelled `ok`; either way the whole eye was screened at maximum brightness and reported GREEN; near the
  floor the staircase steps were below the 8-bit resolution.
- **F5** At 380 mm the ±21° rows sat 1–2 mm from the panel edge on 23.8–24″ and did not fit a 23.5″; laptops
  ran 24–32-point fields.
- **C1** The central-10° AMBER rule ran on the plain 24-2 while the documentation said "central protocol only".
- **C2** `referenceLengthMm` was validated by equality with today's constant, so a future change would have
  rejected a device's whole queued sync.
- **C3** (watch item) sim-mode fullscreen settle vs the presenter's geometry check is untested; **C4** a blank
  line broke the decision-log table.
- CI: WebKit failures were the `Secure` session cookie on `http://localhost` (dropped by WebKit, exempted by
  Chromium/Firefox); the offline spec read `unsynced-count` once before the Dexie count resolved; the `sync-now`
  button depended on the window `online` event; the Firefox `start-test-OD` hang is most likely the fixture
  race that `0c75dee`/`735b6b0` fixed for one spec only.

### Owner decisions (all in the decision log, `docs/protocol.md` §8, dated 2026-09-12)

Primary target: a vision centre with a 23.5–24″ or larger 16:9 IPS FHD monitor; no luminance meter will ever
be available; head position cannot be held better than about 3 cm.

| decision | value |
|---|---|
| D1 panel and distance | 23.5″+ IPS, native resolution, brightness 100 %, automatics off; 350 mm nominal, ±30 mm tolerance; 5 mm inner margin |
| D2 fixation | centred (`setup.max_gaze_yaw_deg = 0`; projection code retained) |
| D3 FN catch increment | 0.3 log (0.9 log above the model threshold, the Humphrey 9 dB convention) |
| D4 background | 5 % of white, C_max 19; dark steps 1–5 %; level stated from the panel specification |
| D5 anchor (initial decision, estimator and limit superseded by D7) | two warm-ups that must be seen, coarse-then-fine steps; initially four reversals and max 20, subsequently replaced by the bracket estimator with max 24 presentations per attempt; repeat once when high, `high` = high on both attempts (reported finding + GREEN caveat), levels quantised to the 8-bit panel |
| D6 central rule | kept on the plain 24-2 and documented as such |
| D7 anchor estimator | bracket: dimmest level seen twice one fine step above the brightest level missed twice, C_f at the log midpoint; a single lapse cannot move it (replaces the reversal mean decided earlier the same day) |
| D8 demonstration | age-scaled: 1.0 log above the expected threshold at 16° for a normal fovea of that age, never below 4 (≈9 at 45, 13 at 70, 16 at 80) |
| D9 displays | heterogeneity of monitor models accepted; per-display calibration and the model/brightness in the profile name make them comparable; display is a covariate |

### What changed (protocol 1.5.0 → 1.6.0)

- `src/lib/config/protocol.json` 1.6.0: `viewing_distance_mm` 350, `setup.{max_gaze_yaw_deg, inner_margin_mm,
  viewing_distance_tolerance_mm, target_display}`, `background_fraction` 0.05, `c_max_device` 19,
  `device_check.dark_step_linear`, `reliability_trials.fn_check_increment_log` 0.3, the new `anchor` fields,
  the corrected `central_supplement.description`.
- Engine: `staircase.ts` rewritten (warm-up, coarse-then-fine 1-down/1-up, bracket stopping rule on per-level tallies, presented-contrast bracket); `screening.ts:demoContrast()` and `phases/demo.ts` take the patient's age;
  `phases/anchor.ts` quantises to the display and repeats once when high; `runner.ts` takes `gamma`;
  `geometry.ts` gains `safetyMarginPx` and a `maxYawDeg` cap; `setup.ts` applies both; `luminance.ts` gains
  `realisableContrast()`; `classification.ts` `actionSentence()` and `interpretation.ts` carry the high-anchor
  caveat; `validation.ts` range-checks `referenceLengthMm`.
- UI: five-item device checklist (`check-item-5` = monitor settings), dark steps from config, coverage preview
  wording, `cMaxDevice` passed to the summary and PDF so 1.5.0 records keep their 9-based dB scale, display
  label placeholder, `sync-now` no longer gated on the `online` hint. Locale strings updated in `en`, `hi`,
  `mr` (item3, item5, grid_too_small, anchor_status_high, anchor_caution, blind-spot warning); the Hindi and
  Marathi wording is a draft pending clinical review like the rest.
- CI: session/OIDC cookies are `Secure` only on an https origin; offline spec retries the count; workflow,
  display-setup and offline specs wait for the patient page before clicking start.
- Docs: `docs/protocol.md` (§1.1–1.3, 1.5, 2.1, 2.3, 4.2, 4.4, 5.2, 5.3, 5.6, 5.9, 5.10, 5.13, 5.14, 6, §8 rows),
  `docs/operator-guide.md`, `docs/validation-plan.md`, `docs/platform-matrix.md`, `README.md`, `Tech.md`,
  regenerated `docs/simulation-report.md` and `docs/prior-comparison.json`.

### Measured consequences (150 seeded runs per cell, age 45, C_f 0.15; not clinical accuracy)

- Ceiling: a 70-year-old with an anchor of 0.25 has 2 locations at C_max instead of 30; FN catches available
  at 44/24 locations (45/70 y) instead of 0; mean FN checks per simulated eye 6.6 → 13.2.
- `temporal_wedge` (0.9–1.1 log loss on the 21° ring), typical persona: detected 94 % → 74 %. Cause isolated by
  reverting one constant at a time: the 5 % background alone. The outer ring is now screened at the intended
  +0.6 log margin instead of at the old ceiling, and the typical persona's lapse-inflated anchor (+0.3 log)
  leaves those points at the edge of detection. Ideal persona 97 % unchanged; nasal step 95 %, arcuate 91 %,
  healthy typical GREEN 87 %, healthy fatigued false abnormal 52 %, healthy inattentive 54 % → 37 %, random
  presser 0 % RED. The matrix test bound for that one cell is 0.65 with the reason in the test.
- Anchor (bracket): true 0.15 → ideal persona mean 0.166 / median 0.173; typical persona mean 0.26 / median
  0.21 (0.29 with the reversal mean, 0.33 under 1.5.0); about 11.5 anchor presentations per eye (7 under 1.5.0).
  With it, `temporal_wedge`/typical recovers to 83 % in the report's seeds (±5 points by seed set), `arcuate`
  ideal/typical 99/97 % (the age-scaled demonstration removed the sensitivity-driven demo failures), healthy
  typical GREEN 83 % (RETEST 17 %, all blank-catch/fixation reasons — seed-set noise around the 13 % before),
  healthy fatigued false abnormal 48 %, `elderly_cataract` healthy GREEN 78 %.

### Verification on this machine

`npx vitest run` 226/226; `npm run check` 0 errors; `npm run build` ok; `npm run simulate:report` and
`COMPARE_PRIORS=1` regenerated. Against the new build on :3000 (`.claude/launch.json` → `perimetry-build`):
Chromium 19/19 (`workflow`, `display-setup`, `offline`, `randomisation`, all 15 `scenarios`); Firefox 3/3
(`workflow`, `display-setup`, `offline` — the three that failed in CI, now with the patient-page wait);
WebKit 2/2 (`workflow`, `display-setup` — WebKit got past login for the first time on this machine, which
confirms the cookie diagnosis); `npm run samples` regenerated the gallery. The device check was also walked
by hand to the five-item checklist on the new build. After the bracket-anchor and age-scaled-demonstration change the
subsets were re-run on the final build: Chromium 18/18 (`workflow`, `offline`, `randomisation`, 15 `scenarios`), Firefox and
WebKit `workflow` 2/2, gallery regenerated; `npx vitest run` 229/229, `npm run check` 0 errors. Remote CI has not been
re-run: nothing is committed.

### Open after this session

1. Commit (nothing has been committed; the owner commits when asked). Push and read the remote CI run: the
   Firefox `start-test-OD` hang is a hypothesis fixed blind; the trace in the `playwright-report` artifact
   decides it.
2. Measure anchor repeatability on real eyes (validation plan); the bracket estimator is in, its real-world
   behaviour is not.
3. Shallow outer-ring loss is nearer the detection boundary than before — include such eyes in the paired SAP
   sample.
4. Monitor models will vary (accepted): do the phone checks in `docs/validation-plan.md` once per model,
   put model and brightness in every display profile name, treat display as a covariate.
5. See section 6 for remaining work; the September 15 pass below supersedes its sync, database and bundle items.

## 12. Data durability and runtime hardening (2026-09-15)

Scope: the six engineering findings identified from the uncommitted work and recent handoff, not the
clinical validation programme or the entire historical LOW-priority audit backlog. Existing protocol 1.6.0
changes are preserved; this pass changes no clinical constant and creates no commit.

- Per-entity sync acknowledgements, scheduled transient retries, retained manual conflicts, revision-aware
  acknowledgement handling, canonical patient aliases, and credential clearing on sync 401/403.
- Atomic patient and session-check saves plus queue insertion, matching test-bundle durability.
- Complete, deterministically ordered CSV-source exports beyond the interactive 1,000-test list limit.
- Atomic chunked telemetry inserts and a 32 MB production request limit for legal 20,000-row bundles.
- Site-scoped online patient search/detail with local-first merge and caching of selected remote patients.
- SQLite/PostgreSQL repository parity, automatic migrations, pool cleanup, and PostgreSQL runtime CI tests.

Follow-up integration fixes include site-scoped cached report access, fail-closed auth checks, legacy
duplicate-queue consolidation, and immediate retry of transient failures from the explicit Sync now button.
Automatic retries retain backoff; permanent conflicts still need their own Retry action. New local patients
can start a test before the server knows their ID: a history 404 returns only site-filtered local history.

Verification: `npm test` 272 passed (four PostgreSQL cases are environment-gated); the real PostgreSQL
command in `tests/README.md` passed all six selected tests. `npm run check` has zero errors/warnings;
`npm run build` and `git diff --check` pass. Production HTTP round trips of 20,000 presentations passed
on SQLite and PostgreSQL. The read-only final code-quality gate has no material findings remaining.
The final production build also passed both `bundle-capacity` checks against PostgreSQL. Validation used
disposable databases; the temporary PostgreSQL server was stopped afterward. The app was restored on
`http://localhost:3000` using the existing `data/e2e.db`; `/login` returned HTTP 200.

Final focused browser run: 23/24 passed across Chromium, Firefox and WebKit (`workflow`, `display-setup`,
`offline`, `bundle-capacity`, `sync-conflicts`, `cache-access`). The only failure is the WebKit limitation
below. Desktop/mobile conflict-panel screenshots were inspected; remote lookup and cross-site cached
report denial pass in all three engines. Calibration tests now wait for the restored viewport's frames
before adjusting the ruler, preserving the resize-invalidates-calibration assertion.

Known environment limitation: cached Playwright WebKit fails an offline navigation reload with
`WebKit encountered an internal error`. The same failure was reproduced in a standalone HTTP page
whose service worker directly returns static HTML, with no application code or database. The offline
test remains enabled; this is not represented as a passing WebKit offline/platform sign-off.
*Resolved 2026-12-22, see section 14: the offline spec passes in WebKit.*

No commit or push was made, so remote CI was not rerun. Docker execution was unavailable locally.
Operator localisation, recorded audio, real-eye repeatability and clinical/platform sign-off remain separate.

## 13. Dependency update from `claude/focused-archimedes-u5if9a` (2026-12-22)

The remote branch holds one commit, `ffa2f09`, on top of `57630c6`. Its changes were merged by hand into the
uncommitted working tree. The branch itself was not merged, and nothing was committed or pushed.

### Changed

- `package.json` and `package-lock.json`: every version bump from the branch except Playwright (Svelte 5.63.0,
  Vite 8.4.5, Vitest 5.1.2, SvelteKit 2.70.4, and the rest). The local additions
  `@types/pg` and `fake-indexeddb` are kept.
- `playwright.config.ts`: the desktop profiles report the screen as the viewport, so the sim-mode grid fits.
- Deprecated Svelte syntax removed, at the owner's request: `class:` directives became `class` arrays or
  objects, and `{@const}` became `{const ... = $derived(...)}`. Files: `PointMap.svelte`,
  `ReliabilityTable.svelte`, the app layout, the dashboard, the report page and the compare page. Do not
  reintroduce either form.

### Not taken from the branch

Playwright 1.66.1, and the `CLAUDE.md` line saying its builds are cached. It needs chromium-1260, firefox-1589
and webkit-2413, none of which are cached, and the project rule forbids downloading browsers.
`@playwright/test` is now the exact version `1.60.0` rather than `^1.60.0`, which would have allowed 1.66.1.
The `CLAUDE.md` statement that the 1.60.0 builds are cached is also out of date; it was left for the owner.

### Verification

`npm run check` 0 errors and 0 warnings; `npm test` 272 passed, 4 skipped; `npm run build` passes. Chromium
end to end: 24/24 on the final build, against a disposable database. Not run: Firefox, WebKit, the headed
`timing` spec, the sample gallery, the PostgreSQL tests and remote CI.

Chromium ran on the cached shell through a temporary config outside the repository. To repeat it, write a
config that imports `playwright.config.ts` and overrides:

- `testDir` with the absolute path of `tests/e2e`, and `webServer.cwd` with the repository root;
- `webServer.env.DATABASE_URL` with a scratch file, seeded first with `DATABASE_URL=<file> node scripts/seed.mjs`;
- `projects` with the `chromium` entry only, ignoring `timing.spec.ts` and `samples.spec.ts`, and with
  `use.launchOptions.executablePath` set to
  `~/Library/Caches/ms-playwright/chromium_headless_shell-1187/chrome-mac/headless_shell` (expand `~`).

This pairs Playwright 1.60.0 with an older Chromium than it was built for, so it does not replace a run on the
matching builds.

Both owner decisions from this section (SvelteKit 3, Playwright browsers) were taken the same day; see section 14.

## 14. SvelteKit 3, Playwright 1.66.1, Hindi and Marathi operator screens (2026-12-22)

### Changed

- **SvelteKit 3.6**, adapter-node 6, `@vite-pwa/sveltekit` 2. `svelte.config.js` is gone; the configuration is in
  `vite.config.ts` through `withPwa`. Imports use `#lib/....js` instead of `$lib`. Node 22.17 or later is needed.
- **Playwright 1.66.1** with matching Chromium, Firefox and WebKit builds.
- **Every operator string** is in `en.json`, `hi.json` and `mr.json`. `t()` is reactive, so the language switcher
  changes the open screen at once. The engine returns its action and interpretation sentences as translation keys
  plus values (`actionMessage()`, `Interpretation.messages`); English text comes from `en.json` through
  `psychophysics/messages.ts` and is unchanged. No protocol constant or classification rule changed.
- **Back-translation** of all strings by separate blind AI translators, compared with the English and corrected:
  `docs/translation-review.md`. This is not the clinical read; `_meta.reviewed` is still `false`.
- **Offline bug fixed.** Opening a page offline that had never been opened online failed in Chromium and WebKit. The
  service worker now answers with the cached home shell, and asset URLs are absolute so that shell works at any depth.
- `randomisation.spec.ts`: catch-trial rate bounds widened to about three standard errors, because the old ones
  failed by chance. The strict check stays in `scheduler.test.ts`.
- Removed: unused `Keypad.svelte`, `opStrings.ts` and 18 unused strings.

### Stays in English

The PDF report, and raw error text from the server or the browser.

### Verification

Run on 2026-12-22 and 2026-12-23. All but the screenshots were run on the final build.

| Check | Result |
|---|---|
| `npm run check` | 1027 files, 0 errors, 0 warnings |
| `npm test` | 276 passed, 4 skipped |
| End to end, Chromium, Firefox and WebKit (without `samples` and headed `timing`) | 45 passed, 30 skipped, 0 failed |
| `npm run samples` | passed |
| Simulated test in Hindi and in Marathi, screenshots of the result screen looked at | complete, no page errors (before the sim-seed fix below) |

The run before this one had one failure: `hemianopia-typical` ended RETEST where the test accepts only RED. The
page fixed the simulated patient by the URL seed but drew the trial order at random, and
`docs/simulation-report.md` gives RETEST in 9 % of such runs. An explicit `seed=` in sim mode now fixes the trial
order as well, so the scenario suite repeats exactly. Production runs stay random.

Not run: the PostgreSQL tests, headed `timing`, remote CI.

### Open

1. Clinical read of the Hindi and Marathi text, then set `_meta.reviewed`.
2. Push and the remote CI run.
3. `npm audit` reports 4 moderate findings, all through `drizzle-kit`, a development tool.

## 15. Scientific basis and literature (2026-12-23)

`docs/scientific-basis.md` is new: evidence for each design choice, limits, other implementations, the IPS standards and
references with DOI and PMID. The local PDF library is `Lit/` (gitignored; `Lit/INDEX.md` lists what is there and what is
missing). Errors in `docs/prior-art.md` (Goldmann size steps, 1.5.0 formulas) are corrected. No code or protocol
constant changed.

### Findings that need the clinical owner's decision

1. **Viewing distance.** The ±30 mm tolerance moves the 27° nasal points by about 2°. A draft hardware limit from 1990,
   used only as a yardstick, is 1°, which needs about ±14 mm: a chin rest or a fixed 350 mm spacer.
2. **Simulator variability.** Simulated patients respond more consistently than real ones. With published variability,
   false referral of a normal typical eye stays under 4 %, but a three-point nasal step reaches RED in 62–63 % instead
   of 91 % at age 45 (most of the rest AMBER). Changing the personas would regenerate `docs/simulation-report.md`.
3. **Records.** Pupil size and near-lens power are recommended by the IPS and not recorded.
4. **Light output** has never been metered on a target monitor.
5. **Hill and foveal floor.** The hill matches published normal values (Heijl 1987) within 0.5 dB on average, but the top
   row is 2–3 dB less sensitive than the model. The published normal fovea is dimmer than the panel's lowest contrast, so
   watch how many pilot anchors end at the floor.

### Known stale text, not changed

- `docs/fhir.md` gives 0.33 as the false-negative bound; the protocol uses 0.20.
- `docs/simulation-model.md` section 8 quotes figures from protocol 1.4.0.
- The closing notes of `docs/simulation-report.md` say healthy older eyes drift to AMBER/RED; its own age table shows
  they do not. The text is generated, so correct it in the generator.

## 16. Study tracker (2026-12-23)

`studies/README.md` is the single record of what has been assessed: every protocol version on the same real Humphrey
fields, the changes tried on 1.6.0, assumptions that failed, evidence gaps and decisions waiting for the owner. Read it
before proposing a protocol change, and add a row after each new version or trial. The study itself changes no
live code; protocols 1.7.0 to 1.11.0 below came from it. The project is now under the MIT licence (`LICENSE`).

Its second round (section 2 there) maps which loss the test can and cannot find, varies every assumption and rule, and records
the council's advice. Best change, adopted by the owner as **protocol 1.7.0**: second practice attempt at the four central points, confirmed
on 595 real eyes with moderate or worse loss. Three misses instead of two cuts false alarms but costs early loss; the owner decides. Work on
speed comes after accuracy.

The owner has said that the number of points is not fixed and evidence decides it. First results (`real-fields/results/points.md`):
30 points miss much more early loss (not adopted); passing the practice at 3 of 5 lets more severe loss through to a full test
(not adopted). Adopted as **protocol 1.8.0**: the two points beside the blind spot are no longer shown, and the ten extra
central points are part of the standard test (62 points tested). Its cost, more false RED in tired patients, was then studied
(`studies/real-fields/results/tired.md`): adopted as **protocol 1.9.0**: RED needs 7 defective or 3 absolute
points, not 6 or 2; and **1.10.0**: two connected absolute points are RED as well; and **1.11.0**: fixation losses and three pauses are warnings, not RETEST. Fewer repeats of seen points and a quick-then-detail test are not adopted; the owner may return to them.
The short list of what all studies taught us is `studies/LESSONS.md`.
