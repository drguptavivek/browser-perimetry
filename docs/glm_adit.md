# Code audit — browser-perimetry

**Date:** 2026-09-11 · **Auditor:** GLM 5.3 · **Scope:** full working tree @ `774636b` + uncommitted WIP (`pdf.ts`, `sync.ts`, `sync.test.ts`, `samples.test.ts`)
**Method:** commit-history review (all 21 commits, WIP commits `9a9f116`/`774636b` diffed in detail), three parallel deep audits (psychophysics core, server/API/auth/DB, client/canvas/offline/phases), every HIGH finding re-verified by the lead against source or by execution before inclusion. **No fixes applied** — findings only.

Verification legend: **[EXEC]** reproduced by running code; **[STATIC]** verified against source; **[SCOUT]** reported by an audit pass, mechanism quoted but not independently re-run.

---

## HIGH

### H1. Parquet `test` export throws on any normal dataset — [EXEC]
`src/lib/server/exports/parquet.ts:13` — `NULLABLE.test` omits `grossField`, but `grossField` is null for every test that did not fail the demonstration (`domain.ts`, fixtures default `null`). hyparquet-writer marks the column REQUIRED and cannot encode the null.
Reproduced against the real repo + fixture bundle:
```
rows: 1 grossField: null
test.parquet THROWS: parquet expected Uint8Array value, got object
point_result OK / presentation OK / session_check OK
```
`GET /api/exports/test.parquet` 500s on realistic data. (`completedAt` is correctly in the nullable set; `grossField` is the miss.)

### H2. One touch tap = two responses, one of them "spurious" — [STATIC]
`src/lib/canvas/input.ts:50-58` — `pointerdown` and `touchstart` are separate listeners with no compatibility-event dedup. The presenter's `capturedResponse` guard (`presenter.ts:283-294`) captures the first emit and routes the second to `runner.recordSpurious`. Every patient tap on a touch device therefore (a) logs a spurious press that syncs to the server and pollutes false-positive diagnostics, and (b) always reports `ResponseSource: 'pointer'`, never `'touch'`.

### H3. Pause eats the trial's response window → clinical misclassification — [STATIC]
`src/lib/canvas/presenter.ts:335-354` — on fullscreen-loss/visibility pause the loop calls `endShowing(now)` but never shifts `onsetMs`; after resume, `now - this.onsetMs >= windowMs` (line ~351) fires immediately as a **miss** once the window has elapsed during the pause. Misses drive pass-2 escalation and C_max classification, so an operator fullscreen hiccup mid-trial changes point classifications. These pauses are also never reported to `runner.pauseStarted` (telemetry/reliability blind spot), unlike explicit pauses.

### H4. `finishTest()` can run twice → duplicate synced TestRecords — [STATIC]
`src/routes/(app)/test/[patientId]/+page.svelte:467-472, 512` — on `done`, the page awaits `say('patient.done')` (speech fallback can wait up to ~20 s) before `finishTest()`; during that window Esc-Esc is still armed → `aborted` event → `finishTest()` runs, then the `done` chain resolves and runs it **again**. No idempotence guard; each call mints a fresh `ulid()` testId, saves a second full bundle, and pushes it — one session double-sent with conflicting `abortReason`/`tier`.

### H5. Revoked operator can log in offline indefinitely — [STATIC]
`src/lib/offline/auth.ts:156-163` — any **non-401** server outcome (network error, 5xx, gateway) falls through to `loginOffline()` against the cached argon2id hash. Revocation is only delivered via a successful sync push (`offline/sync.ts:141`), and a revoked user's pushes are rejected server-side — so the revocation list can never reach that device. Stale authorization on a clinical data-capture tool. (Online logins by disabled users are correctly 401'd in `hooks.server.ts`; the gap is offline + the never-deliverable revocation.)

### H6. Home "Device check" status can never be populated — [STATIC]
`src/routes/(app)/+page.svelte:34` reads `getKv('lastSessionCheck')`, but **nothing in the codebase ever writes that key** (only `deviceId`, `clockOffsetMs`, `configVersion` are ever `setKv`'d). The card permanently shows "Not done this session" regardless of reality.

### H7. Sync push never validates device ownership — cross-site attribution — [STATIC]
`src/routes/api/sync/+server.ts:20-24` — `ownsPayload` checks patients' `siteId` and checks'/tests' `technicianId`, but never `deviceId` (payload, session-check, or test level). The test→device FK only rejects *nonexistent* ids, not foreign-site ones: a technician can attribute session checks/tests to another site's real device, polluting that site's per-device dashboards/exports; `touchDevice` (`server/sync.ts:21-48`) will also refresh `lastSeen` on any site's device row (cross-site write).

### H8. `classifyGrossField` ordering shadows the no-signal rule — [STATIC]
`src/lib/psychophysics/classification.ts:186-187` — `understood_min_seen → 'task_not_understood'` is checked **before** the fp-voiding `no_signal` rule. A patient who presses on everything sees all 12 gross points *and* presses the blanks, but is labelled `task_not_understood` ("spots were visible") instead of `no_signal` ("presses carry no spatial information") — the exact patient the fp rule was written for, per the docstring at lines 161-164. Tests never combine all-points-seen with pressed blanks (`classification.test.ts:231-238` uses a hemianope with 6 seen), so the ordering is untested. Triage action differs between the two labels.

---

## MEDIUM

### M1. Server PDF recomputes screening levels under the *current* config and *current* age — [STATIC]
`src/lib/server/report/pdf.ts:477-487` (`buildLevels`) — `planScreeningLevels(eyePoints, test.cF, patient.age)` uses `DEFAULT_CONFIG` (hill-of-vision params, margin, `c_max_device`) and the patient record's **current** age, not the test's `configVersion` or run-time age. For any test run under config 1.1.0–1.3.0 (or after a patient's age was updated), the PDF's numbers map (≥N/<N labels), `clampedPoints` and the deviation-index lower bound can disagree with what actually ran. The client report does it right (`screeningLevelsFromPresentations` off raw presentation rows — `reports/[testId]/+page.svelte:108`); the server has those rows in `TestBundle` too, so the recompute (justified in the comment by "no raw presentation rows") appears unnecessary. Independently found by two audit passes.

### M2. PDF is not byte-deterministic despite the header claim — [STATIC]
`src/lib/server/report/pdf.ts:489-492` — pdfkit derives the trailer `/ID` from the info dict **at construction** (`pdfkit.node.mjs:7051` `CreationDate: new Date()`, `:7064` `generateFileID(this.info)`); pinning `doc.info.CreationDate` afterwards (line 492) is too late. Every render embeds wall-clock ms in `/ID`. Pass `info: { CreationDate }` to the constructor instead.

### M3. A rejected session check 500s the whole push mid-flight — [STATIC]
`src/lib/server/sync.ts:69-73` — tests got try/catch isolation (uncommitted WIP) but `repos.sessionChecks.upsert(check)` did not: a check referencing an unknown device/device-site throws after patients were already written; the device retries the identical payload forever. Inconsistent with the stated policy in the very same WIP diff.

### M4. Sync "idempotency" mutates stored data on re-push — [STATIC]
`src/lib/db/repo/sessionCheck.ts` (full UPDATE in upsert) and `src/lib/db/repo/patient.ts:62-66` — re-pushing an existing session_check id overwrites gamma fields; re-pushing a patient id overwrites name/age/sex. `domain.ts` promises "idempotent on entity ids"; only tests are truly append-once (`insertBundle` duplicate short-circuit). Any replayed/tampered payload rewrites audit/clinical rows.

### M5. Conflict-flagged tests are never retried and silently vanish server-side — [STATIC]
`src/lib/offline/sync.ts:119` deletes the whole queue snapshot regardless of per-entity `conflict: true`; `applyResponse` marks the local test `syncStatus: 'conflict'` and nothing re-enqueues it (only surfacing: a status label on the patient page). Combined with the new server-side catch-all (`server/sync.ts:81-90`), even a *transient* DB error (busy, disk full) is reported as conflict → the test stays local-only permanently. Client also never learns the server-side patient id after re-pointing, so every future push re-triggers the conflict path.

### M6. OIDC discovery failure is cached forever — [STATIC]
`src/lib/server/auth/oidc.ts:43-47` — `configPromise` is assigned once and never reset on rejection; a transient IdP outage at first login leaves every subsequent login 500ing until process restart.

### M7. Supervisor cross-site read rules inconsistent — [STATIC]
`/api/tests` and `/api/patients` (`+server.ts:13-16` / `:10-15`) allow **any supervisor** to read other sites via `?siteId=`, while exports/dashboard/reprocess use `resolveSiteScope` (`auth/scope.ts:19-24`) which permits cross-site only for admin. Also: admin without `?siteId` is silently confined to their own site on `/api/tests`, unlike dashboard/exports where admin = all sites.

### M8. Postgres runtime is half-wired — [STATIC]
`src/lib/db/client.ts:39-40` throws for `postgres://` URLs pointing at `src/lib/db/client.pg.ts` — **which does not exist**; `DB_ENGINE` appears nowhere else. `schema.pg.ts`, `migrations/pg`, `drizzle.pg.config.ts` and the `pg` dependency exist (schema parity is tested in CI), but any deployment setting a postgres `DATABASE_URL` crashes at first request.

### M9. Unbounded multi-row INSERT can exceed SQLite's parameter limit — [STATIC]
`src/lib/db/repo/test.ts:78-93` — `insertBundle` inserts all presentations in one `.values([...])`; validation allows up to 20k presentations × 24 columns ≈ 480k bound parameters vs better-sqlite3's ~32k limit. A large-but-legal bundle fails with "too many SQL variables" and, with the new catch-all, is silently reported as `conflict: true` (see M5). Reads are chunked at 500 (`util.chunk`); writes are not.

### M10. `dashboard.ts` contains literal NUL bytes — [EXEC]
`src/lib/server/dashboard.ts:89-95` — the volume-by-day Map key/separator uses an embedded `0x00` byte in the source (hex-dump verified). Runtime is **correct** (`${siteId}\0${testDate}` + `split('\0')` round-trips; `dashboard.test.ts` passes — an initial audit pass misread this as `split('')` and claimed broken aggregation; disproven by running the test). But `file(1)` reports "data", `grep` skips the file, the `read` tool rejects it as non-UTF-8, and formatters/diffs will mangle it. Replace the NUL with a printable separator.

### M11. Change map drops every central supplement point — [STATIC]
`src/lib/components/ChangeMap.svelte:29` — uses `gridForEye(eye, DEFAULT_CONFIG.grid)` without the central supplement, while `diffPoints`/`summarizeDiffs` count the 24-2C points shown right above it — map and summary disagree (contradicting the component's own doc). Reduced grids (`-reduced`) are likewise not honored. Tests default to 24-2C (`protocol.json` `central_supplement.enabled: true`).

### M12. Compare screen draws `not_found` blind spots as mapped — [STATIC]
`src/routes/(app)/reports/compare/+page.svelte:91,102` — `PointMap` calls omit `blindSpotStatus`, so it defaults to `'mapped'` (solid ellipse) for tests whose blind spot was never found. The report page passes it correctly.

### M13. `?eye=OS` deep link ignored for real runs — wrong-eye risk — [STATIC]
`src/routes/(app)/patients/[id]/+page.svelte:68` links `?step=eye&eye=OS`, but the wizard reads `eye` only inside `simAutoSetup` (`test/[patientId]/+page.svelte:114-115,131`); real sessions start at `'OD'` unless OD was already completed today. Mitigated only by the operator noticing the radio.

### M14. Modifier combos count as patient responses — [STATIC]
`src/lib/canvas/input.ts:21-31` — `isResponseKey` checks `e.key.length === 1` without checking `metaKey/ctrlKey/altKey`, despite the docstring "modifier keys are operator keys and never count". Cmd+R / Ctrl+P during a trial is recorded as a response — can flip an fp_catch to a false positive.

### M15. Sync queue head-of-line blocking + dead retry metadata — [STATIC]
`src/lib/offline/sync.ts:83-119` — the whole queue goes in one POST; any failure retries everything every 60 s. `SyncQueueItem.attempts/lastError` (`offline/schema.ts:24-25`) are never written anywhere. One persistently-rejected entity blocks all later tests from syncing.

### M16. `enqueue` runs outside the Dexie transaction — [STATIC]
`src/lib/offline/store.ts:91-98` — `tests.put`+`bulkAdd` commit, then `enqueue('test', …)`; a crash in between leaves a `pending` test counted by `unsyncedTestCount` but never pushed (no queue entry, no re-enqueue path).

### M17. Stale-async race in `$effect` loaders — [STATIC]
`reports/[testId]/+page.svelte:41-60` (same pattern in compare and patients/[id]) — navigating between ids re-runs the effect; an older `loadBundle` promise can resolve last and render the previous test under the new URL. No request-token/cancellation guard.

### M18. `fullscreenchange` listener leak per run — [STATIC]
`src/lib/canvas/fullscreen.ts:42` — document-level listener with no removal path; the test page creates a fresh controller per run (`+page.svelte:397`), so each eye/session accumulates another permanent listener.

### M19. Operator UI cannot localize — [STATIC]
`opStrings.ts` `tt()` prefers `t('op.*')` but **no locale JSON contains a single `op.*` key** — every operator string falls back to hardcoded English; the header locale switcher is a no-op for the entire operator app. Additionally `hi.json`/`mr.json` ship the whole new `operator.result` block untranslated (English values), violating i18n's own "keys identical across locales with translated values" contract. The newly wired components also hardcode English (`ReliabilityTable.svelte:70-75` headers, `ChangeMap` legend, `PatientCard` 'yr', PDF legend/summary strings).

### M20. Patient search is local-Dexie-only even while online — [STATIC]
`src/lib/offline/store.ts:50-54` — home search scans `offlineDb().patients.toArray()` only; a clinic device cannot find patients registered on other devices (the server endpoint exists; `findPatientByUhid` uses it, name/UHID search never does) → invites duplicate registrations for an existing UHID, which then hit the sync re-pointing path.

### M21. Runner crashes on an empty fitted grid — [STATIC]
`src/lib/psychophysics/runner.ts:122` (`this.demo.nextPoint()!`) — `fitGridToScreen` (`grid.ts:63-76`) returns `{points: [], omitted: all}` without a minimum-points guard, and the wizard has no `points.length` check before constructing the runner (`test/[patientId]/+page.svelte:240`). A mis-entered tiny diagonal or portrait phone screen → all points off-screen → TypeError inside `next()` instead of a clean abort. Same latent issue in `DemoPhase` when the eccentricity-filtered pool is smaller than `demo.count`.

### M22. PDF numbers-map title wraps into the map box — [STATIC]
`src/lib/server/report/pdf.ts` (`drawNumbersMap`, title then `y += 16`) — the ~118-char title at fontSize 11 wraps to two lines over the 515 pt text width (≈26 pt tall), but only 16 pt is reserved; the box border of the numbers map overlaps the second title line.

---

## LOW

- **L1** `scheduler.ts:21-23` — the forced-quadrant/fallback endgame does not guarantee the pinned "never two consecutive same-quadrant" pass-1 invariant (reachable `{A:2, B:1, last:A}` sequence violates it); `scheduler.test.ts` seeds 1-200 just don't hit the degenerate tail. Latent flake / protocol drift on custom omission patterns. [STATIC]
- **L2** `phases/main.ts:146-149` — comment says "phase is complete regardless of pending reliability slots", but a due fixation gap or a ≤27% fp/fn draw still presents a reliability trial after the last stimulus (~0.4 expected extra trials; terminates almost surely). [STATIC]
- **L3** `simulation/matrix.test.ts:134` — generated report header states hill slopes 0.06/0.065/0.07; actual `hill_of_vision.json` 1.1.0 values are 0.033/0.038/0.043. Written artifact is factually wrong. [STATIC]
- **L4** `simulation/harness.ts:65` — `offGridLogThreshold` hardcodes the retired 0.06 log/deg slope; currently unreachable but silently mis-models future off-grid probes. [STATIC]
- **L5** `rng.ts:31` — `pick([])` returns `undefined` typed as `T`. All current call sites guard; exported API is a foot-gun. [STATIC]
- **L6** `runner.ts:196-204` — `report()` after `abort()` throws ("report() without an outstanding trial") instead of discarding the in-flight row; a presenter reporting a stimulus that was aborted mid-window gets an exception. [STATIC]
- **L7** `db/repo/session.ts:35-38` — `purgeExpired()` never called; expired `auth_session` rows accumulate forever. [STATIC]
- **L8** `dashboard.ts:150` — hardcoded 200 ms stimulus duration duplicates `protocol.stimulus_duration_ms`, contradicting the file's own anti-drift policy note. [STATIC]
- **L9** `exports/rows.ts:39-45` + `db/repo/test.ts:103-110,186-190` — `test`/`point_result`/`presentation` exports silently capped at 1000 tests with no `truncated` flag (dashboard has one); no `ORDER BY`, so "first 1000" is rowid order (oldest-biased); presentation export not ordered by `seq` unlike `bundle()`. [STATIC]
- **L10** `routes/api/users/[id]/+server.ts:28-42` — no self-protection: an admin can demote/deactivate themselves or the last admin; no password policy/username format on create. [STATIC]
- **L11** `routes/api/site-config/+server.ts:26-40` — `kind` only checked non-empty; `payload` unbounded; `from`/`to` never date-validated anywhere. [STATIC]
- **L12** `auth/local.ts` login — username enumeration via timing (argon2 only runs for known usernames); no rate limiting. Documented-by-design PHC-hash exposure to the client remains an accepted XSS→offline-crack risk worth tracking. [STATIC]
- **L13** `validation.ts:326-330` — 400 explainer echoes attacker-controlled values (can include PHI names) into error bodies. [STATIC]
- **L14** `server/backup.ts:62-66` — "nightly" backup is a 24 h interval from boot (drifts); every server instance schedules its own timer writing the same file. [STATIC]
- **L15** `server/reprocess.ts:60-67` — every call appends a fresh row (no dedupe on (testId, configVersion)); repeated identical requests accumulate unbounded. Reprocess determinism itself verified sound. [STATIC]
- **L16** `server/seed.ts:37-39` — demo accounts admin/admin123 etc.; no env guard against seeding a production DB. [STATIC]
- **L17** `auth/oidc.ts:62-74` — JIT provisioning trusts IdP role claims directly (subject with 'admin' role gets admin, no allow-list). Deployment-config risk. [STATIC]
- **L18** `presenter.ts:216-235` — `phaseAudioDone`/`resumeFromPause`/`declineRest`/`finishRest` don't check `this.stopped`; a late audio promise after destroy re-enters `advance()` with no rAF loop. Latent. [STATIC]
- **L19** `components/Keypad.svelte` — dead component, no importers. `Toast.svelte:3` imports `'./toastStore.svelte'` for a `.svelte.ts` module (Vite-extension resolution hazard). `(app)/+layout.svelte:54-60` — `handleSyncNow` catch is dead code (`syncNow` never throws); `lastError` never rendered → sync failures silent. [STATIC]
- **L20** PDF polish — raw enum reasons (`fixation_losses, …`) where FieldSummary localizes; "Unreliable (N pause(s) taken)" attributes unreliability to pauses even when the reason was FL/FP/FN; `pct()` 'n/a' vs client '0%' for 0/0. [STATIC]
- **L21** `test/[patientId]/+page.svelte` — gamma-restart button reuses the "Confirm match" label; geometry is computed from `window.screen` but "Continue anyway" (non-fullscreen) renders into a smaller viewport, so far-peripheral stimuli can be clipped (presenter re-centers; mid-periphery OK). [STATIC]
- **L22** Test-vs-implementation gaps: `screen3` classification paths untested; concordance supplement-point sector mapping untested; `takeNextDifferentQuadrant` has no direct test; `estimateGamma` NaN-`gammaUsed`-on-reject contract unpinned; `GrossPhase.presentations_per_point > 2` loop dead under current config. [STATIC]

---

## Verified sound (explicit checks, no finding)

- **Symbol parity PointMap.svelte ↔ PDF** — open circle / left-half-filled relative / filled square absolute, dashed-unfilled low confidence, grey excluded points, BS ellipse 2.75°/3.75°, number brackets `≥N`/`<N`/`<0`, N/T label sides per eye: identical. PDF `numberLabel` matches PointMap's `label()` including the `?? 0` fallback.
- **Screening/staircase/units** — deg↔mm↔px chains, contrast↔dB (`c_max=9` ⇔ stimulusLinear 1.0 exactly), gamma round-trip, age-decade slope, clampedHigh counts, deviation lower-bound sign/rounding and blind-spot exclusion from counts and denominator all match pinned tests.
- **OD/OS symmetry** — grid mirroring, expected blind spot, gross-phase mirroring, anatomical id keying consistent both eyes.
- **MainPhase queues** — pass1/pass2/cmax escalation, lucky-hit neighbour recheck, quadrant rule across queues, fp/fn interleave internally consistent with `classifyPoint`.
- **Auth/CSRF baseline** — Origin check on all mutating `/api/**`, `httpOnly`+`lax`(+secure in prod) session cookie, 12 h TTL matched client/server, OIDC state+PKCE with path-scoped 10-min flow cookie, inactive-user 401, 404-not-403 scoping on test reads.
- **CSV export** — RFC 4180 escaping; shared `EXPORT_COLUMNS` prevents CSV/parquet drift.
- **Sync boundary** — patients' `siteId` and checks'/tests' `technicianId` verified against the authenticated pusher; `patients.upsert` `{conflict, serverId}` contract matches the WIP destructuring; `insertBundle` duplicate short-circuit is append-once; server echoes every received id so the client's snapshot `bulkDelete` cannot lose unacknowledged data.
- **SQLite/PG schema parity** — column-by-column comparison of `schema.ts` vs `schema.pg.ts` and migrations 0000-0002 in sync (parity test in CI).
- **canvas/render.ts DPR handling** and onset/offset frame-timestamp logic across all exit paths.

## Corrections during audit (claims checked and rejected)

1. Initial server-side pass claimed `dashboard.ts:95` uses `key.split('')` destroying volume aggregation ("must fail its own test"). **Disproven:** ran `dashboard.test.ts` → passes; hex dump shows the separator is a literal NUL byte that round-trips correctly at runtime. Real issue is the NUL-in-source hygiene problem (M10).
2. The parquet failure mechanism was reported as REQUIRED-null "value is undefined"; the actual reproduced error is `parquet expected Uint8Array value, got object` — same root cause (`grossField` null in a non-nullable column), different message. H1 stands as executed.

## WIP-state assessment (uncommitted diff + WIP commits)

- `9a9f116` + `774636b` (report components + rewiring) are coherent: props wired, i18n keys present in en.json, result/report screens share `FieldSummaryResult`; the removed ad-hoc SVG map was fully superseded. Residual gaps are M11/M12/M19 above.
- Uncommitted `pdf.ts` rework is functionally complete but carries M1, M2, M22, L20 and a dead `levels` parameter in `drawPointMap` (`void levels`).
- Uncommitted `sync.ts` (patient re-pointing + per-bundle error isolation) works as designed and its tests are meaningful, but interacts badly with the client: conflicts are terminal (M5), session checks kept the old fail-whole-push behavior (M3), and the catch-all conflates transient DB errors with permanent rejection (M5/M9).
- Uncommitted `samples.test.ts` UHID change (`sc.name`-derived) is safe — scenario names are unique (28 checked).

---

## Disposition (2026-09-11, after the audit)

| Finding | Status | Where |
|---|---|---|
| H1 parquet `grossField` | fixed | `exports/parquet.ts` nullable set |
| H2 touch counted twice | fixed | `canvas/input.ts`: touch-origin pointerdown ignored |
| H3 pause consumed the window | fixed | `presenter.ts`: an interrupted trial is abandoned and re-presented; ISI waits out the pause |
| H4 `finishTest` twice | fixed | idempotence guard in the test page |
| H5 offline login for revoked users | fixed | sync and auth-check 401/403 clear the captured credential/session; transport-only cached fallback, explicit fresh-login recovery, and switched-user protection are tested |
| H6 device-check card | fixed | `lastSessionCheck` written after every check |
| H7 device ownership on sync | fixed | route checks check/test `deviceId` against the payload and the device's site against the user's |
| H8 gross-check rule order | fixed | blank-press rule first |
| M1 PDF levels recomputed | fixed | levels from the recorded presentations |
| M3 session-check rejection | fixed | isolated like tests |
| M6 OIDC discovery cached on failure | fixed | promise reset on rejection |
| M11 change map grid | fixed | `gridVariant` prop |
| M12 compare blind spot | fixed | status passed |
| M13 `?eye=` deep link | fixed | honoured for real runs |
| M14 modifier combos | fixed | ignored |
| M18 fullscreen listener leak | fixed | `dispose()` on stop |
| M21 empty fitted grid | fixed | minimum of 24 points, operator message |
| L3, L4, L6, L7, L13 | fixed | report header, harness off-grid slope, report-after-abort discarded, hourly session purge, explainer names paths only |
| 404 rendering 500 (found during triage) | fixed | unmatched routes answered directly in `hooks.server.ts` |
| M22 PDF map-title wrapping | fixed in Astra follow-up | title uses actual rendered height; summary/legend/detail rows use measured heights; footer pagination repaired and PDF renders checked |
| M16 atomic enqueue | fixed | patients, session checks and test bundles save atomically with their queue entries; rollback and revision tests cover failed enqueue and concurrent saves |
| L20 reliability explanation | fixed in part | computed reasons shown instead of attributing every failure to pauses; full PDF localisation remains open |
| M5, M15 sync recovery | fixed | explicit per-entity outcomes, bounded backoff, manual conflict retry, revision-aware acknowledgements, dependency isolation and legacy duplicate-queue consolidation |
| M8 Postgres runtime | fixed | URL-selected PostgreSQL repository, automatic migrations, lifecycle handling and real-database contract tests, including export ordering and capacity |
| M9 large bundles | fixed | chunked child inserts inside one transaction; 20,000-presentation round trips and later-chunk rollback tested on SQLite and PostgreSQL; production HTTP limit raised to 32 MB |
| M20 online patient search | fixed | site-scoped server search/detail merged with local records; selected remote patients cached without enqueue; cross-site cached reports denied |
| Export truncation/order (follow-up review) | fixed | uncapped export-specific test selection, deterministic ordering for tests, children, session checks and devices; more than 1,000 matching tests verified |
| M19 | closed locally | 2026-12-22: every operator string is in `en`/`hi`/`mr` and `t()` follows the locale switcher live; blind back-translation in `docs/translation-review.md`. Clinical read of the Hindi and Marathi text still pending; the PDF stays English |
| L19 (`Keypad.svelte`) | closed locally | unused component deleted 2026-12-22 |
| M2, M17, remaining LOW | open | byte-deterministic PDF, remaining stale-async loaders and historical LOW items remain outside the six-finding hardening pass |
