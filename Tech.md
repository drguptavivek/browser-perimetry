# Technical overview

How the perimetry screening tool is built, how data flows through it, and where to change what. The
clinical protocol itself is in `docs/protocol.md`; this document is about the software. `HANDOFF.md` is
the state of play and the open-work list; `CLAUDE.md` (symlinked as `AGENTS.md`) holds the rules an
automated agent must follow here.

## 1. Stack

- **SvelteKit 3, Svelte 5 (runes), TypeScript** for client and server, one repo, `adapter-node`.
- **SQLite** through `better-sqlite3` in WAL mode, accessed only via **Drizzle** and a repository layer.
  The schema is kept Postgres-portable: text ULID ids, ISO-8601 UTC text timestamps, booleans in boolean
  mode, JSON as text, no engine-specific SQL. `src/lib/db/schema.pg.ts` is generated from the SQLite schema
  and a test asserts the two match. `postgres://` and `postgresql://` database URLs select the PostgreSQL
  runtime (`client.pg.ts`, `repo/postgres.ts`); both engines migrate automatically. CI exercises PostgreSQL
  repository behaviour as well as migrations. Only `src/lib/db/**` imports either driver.
- **PWA** with a Workbox service worker (`vite.config.ts`): app assets precached, navigations cached at
  runtime (NetworkFirst) so a reload while offline still loads the shell, API calls never cached.
- **Dexie (IndexedDB)** on the device for patients it registered, tests and telemetry it produced, cached
  credentials, the sync queue.
- **Auth**: local accounts (argon2id) and OIDC (Keycloak first). Sessions are opaque ids in a 12-hour cookie.
  Offline login verifies the password against a cached argon2id hash with a pure-JS implementation.
- **No Python, no WASM, no ML.** Vitest for unit and simulation tests, Playwright for end to end.

## 2. The engine (`src/lib/psychophysics/`)

Everything clinical lives here and knows nothing about the DOM, Dexie or Drizzle.

| Module | Responsibility |
|---|---|
| `geometry.ts` | Calibrated CSS px/mm and visible bounds; centred fixation with the ray-plane projection retained (offset capped by config); whole-stimulus fitting with a 5 mm inner margin. |
| `grid.ts` | The 24-2 grid (54 points, 52 of them tested since 1.8.0; OD frame, mirrored for OS), the central supplement (10 points, standard since 1.8.0), neighbour rules, blind-spot geometry. |
| `luminance.ts` | 5 % linear background (C_max 19), Weber contrast, gamma estimation from the brightness match, gamma-encoded drive values, realisable 8-bit contrast. |
| `screening.ts` | Hill-of-vision model and per-point screening level, clamped to the device range. |
| `staircase.ts` | The foveal anchor staircase: warm-up, coarse-then-fine steps, confirmed seen/missed bracket, maximum 24 presentations per attempt, display-quantised levels; repeated once when high (`phases/anchor.ts`). |
| `phases/` | Demonstration, anchor, blind-spot mapping, gross field check, main screening test (pass 1, adaptive pass 2, interleaved reliability trials). |
| `runner.ts` | `TestRunner`: the session state machine. A presenter asks `next()`, shows the trial, reports the measured outcome. |
| `classification.ts` | Point brackets, clusters, reliability indices, tier, action sentence, gross-field scoring. `computeResult()` is the single scoring entry point, used live and for server reprocessing. |
| `indices.ts` | Observed response categories, provisional unitless weighted defect score, and repeated gross-check responses. |
| `interpretation.ts` | The sentence under the map: pattern names in visual-field terms (hemianopic, quadrantanopic, altitudinal, arcuate, nasal step, paracentral, peripheral, central island) and the gross-check region after a failed demonstration. |
| `concordance.ts` | Structure-function map (`sector_map.json`) for the fundus priority flag. |
| `simulation/` | `SimulatedObserver`, personas, the virtual-clock harness, the persona x field matrix. |
| `fixtures/fields.ts` | Synthetic visual fields (glaucoma, neuro, retinal, archetypes). |

Design rule: **the runner is the only place the protocol's order of events lives**, and the canvas
presenter, the simulation harness and the front-end scenario driver all drive the same runner. A protocol
change is therefore measured by the same tests at every layer.

## 3. Data flow of one test

1. Display setup stores a named 150 mm ruler/corner calibration in browser-wide Dexie KV. It is reused
   across reloads and application logins, with no routine per-test confirmation. Optional display API
   hints assist matching; the explicit Change display path handles unsupported or ambiguous switching.
   Device check writes a `SessionCheckRecord` (gamma, dark steps, angle, ambient, `gamma_source`) and a
   `DeviceRecord` (diagonal, screen CSS size, DPR, measured refresh) to Dexie and the sync queue.
2. `planDisplayGeometry()` preserves the centred drawable grid while selecting a stationary eye-specific
   fixation offset using ray-plane projection. Whole circles must fit calibrated bounds; reduced grids
   are labelled, never rescaled. The full gross grid must fit separately. Each test stores its geometry snapshot.
3. `CanvasPresenter` (`src/lib/canvas/presenter.ts`) runs a `requestAnimationFrame` loop: waits the ISI,
   paints the stimulus on the next frame, records measured onset, offset and frames, closes the response
   window, reports the outcome. Every press is timestamped by `input.ts`; presses outside a window are
   spurious responses. A detected geometry change stops the run without recording an interrupted trial
   as a miss. It never silently recentres fixation during the eye.
4. On completion the page builds a `TestBundle` (test record, every presentation row, point results,
   spurious presses), stores it in Dexie, shows the result, and the sync queue pushes it.
5. `POST /api/sync` validates the payload shape (`validation.ts`, with a diagnostic path in the 400
   message), checks ownership against the authenticated user, upserts patients and session checks,
   inserts bundles idempotently, and returns explicit per-entity accepted/retry/conflict outcomes,
   canonical patient IDs, revocations and the current config version. Child inserts are chunked within
   one database transaction. Dexie saves and queue entries are atomic; only acknowledged revisions are
   removed. Transient errors back off, permanent conflicts remain operator-retryable.
6. Reports (`/reports/[id]`, `/api/reports/[id].pdf`) and comparisons read bundles; `POST /api/reprocess`
   recomputes point results and tiers from raw presentations under any config version into a separate
   table, never touching the original.

## 4. Configuration and versioning

Every constant that affects a level or a classification lives in `src/lib/config/*.json` and carries a
`version`. `configVersion()` joins them (`protocol@1.4.0+hov@1.1.0+grid@1.1.0`) and is stored on every
test, so tests can be rescored later under a different table. Changing a constant means: edit the JSON,
bump its version, add a row to the decision log in `docs/protocol.md` section 8, run
`npx vitest run src/lib/psychophysics` and `npm run simulate:report`, and commit the regenerated report.

Flags worth knowing: `protocol.central_supplement.enabled` (24-2C-style central points),
`protocol.tier.exclude_blind_spot_adjacent_from_counts`, the false-negative tier flags
(`fn_failure_requires_absolute_cluster_for_red`, `unusable_when_fp_and_fn_fail`), and the `previous` block
in `hill_of_vision.json` that keeps the original model for comparisons.

## 5. Testing

| Layer | Where | Command |
|---|---|---|
| Engine unit tests | `src/lib/psychophysics/*.test.ts` | `npx vitest run src/lib/psychophysics` |
| Simulation (1000 runs per fixture, persona matrix, reprocessing) | `simulation/*.test.ts`, `reprocess.test.ts` | `npm run simulate`, `npm run simulate:report` |
| Server, DB, offline, components | `src/lib/**/*.test.ts` | `npm test` |
| End to end | `tests/e2e/` | `npm run test:e2e`; `RUN_TIMING=1 npx playwright test --project=timing-headed` for the headed stimulus-timing check |
| Patient scenarios through the real front end | `tests/e2e/scenarios.spec.ts` | `npx playwright test --project=chromium tests/e2e/scenarios.spec.ts` |
| Sample report gallery | `src/lib/server/samples.test.ts`, `tests/e2e/samples.spec.ts` | `npm run samples` with the server on :3000; output in `samples/` (gitignored) |

Sim mode (`?sim=1&persona=&field=&behaviour=&fast=1`) replaces the patient with the simulated observer and
a key-event driver inside the real page; `tests/README.md` and `docs/simulation-model.md` section 6 define
the contract. `@playwright/test` is pinned to an exact version; its browser builds must be in the local cache.

## 6. Operational notes

- Build: `npm run build`; run: `node build` with `DATABASE_URL`, `PORT`, `ORIGIN`. Migrations run at start.
- Backups: `BACKUP_ENABLED=1` schedules a nightly SQLite online backup into `BACKUP_DIR` (14 kept).
- Full screen must be requested from a real click; embedded browsers may neither grant nor refuse it, so
  the app never blocks on the request and offers retry / continue.
- Audio clips are optional (`static/audio/<locale>/<key>.mp3`); the app falls back to speech synthesis
  with a capped wait, and on-screen text is always shown.
- `.env.example` could not be written from the automated session because of a permission rule on `.env*`
  paths; its intended content is in `HANDOFF.md` (section 7), and the variables are also in
  `docker-compose.yml`.

## 7. External audit

`docs/glm_adit.md` is an independent code audit (GLM 5.3, 2026-09-11) with a disposition table at the end:
all HIGH findings and the clinically relevant MEDIUM ones are fixed; the open items (conflict retry and
per-entity sync queue, operator-UI localisation, Postgres runtime driver, large-bundle chunked inserts,
byte-deterministic PDF) are listed there as the next work.

## 8. Known limitations (see the decision log for numbers)

The evidence behind the method, and what a result does and does not mean, is in `docs/scientific-basis.md`.

- The hill-of-vision table is a placeholder until the normative study; peripheral points still sit near the
  device limit for healthy eyes over 70.
- A patient who lapses on 20 % of clearly visible spots can still reach RED in roughly a fifth of runs.
- Total loss is indistinguishable from a non-responder; a patient who reports only one side looks like a
  hemianope.
- The demonstration gate (4 of 5, kept as written) sends most hemianopes through the gross field check.
- No recorded audio yet; Hindi and Marathi strings await clinical review.
