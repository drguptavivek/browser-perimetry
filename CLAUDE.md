# Agent instructions

Browser-based suprathreshold 24-2 visual-field screening for vision-centre triage: one SvelteKit +
TypeScript repo, SQLite through Drizzle, Dexie offline store, PWA. The clinical owner is Dr Vivek Gupta.
Read `HANDOFF.md` first, then `Tech.md`; the protocol and its decision log are in `docs/protocol.md`, and the
evidence and its limits in `docs/scientific-basis.md`.

## Hard rules

- **Ask before deviating from any MUST.** The MUSTs:
  - No moving fixation target. No flickering, ring or contrast-pattern stimuli. Stimulus size never
    scales with eccentricity. No Bayesian (ZEST-style) thresholding with size scaling. These avoid
    third-party patents; a constant-size, different-size stimulus for a separate phase (the gross check)
    is allowed, scaling by eccentricity is not.
  - One stack: SvelteKit + TypeScript on client and server, `adapter-node`, Drizzle + SQLite kept
    Postgres-portable, Dexie, Vitest, Playwright. No Python, Go, WASM or ML anywhere, tooling included.
  - Stimuli last 200 ms, timed with `requestAnimationFrame` and `performance.now()`; every presentation
    row keeps its measured onset, offset and frame count.
- **It is a screening test, not a perimeter.** The owner's words: good enough is fine, edge cases may be
  missed, adequate sensitivity with maximum specificity. When a rule change trades one for the other,
  prefer specificity and say so in the decision log.
- **Ask before changing what a protocol constant means** (tiers, reliability thresholds, stimulus levels,
  the grid, gross-check rules). A bug fix that restores documented behaviour does not need asking.
- Ask before downloading Playwright browsers. `@playwright/test` stays pinned to an exact release whose
  browser builds are in `~/Library/Caches/ms-playwright` (1.66.1 today; download approved 2026-12-22).
- Do not write `.env*` files; a permission rule blocks them. The intended `.env.example` is in
  `HANDOFF.md`.
- Commit only when asked.

## Boundaries that keep the code honest

- `src/lib/psychophysics/` is pure TypeScript: no DOM, `$app`, Dexie or Drizzle imports. `TestRunner`
  is the only place the order of events lives; the canvas presenter, the simulation harness and the
  sim-mode page all drive that same runner. `computeResult()` is the single scoring entry point, used
  live and for server reprocessing.
- Only `src/lib/db/**` imports Drizzle or a database driver; everything else uses `getRepos()`.
- Every constant that affects a level or a classification lives in `src/lib/config/*.json` with a
  `version`; `configVersion()` is stored on every test so it can be rescored later.
- `data-testid` values are the contract with Playwright (`docs/ARCHITECTURE.md` conventions,
  `tests/e2e/selectors.ts`); the `?sim=1` page contract is in `tests/README.md`.
- Every UI string goes through `t()` and exists in all three locales (`en`, `hi`, `mr`); `i18n.test.ts`
  enforces keys and placeholders. Patient-facing strings live under `patient.*`. Engine sentences are
  `clinical.*` keys: the UI renders them in the current language, the PDF always in English.

## Changing protocol behaviour

1. Edit the JSON under `src/lib/config/` and bump its `version`.
2. Add a row to the decision log (`docs/protocol.md` section 8) and correct the section that describes
   the rule.
3. Run `npx vitest run src/lib/psychophysics`, then `npm run simulate:report`, and commit the regenerated
   `docs/simulation-report.md` with the change.
4. If the result screen or the report changes, run `npm run samples` and look at the gallery.
5. Update `HANDOFF.md` when the change opens or closes an item there.

## Commands

| Task | Command |
|---|---|
| Type check | `npm run check` (zero errors is the bar) |
| Unit and simulation tests | `npm test` |
| Persona x field report | `npm run simulate:report` |
| Build and run | `npm run seed`, then `npm run build && npm start` (port 3000) |
| End to end | `npm run test:e2e`; one browser: `npx playwright test --project=chromium` |
| Sample gallery | `npm run samples` with the server on :3000, then open `/samples/index.html` |

Accounts from `npm run seed`: `tech`/`tech123`, `supervisor`/`super123`, `admin`/`admin123`.

## Working with the owner

- They test by hand in a real browser against `npm run build && npm start` on :3000 and report what they
  see. After a rebuild, restart the server and reload open tabs, or the service worker serves the old
  shell.
- They commissioned an external audit (`docs/glm_adit.md`); its disposition table is the open-work list
  for code hardening. Keep that table current when closing an item.
- When a MUST or a protocol constant is in question, put the options and the trade-off in one short
  message and wait for the answer. Do not choose silently.
