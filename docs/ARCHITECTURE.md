# Architecture

Single SvelteKit (Svelte 5 runes, TypeScript) repo. `adapter-node` server, Drizzle + SQLite (Postgres-portable), Dexie offline store, PWA.

## Module ownership and boundaries

| Path | Purpose | Rules |
|---|---|---|
| `src/lib/psychophysics/` | Pure protocol engine (no DOM). `TestRunner` drives the session; `computeResult()` reprocesses from raw presentations. | Never import from `$app`, DOM, Dexie or Drizzle. |
| `src/lib/config/*.json` | Versioned constants: `protocol.json`, `hill_of_vision.json`, `grid_24-2.json`, `sector_map.json`. | Every file has a `version`. `configVersion()` joins them. |
| `src/lib/domain.ts` | Domain record types shared by client and server. | Plain TS only. |
| `src/lib/db/` | Drizzle schema (`schema.ts` + generated `schema.pg.ts`), migrations, `client.ts`, `repositories.ts` (interfaces), `repo/*.ts` (implementations). | Only `src/lib/db/**` may import Drizzle or a driver. Everything else uses `Repos` from `src/lib/db/index.ts` (`getRepos()`). |
| `src/lib/server/` | Server services: `auth/` (local + OIDC, sessions), `sync.ts`, `reprocess.ts`, `report/` (HTML→PDF), `exports/` (CSV, Parquet), `dashboard.ts`, `backup.ts`. | Server-only (`$lib/server`). |
| `src/lib/offline/` | Dexie schema (`schema.ts`), `store.ts` (typed CRUD helpers), `sync.ts` (push queue, revocation pull), `auth.ts` (cached credential login). | Browser only. |
| `src/lib/canvas/` | The full-screen test loop: `presenter.ts` (rAF presenter implementing the runner protocol), `render.ts` (fixation diamond, stimulus, gamma), `input.ts` (key / pointer / touch responses), `fullscreen.ts`, `timing.ts` (refresh measurement). | Only place that touches `<canvas>`. |
| `src/lib/i18n/` | `en.json`, `hi.json`, `mr.json`, `index.ts` (`t(key)`, `setLocale`), `audio.ts` (plays `/audio/<locale>/<key>.mp3`, falls back to `speechSynthesis`, then to on-screen text). | Keys are dotted paths; patient-facing keys under `patient.*`. |
| `src/lib/components/` | Shared UI: `PointMap.svelte` (three symbols, hollow = low confidence), `TierBadge.svelte`, `ReliabilityTable.svelte`, `BigButton.svelte`, `Keypad.svelte`. | Large touch targets (min 56 px), keyboard focusable. |

## Routes

Operator app (`src/routes/(app)/`, requires a session; layout loads `locals.user`):

| Route | Screen |
|---|---|
| `/login` | SSO button + local username/password; offline cached login. (`src/routes/login`) |
| `/` | Home: UHID/name search, register patient, device-check status, unsynced count, sync-now. |
| `/patients/new` | Register (UHID, name, age, sex, test date). |
| `/patients/[id]` | Patient record: details, tests per eye (date, tier, reliability), open report, start test. |
| `/test/[patientId]` | Test session wizard: `?step=eye` → `check` → `demo` → `anchor` → `blindspot` → `main` → `result`. The canvas steps (`demo`…`main`) are one full-screen canvas component. |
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
| `GET /api/reports/[id].pdf` | | `application/pdf` (server-rendered) |
| `POST /api/reprocess` | `{ testIds: string[], config: ConfigBundle }` (supervisor) | `{ results: { testId, tier, reliable, pointResults, changed: boolean }[] }` — stored in `reprocessed_result`, originals untouched. |
| `GET /api/dashboard/summary?siteId=&from=&to=` | | Aggregates (computed in TS). |
| `GET /api/exports/[entity].csv?siteId=&from=&to=` and `.parquet` | entity ∈ test, point_result, presentation, session_check, device | file |
| `GET/POST/PATCH /api/users` | admin | user management |
| `GET/POST /api/site-config` | supervisor | proposed / approved site tables |

## Auth model

- Session cookie `session` (httpOnly, sameSite=lax, 12 h). `hooks.server.ts` resolves `locals.user`.
- Local accounts: argon2id (`@node-rs/argon2`). After a successful online login the client stores `{ userId, username, role, siteId, passwordHash }` in Dexie `credentials`; offline login verifies the password against the cached hash in the browser with `argon2-browser`-free approach: the server returns the hash, the client verifies using a pure-JS argon2id (`hash-wasm` is WASM → not allowed; use `@noble/hashes/argon2` which is pure JS). Cached credentials are dropped when `/api/sync` reports `revokedUserIds`.
- OIDC via `openid-client` (Keycloak first; issuer/client from env `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, role claim `OIDC_ROLE_CLAIM` default `roles`).
- Roles: `technician` (run tests, register patients), `supervisor` (+ dashboard, exports, reprocess, site-config approval), `admin` (+ user management).

## Offline model

- `navigator.storage.persist()` on first load. Unsynced tests > 20 → block starting a new patient (`store.canStartNewPatient()`).
- Push-only sync of patients, session checks, tests (bundles). Pull: `revokedUserIds`, `configVersion`.
- After server ack: `syncStatus = 'synced'`; a purge job deletes synced tests older than 30 days from Dexie.
- Patient lookup by UHID: online `GET /api/patients?uhid=` with fallback to Dexie.

## Test-session data flow

1. Device check writes a `SessionCheckRecord` (Dexie + queue). Device record upserted with measured refresh rate.
2. Runner options: `fitGridToScreen(eye, computeGeometry(spec))`, age, angleOk, seed = `randomSeed()`.
3. Canvas presenter loop: `runner.next()` → present (rAF, measured onset/offset/frames) → `runner.report(outcome)`; pause / rest steps show an overlay and replay audio.
4. On completion: `runner.result()` + `runner.presentations` + `runner.spurious` → `TestBundle` → Dexie + queue → result screen → sync attempt.

## Conventions

- Svelte 5 runes, `$state`/`$derived`/`$props`. No external UI framework; CSS in `src/app.css` with large targets.
- `data-testid` on every interactive element used by Playwright: `login-username`, `login-password`, `login-submit`, `home-search`, `home-register`, `patient-uhid`, `patient-name`, `patient-age`, `patient-sex`, `patient-date`, `patient-save`, `start-test-OD`, `start-test-OS`, `check-item-<n>`, `check-diagonal`, `gamma-slider`, `gamma-next`, `dark-steps-ok`, `angle-ok`, `angle-not-ok`, `ambient-ok`, `check-done`, `test-canvas`, `test-start`, `result-tier`, `result-next-eye`, `result-finish`, `sync-now`, `unsynced-count`.
- Time: ISO-8601 UTC strings; ULIDs from `ulid`.
- App version from `package.json` via `__APP_VERSION__` (vite define).
