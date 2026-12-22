# Architecture

Single SvelteKit (Svelte 5 runes, TypeScript) repo. `adapter-node` server, Drizzle with SQLite or Postgres, Dexie offline store, PWA.

## Module ownership and boundaries

| Path | Purpose | Rules |
|---|---|---|
| `src/lib/psychophysics/` | Pure protocol engine (no DOM). `TestRunner` drives the session through demonstration, gross field check (after a failed demonstration), anchor, blind-spot mapping and main test; `computeResult()` scores live and reprocesses from raw presentations; `indices.ts` and `interpretation.ts` produce the report's dB brackets, provisional unitless weighted defect score and interpretation line; `simulation/` and `fixtures/` hold the observer, personas and synthetic fields. | Never import from `$app`, DOM, Dexie or Drizzle. |
| `src/lib/config/*.json` | Versioned constants: `protocol.json`, `hill_of_vision.json`, `grid_24-2.json`, `sector_map.json`. | Every file has a `version`. `configVersion()` joins them. |
| `src/lib/domain.ts` | Domain record types shared by client and server. | Plain TS only. |
| `src/lib/db/` | Drizzle schema (`schema.ts` + generated `schema.pg.ts`), migrations, `client.ts`, `repositories.ts` (interfaces), `repo/*.ts` (implementations). | Only `src/lib/db/**` may import Drizzle or a driver. Everything else uses `Repos` from `src/lib/db/index.ts` (`getRepos()`). |
| `src/lib/server/` | Server services: `auth/` (local + OIDC, sessions), `sync.ts`, `reprocess.ts`, `report/` (HTML→PDF), `exports/` (CSV, Parquet), `dashboard.ts`, `backup.ts`. | Server-only (`#lib/server`). |
| `src/lib/offline/` | Dexie schema (`schema.ts`), `store.ts` (typed CRUD helpers), `sync.ts` (push queue, revocation pull), `auth.ts` (cached credential login). | Browser only. |
| `src/lib/canvas/` | The full-screen test loop: `presenter.ts` (rAF presenter implementing the runner protocol; repaints on resize and fullscreen changes), `render.ts` (fixation diamond, stimulus, gamma), `input.ts` (key / pointer / touch responses, deduplicated), `fullscreen.ts`, `timing.ts` (refresh measurement), `GammaPatch.svelte` (vanishing-square brightness-match patch drawn at device pixels). | Only place that touches `<canvas>`. |
| `src/lib/i18n/` | `en.json`, `hi.json`, `mr.json`, `index.ts` (`t(key)`, `setLocale`), `audio.ts` (plays `/audio/<locale>/<key>.mp3`, falls back to `speechSynthesis`, then to on-screen text). | Keys are dotted paths; patient-facing keys under `patient.*`. |
| `src/lib/components/` | Shared UI: `PointMap.svelte` (one symbol size; open circle / half-filled / filled square = normal / relative / absolute, hollow = low confidence, grey = excluded, blind-spot ellipse, gross-check overlay in blue, recorded-level/response mode), `MapLegend.svelte`, `FieldSummary.svelte` (counts, provisional unitless weighted defect score, anchor, blind spot, gross check, warnings), `ReliabilityTable.svelte`, `ChangeMap.svelte` + `compare.ts` (point-wise change between two tests), `TierBadge.svelte`, `PatientCard.svelte`, `BigButton.svelte`, `Toast.svelte` + `toastStore.svelte.ts`, `opStrings.ts` (operator-facing enum labels). | Large touch targets (min 56 px), keyboard focusable. The PDF (`server/report/pdf.ts`) mirrors the map symbols exactly. |

## Routes

Operator app (`src/routes/(app)/`, requires a session; layout loads `locals.user`):

| Route | Screen |
|---|---|
| `/login` | SSO button + local username/password; offline cached login. (`src/routes/login`) |
| `/` | Home: UHID/name search, register patient, device-check status, unsynced count, sync-now. |
| `/patients/new` | Register (UHID, name, age, sex, test date). |
| `/patients/[id]` | Patient record: details, tests per eye (date, tier, reliability), open report, start test. |
| `/test/[patientId]` | Test session wizard: `?step=eye` → `check` → `run` → `result`. `run` is one full-screen canvas driving every runner phase (demonstration, gross check, anchor, blind spot, main). `?eye=OD|OS` preselects the eye; `?sim=1…` is the simulated-observer mode (`tests/README.md`). A reload on `run` or `result` without a session check returns to `eye`. |
| `/reports/[testId]` | Full-screen report view; print / PDF (`/api/reports/[testId].pdf`). Works offline for local tests. |
| `/reports/compare?a=&b=` | Side-by-side comparison of two tests of the same eye with point-wise change (improved / same / worse / new absolute). |
| `/dashboard` | Supervisor dashboard (online only): volumes, tier distribution, reliability rates, device-check failure rates, mean C_f per device, frame-timing quality; user management (`/dashboard/users`); exports (`/dashboard/exports`); site-learning approvals (`/dashboard/site-config`). |

Server API (`src/routes/api/`), JSON unless noted. All require a session cookie except `/api/auth/*`.

| Method & path | Body / query | Response |
|---|---|---|
| `POST /api/auth/login` | `{ username, password }` | `{ user: { id, username, role, siteId }, credentialCache: { passwordHash } }` — the hash is returned only over this authenticated login so the device can cache it for offline use. Sets `session` cookie (12 h). |
| `GET /api/auth/oidc/start` → redirect; `GET /api/auth/oidc/callback` | | Sets session cookie, redirects `/`. |
| `POST /api/auth/logout` | | 204 |
| `GET /api/auth/me` | | `{ user }` or 401 |
| `GET /api/patients?uhid=` / `?q=` | | `PatientRecord[]` (site-scoped) |
| `POST /api/sync` | `SyncPushRequest` (see `domain.ts`) | `SyncPushResponse`. Idempotent: existing ids are acknowledged, never duplicated. |
| `GET /api/tests?patientId=&siteId=&from=&to=` | | `TestRecord[]` |
| `GET /api/tests/[id]` | | `TestBundle` |
| `GET /api/tests/[id].json` | | JSON export (bundle + config snapshot) |
| `POST /api/tests/[id]/concordance` | fundus sector findings (`server/concordance.ts`) | structure-function concordance for the fundus priority flag |
| `GET /api/reports/[id].pdf` | | `application/pdf` (server-rendered) |
| `POST /api/reprocess` | `{ testIds: string[], config: ConfigBundle }` (supervisor) | `{ results: { testId, tier, reliable, pointResults, changed: boolean }[] }` — stored in `reprocessed_result`, originals untouched. |
| `GET /api/dashboard/summary?siteId=&from=&to=` | | Aggregates (computed in TS). |
| `GET /api/exports/[entity].csv?siteId=&from=&to=` and `.parquet` | entity ∈ test, point_result, presentation, session_check, device | file |
| `GET/POST /api/users`, `PATCH /api/users/[id]` | admin | user management |
| `GET/POST /api/site-config`, `PATCH /api/site-config/[id]` | supervisor | proposed / approved site tables |

## Auth model

- Session cookie `session` (httpOnly, sameSite=lax, 12 h). `hooks.server.ts` resolves `locals.user`.
- Local accounts: argon2id (`@node-rs/argon2`). After a successful online login the client stores `{ userId, username, role, siteId, passwordHash }` in Dexie `credentials`; offline login verifies the password against the cached hash in the browser with `argon2-browser`-free approach: the server returns the hash, the client verifies using a pure-JS argon2id (`hash-wasm` is WASM → not allowed; use `@noble/hashes/argon2` which is pure JS). Cached credentials are dropped when `/api/sync` reports `revokedUserIds`.
- OIDC via `openid-client` (Keycloak first; issuer/client from env `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, role claim `OIDC_ROLE_CLAIM` default `roles`).
- Roles: `technician` (run tests, register patients), `supervisor` (+ dashboard, exports, reprocess, site-config approval), `admin` (+ user management).
- `hooks.server.ts` resolves the session, answers unmatched routes and missing `/audio/*` clips with a plain 404 (no SvelteKit error page for them), and purges expired sessions hourly.
- Client side (`src/lib/offline/auth.ts`): a valid server session with no stored copy is rebuilt into the Dexie session; the cached-credential path is used only when the network call itself fails, never on a 401/403.

## Offline model

- `navigator.storage.persist()` on first load. Unsynced tests > 20 → block starting a new patient (`store.canStartNewPatient()`).
- Push-only sync of patients, session checks, tests (bundles). Pull: `revokedUserIds`, `configVersion`.
- Every sync acknowledgement has an explicit `status`: `accepted`, `retry`, or `conflict`. A patient remapped to an existing same-site UHID is accepted with its canonical `serverId`; its historical `conflict` flag is not a rejection.
- Only acknowledged accepted queue revisions may be removed. Missing or malformed acknowledgements retain their records for retry. Permanent conflicts remain available for operator review and explicit retry.
- Automatic retries respect backoff. The explicit Sync now command releases only the active operator's transient retry delays, not permanent conflicts. Legacy duplicate queue entries are consolidated during the IndexedDB upgrade.
- Patient and session-check saves, like test-bundle saves, include their queue write in the same Dexie transaction.
- After acceptance: `syncStatus = 'synced'`; a purge job deletes synced tests older than 30 days from Dexie. HTTP 401/403 during sync clears the active cached credential and local session.
- Patient lookup uses the site-scoped server search and local pending records; network failure retains offline search. Authorization failures are surfaced.
- Cached report/history reads require the linked patient's site to match the active user. A new local patient's history 404 means no server history yet; authorization failures and server errors are not treated as an empty result.

## Database runtime and exports

`DATABASE_URL` selects the runtime: a filesystem path uses SQLite, and `postgres://` or `postgresql://` uses Postgres. Both implementations satisfy `AppRepos`; routes and services continue to call `getRepos()`. Database migrations must complete before repository queries execute. `closeDb()` releases database resources for scripts and tests.

Bundle child rows are inserted in bounded chunks inside one transaction. A failure in a later chunk rolls back the test and all its earlier child rows. Exports use a separate ordered, complete query rather than the ordinary 1,000-test listing limit; CSV and Parquet consume the same selected rows.

`npm start` runs `scripts/start.mjs`, which supplies a 32 MB `BODY_SIZE_LIMIT` default so a legal 20,000-presentation bundle can reach the sync endpoint. An explicit environment value overrides it. Direct `node build` deployments must configure that limit themselves. Docker includes both sets of migration files and uses the same launcher.

## Test-session data flow

1. Device check writes a `SessionCheckRecord` (Dexie + queue). Device record upserted with measured refresh rate.
2. Runner options: `fitGridToScreen(eye, computeGeometry(spec))`, age, angleOk, seed = `randomSeed()`.
3. Canvas presenter loop: `runner.next()` → present (rAF, measured onset/offset/frames) → `runner.report(outcome)`; pause / rest steps show an overlay and replay audio.
4. On completion: `runner.result()` + `runner.presentations` + `runner.spurious` → `TestBundle` → Dexie + queue → result screen → sync attempt.

## Conventions

- Svelte 5 runes, `$state`/`$derived`/`$props`. No external UI framework; CSS in `src/app.css` with large targets.
- `data-testid` on every interactive element used by Playwright (the suite's own subset is in `tests/e2e/selectors.ts`): `login-username`, `login-password`, `login-submit`, `login-sso`, `logout`, `locale-switcher`, `home-search`, `home-register`, `patient-uhid`, `patient-name`, `patient-age`, `patient-sex`, `patient-date`, `patient-save`, `start-test-OD`, `start-test-OS`, `open-report-<testId>`, `check-item-<n>`, `check-diagonal`, `gamma-slider`, `gamma-minus`, `gamma-plus`, `gamma-next`, `gamma-restart`, `gamma-reuse`, `dark-steps-ok`, `angle-ok`, `angle-not-ok`, `ambient-ok`, `check-done`, `grid-too-small`, `calibrate-display`, `fullscreen-button`, `display-calibration`, `save-calibration`, `display-label`, `ruler-slider`, `calibration-ruler`, `saved-display`, `gross-recovery`, `test-canvas`, `test-start`, `result-tier`, `result-action`, `result-map-mode`, `result-gross-field`, `result-interpretation`, `result-next-eye`, `result-finish`, `summary-gross`, `reliability-table`, `report-root`, `report-map-mode`, `report-gross-field`, `report-interpretation`, `report-download-pdf`, `compare-root`, `export-entity`, `export-csv`, `export-parquet`, `sync-now`, `unsynced-count`.
- Time: ISO-8601 UTC strings; ULIDs from `ulid`.
- App version from `package.json` via `__APP_VERSION__` (vite define).
