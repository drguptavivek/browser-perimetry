# Perimetry screening

A browser-based **suprathreshold 24-2 visual-field screening tool** for vision centres. A technician runs a
patient through a full-screen test on a 23.5–24 inch (or larger) IPS monitor at about 35 cm and gets back a
triage tier, RED / AMBER / GREEN / RETEST, with a one-sentence action.

**It is a triage tool, not a diagnostic perimeter.** It never measures thresholds; each point is known only
as a bracket (seen at a screening level, seen only at the screen's maximum, not seen). A RED or AMBER result
means "refer for formal perimetry", never a diagnosis. The shipped constants are placeholders until the
normative study in `docs/validation-plan.md` has run.

## Quick start

```bash
npm install
```

```bash
npm run seed
```

```bash
npm run build && npm start
```

Then open http://localhost:3000. Seeded local accounts: `tech` / `tech123` (technician),
`supervisor` / `super123`, `admin` / `admin123`. `npm run dev` gives a live-reload server instead of the
production build. With Docker: `docker compose up` (app + Keycloak; `--profile pg` adds Postgres for the
portability job).

Environment variables are listed in `docs/ARCHITECTURE.md` (auth model) and `docker-compose.yml`:
`DATABASE_URL`, `ORIGIN`, `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_REDIRECT_URI`,
`BACKUP_ENABLED`, `BACKUP_DIR`.

`DATABASE_URL` accepts a SQLite path or a `postgres://` / `postgresql://` URL. Both runtimes apply their
migrations automatically. Use the same URL for `npm run seed` and `npm start`; PostgreSQL backups require
`pg_dump` rather than the SQLite file-backup command. The production launcher defaults `BODY_SIZE_LIMIT`
to `32M` for full telemetry bundles; reverse proxies must allow the same request size.

## Running a test manually

1. Sign in, register a patient (UHID, name, age, sex), press **Start test — OD**.
2. Eye step: occluder on the fellow eye, eye about 35 cm from the screen (a distance card is enough),
   confirm the date.
3. Device check: room, screen and monitor-settings checklist, saved display calibration (15 cm ruler and
   visible corners), brightness match (slide until the grey square vanishes into the stripes, twice),
   dark-step chart, viewing angle, reflections.
4. Press **Start**. The browser goes full screen. The patient presses **any key, the mouse, the touchpad or
   the screen** whenever a spot appears. Escape twice aborts.
5. The result screen shows the tier, the action sentence, the point map with legend and blind spot, the
   numeric dB-bracket view, the indices and the reliability table. The test syncs to the server in the
   background; reports live at `/reports/<id>` and `/api/reports/<id>.pdf`.

The full operator procedure, including external displays on iPad and Android and the audio scripts, is in
`docs/operator-guide.md`.

## Scripts

| Script | Does |
|---|---|
| `npm run dev` / `build` / `start` / `preview` | Vite dev server; production build (`adapter-node`, `build/`); run it; preview it. |
| `npm run check` | `svelte-kit sync` + `svelte-check` (zero errors is the bar). |
| `npm test` | `vitest run`: engine, server, offline, component tests. |
| `npm run simulate` | The synthetic-field regression suite (1000 runs per fixture). |
| `npm run simulate:report` | Persona x field matrix; writes `docs/simulation-report.md`. |
| `npm run test:e2e` | Playwright (chromium, firefox, webkit) against the built server; see `tests/README.md`. |
| `npm run samples` | Simulates every scenario for both eyes, pushes them to the local server (must be up on :3000), screenshots the reports and writes `samples/index.html`, served at `/samples/index.html`. Output is gitignored; regenerate it. |
| `npm run seed` / `backup` | Seed the selected database; SQLite file backup. |
| `npm run db:generate` / `db:generate:pg` / `db:migrate:pg` | Drizzle migrations for SQLite and the Postgres mirror. |

## Repo layout

| Path | What |
|---|---|
| `src/lib/psychophysics/` | The protocol engine: geometry, grid, luminance, staircase, screening levels, classification, tier, runner, indices, simulation harness, personas, synthetic fields. Pure TypeScript, no DOM. |
| `src/lib/config/` | Versioned constants: `protocol.json`, `hill_of_vision.json`, `grid_24-2.json`, `sector_map.json`. |
| `src/lib/canvas/` | The full-screen test loop: presenter, renderer, input capture, fullscreen, gamma patch. |
| `src/lib/offline/` | Dexie store, sync queue, offline login. |
| `src/lib/db/`, `src/lib/server/` | Drizzle schema and repositories; auth, sync, reprocessing, PDF, exports, dashboard. |
| `src/routes/` | Operator app (`(app)/`), login, server API (`api/`). |
| `src/lib/components/` | Point map, legend, field summary, reliability table, tier badge, comparison. |
| `tests/e2e/` | Playwright: workflow, offline, randomisation, timing, patient scenarios, sample gallery. |
| `docs/` | See the index below. |

## Docs index

- `HANDOFF.md`: where the project stands, what was verified, decisions pending, open work, gotchas. Start here.
- `CLAUDE.md` (also reachable as `AGENTS.md`): the rules an automated agent must follow in this repo.
- `Tech.md`: technical overview, how the pieces fit, and how to change them safely.
- `tests/README.md`: the end-to-end specs and the `?sim=1` simulated-observer contract.
- `docs/protocol.md`: the clinical protocol as implemented, every constant and its rationale, the decision log.
- `docs/simulation-model.md`: the observer, persona and field models, and how to extend them.
- `docs/simulation-report.md`: generated persona x field results.
- `studies/README.md`: tracker of every protocol version and tried change, with results, failed assumptions and evidence gaps.
- `docs/scientific-basis.md`: the evidence for each design choice, what the test can and cannot do, other
  implementations, IPS standards, references.
- `docs/prior-art.md`, `docs/validation-plan.md`, `docs/platform-matrix.md`, `docs/operator-guide.md`, `docs/fhir.md`, `docs/ARCHITECTURE.md`.

## Licence

MIT, see `LICENSE`. It covers this project's code and documents. Data, papers and code from other projects are linked, not
included, and keep their own terms.
