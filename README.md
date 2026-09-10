# Perimetry screening

A browser-based **suprathreshold 24-2 perimetry screening tool**: a technician runs a patient through a
fixed-distance, full-screen visual-field test on an ordinary monitor or tablet, and gets back a coarse
tier (RED/AMBER/GREEN/RETEST) and an action sentence.

## What this is — and is not

- **It is a triage / screening tool**, meant to flag patients who should see an eye-care professional for
  a formal visual field exam (Humphrey/Octopus perimetry). A RED or AMBER result is a referral signal,
  not a finding.
- **It is not a diagnostic instrument.** It reports a three/four-way category, never a sensitivity value
  in dB, never a probability map, and is not a substitute for formal perimetry, OCT, or clinical
  examination.
- **It is not yet clinically validated.** `docs/protocol.md`'s "Known consequences" section documents,
  with numbers from this repo's own simulation harness, specific known limitations of the shipped
  constants (most notably: the age/eccentricity model needs to be replaced with real normative data
  before deployment — see `docs/validation-plan.md`). Read that before treating any result as more
  reliable than "worth a second look."

See `docs/prior-art.md` for exactly which established perimetry techniques this tool adapts (and which it
deliberately does not implement).

## Quick start

```sh
npm install
npm run seed   # see "Scripts" below — creates/migrates the local SQLite DB and a technician login
npm run dev
```

Or with Docker (app + Keycloak for SSO; add `--profile pg` for the Postgres portability target):

```sh
docker compose up
# docker compose --profile pg up   # also starts the postgres service
```

`docker-compose.yml` documents every environment variable it sets (there is no `.env.example` in this
repo yet — see `docs/ARCHITECTURE.md`'s auth-model section and `docker-compose.yml`'s own comments for
the full list, principally `DATABASE_URL`, `ORIGIN`, and `OIDC_*`).

## Scripts

From `package.json`, as of this writing:

| Script | Does |
|---|---|
| `npm run dev` | Vite dev server. |
| `npm run build` | Production build (`@sveltejs/adapter-node`, output to `build/`). |
| `npm run preview` | Preview the production build locally. |
| `npm run check` / `check:watch` | `svelte-kit sync` + `svelte-check`. |
| `npm test` | `vitest run` (whole repo). |
| `npm run test:watch` | `vitest`, watch mode. |
| `npm run test:e2e` | `playwright test` (`playwright.config.ts`; see `tests/README.md`). |
| `npm run simulate` | `vitest run src/lib/psychophysics/simulation` — the synthetic-field regression suite `docs/protocol.md` §7's numbers came from. |

**Not yet in `package.json` — needed by the workflows above and by CI (`.github/workflows/ci.yml`), and
owned by whoever builds `scripts/seed.mjs` / the Postgres schema mirror, not this documentation pass:**

| Suggested script | Would run |
|---|---|
| `seed` | `node scripts/seed.mjs` — seed/migrate a local SQLite DB with a technician login and minimal site/device fixtures (`tests/README.md` documents exactly what the e2e suite assumes this produces). |
| `db:generate` | `drizzle-kit generate` (SQLite, `drizzle.config.ts`) — regenerate migrations from `src/lib/db/schema.ts`. |
| `db:generate:pg` | `node scripts/gen-pg-schema.mjs && drizzle-kit generate --config drizzle.pg.config.ts` — keep `schema.pg.ts` and its migrations in lock-step with the SQLite schema. |
| `db:migrate:pg` | `drizzle-kit migrate --config drizzle.pg.config.ts` — apply Postgres migrations (what `.github/workflows/ci.yml`'s `pg-portability` job runs directly, since the script doesn't exist yet). |

## Repo layout

```
src/lib/psychophysics/   Pure protocol engine — grid, geometry, luminance, staircase, screening,
                         classification/tier, concordance, the headless TestRunner, and the
                         deterministic simulation harness. No DOM/framework imports (docs/ARCHITECTURE.md).
src/lib/config/          Versioned constants: protocol.json, hill_of_vision.json, grid_24-2.json,
                         sector_map.json.
src/lib/canvas/          The full-screen test loop (rendering, input, timing, fullscreen).
src/lib/db/              Drizzle schema (SQLite + generated Postgres mirror), migrations, repositories.
src/lib/server/          Server services: auth, sync, reprocessing, report/export generation.
src/lib/offline/         Dexie schema, offline store, sync queue, cached-credential login.
src/lib/i18n/            en/hi/mr strings, locale switching, instruction audio playback.
src/lib/components/      Shared Svelte UI components.
src/routes/              SvelteKit routes: operator app + JSON API (docs/ARCHITECTURE.md has the full map).
docs/                    Protocol, prior art, validation plan, platform matrix, operator guide, FHIR
                         mapping, architecture (see "Docs index" below).
tests/e2e/               Playwright end-to-end suite; tests/README.md documents the sim-mode contract.
```

## Testing

- **Unit / protocol logic**: `npm test` (or `npm run test:watch`). `src/lib/psychophysics/` has the bulk
  of the meaningful test coverage — geometry, luminance, staircase, screening, classification, scheduler,
  runner, reprocessing, and `concordance.ts`.
- **Simulation regression**: `npm run simulate` runs the synthetic-field batch simulations
  (`src/lib/psychophysics/simulation/`) that back `docs/protocol.md`'s "Known consequences" numbers and
  `docs/validation-plan.md`'s config-change gating process.
- **End-to-end**: `npm run test:e2e` (Playwright, `playwright.config.ts`, `tests/e2e/`). Requires a build
  and a seeded database first — see `tests/README.md` for the exact contract (including the `?sim=1`
  simulated-observer mode the suite drives the app through) and `.github/workflows/ci.yml`'s `e2e` job
  for the working CI sequence.
- **Postgres portability**: `.github/workflows/ci.yml`'s `pg-portability` job migrates a real Postgres
  instance from `src/lib/db/schema.pg.ts` and asserts every expected table exists — this is the
  automated check behind the "SQLite by default, Postgres-portable" claim in `docs/ARCHITECTURE.md`.

## Docs index

| Doc | Covers |
|---|---|
| `docs/ARCHITECTURE.md` | Module ownership, routes, API, auth/offline model, data flow, `data-testid` conventions. |
| `docs/protocol.md` | The clinical protocol exactly as implemented — every constant, the algorithms, and an honest "known consequences of the starting constants" section with real simulation numbers. |
| `docs/prior-art.md` | What established perimetry technique each design choice adapts, and what was deliberately left out. |
| `docs/validation-plan.md` | Normative study, agreement study (vs. HFA 24-2 SITA), technician usability study, and how the simulation harness / data exports / reprocessing endpoint feed them. |
| `docs/platform-matrix.md` | Manual sign-off matrix (OS × browser × external display) for behaviour the automated Playwright suite can't cover, and notes on what it does cover. |
| `docs/operator-guide.md` | Step-by-step technician procedure: room/device setup, device check, running a test, patient instructions (English/Hindi/Marathi audio scripts), pauses, results, syncing. |
| `docs/fhir.md` | Documented (not implemented) mapping of a completed test to a FHIR R4 `Observation`. |
| `tests/README.md` | The e2e suite's seed-data assumptions and the `?sim=1` simulated-observer contract. |
