# Handoff

State of the perimetry screening tool at commit `f1edaed` on `main` (2026-09-11), for whoever picks it up
next, person or agent. `README.md` says what the tool is and how to run it. `Tech.md` says how it is built.
`docs/protocol.md` is the clinical protocol with every constant and the decision log. `CLAUDE.md` (also
`AGENTS.md`) is the rule sheet for automated agents. This file says where things stand and what is open.

## 1. Where things stand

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

1. **Sync conflicts never retried (M5, M15).** A bundle the server rejects is flagged `conflict` on the
   device and then left alone; the queue is one entry per push with head-of-line blocking and unused
   retry fields. Needed: per-entity queue entries, a retry schedule that separates transient errors from
   permanent rejection, and an operator-visible conflict list. Also the remainder of H5: a 401 or 403 on
   sync should clear the cached credential, not only a `revokedUserIds` answer.
2. **Operator-UI localisation (M19).** Patient-facing text is in three locales; the operator screens are
   English via `opStrings.ts` and literal strings. Route them through `t()` with `hi` and `mr` keys.
3. **Postgres runtime (M8).** Schema mirror, migrations and CI portability job exist and the `pg` package
   is installed, but `src/lib/db/client.ts` only opens SQLite. Wire a `postgres://` `DATABASE_URL` to a
   `pg` driver and run the repository tests against it.
4. **Large bundles (M9).** `insertBundle` writes every presentation in one statement; a legal 20k-row
   bundle exceeds SQLite's bound-parameter limit and is reported as a conflict. Chunk the inserts.
5. **Smaller audit items**: M2 byte-deterministic PDF (the header claims it), M16 patient/session-check `enqueue` outside the
   Dexie transaction (test bundles are now atomic), M17 stale-async races in `$effect` loaders, M20 patient search online as well as
   from Dexie, and the LOW list (L1, L2, L5, L8 to L12, L14 to L22).
6. **`.env.example`** could not be written by the automated session (permission rule on `.env*`). The
   intended content is in section 7; create the file by hand.
7. **Recorded audio** for the patient instructions under `static/audio/<locale>/<key>.mp3`; the app
   falls back to speech synthesis today. Hindi and Marathi strings need a clinical read.
8. **Validation** (`docs/validation-plan.md`): the normative study that replaces the placeholder hill
   table, the agreement study against Humphrey, and the manual platform sign-off in
   `docs/platform-matrix.md`, none of which has started.
9. **Housekeeping**: `Lit/` holds local cited papers and is excluded from public Git history and Docker build context; `Keypad.svelte` has no
   importers; `tests/e2e/selectors.ts` lists only the ids the suite uses, the full list is in
   `docs/ARCHITECTURE.md`.

## 7. Environment variables (intended `.env.example`)

```bash
# Database. SQLite file path by default; a postgres:// URL needs the Postgres driver wired up (open item M8).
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

- **Playwright browsers are never downloaded.** `@playwright/test` is pinned to 1.60.0 because its
  builds (chromium-1223, firefox-1522, webkit-2287) are in `~/Library/Caches/ms-playwright`. A newer
  Playwright asks for a build that is not cached and the suite will not start.
- **Full screen** must come from a real click and may neither succeed nor fail inside embedded browsers.
  The start button races the request against a 1.5 s timeout and offers retry or continue.
- **Geometry** comes from the saved 150 mm ruler and visible-corner calibration. A viewport, zoom, DPR or detected display change stops acquisition; it never silently rescales. Use Change display when the browser cannot distinguish identical monitors.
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
