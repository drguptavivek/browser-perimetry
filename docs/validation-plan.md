# Validation plan

This plan exists because `docs/protocol.md` §7 documents, with simulation numbers, that the shipped
`hill_of_vision.json` is a placeholder that already saturates the device's contrast range for most
adults (§7a) and cannot be trusted to separate genuine peripheral loss from a device-ceiling artefact
(§7d). Nothing in this document is optional groundwork — the normative study below is the specific,
required step before this tool's RED/AMBER output can be used for anything beyond internal testing.

Three studies, run in this order because each one's output is an input the next one needs:

1. **Normative study** — replaces `hill_of_vision.json` with data instead of an assumption.
2. **Agreement study** — measures how well the resulting tiers track a reference standard (HFA 24-2
   SITA), using the *validated* hill-of-vision table from step 1.
3. **Technician usability study** — can run in parallel with either, since it evaluates the workflow and
   instructions, not the scoring constants.

## 1. Normative study

**Objective.** Measure the true relationship between Weber contrast threshold, eccentricity, and age,
separately for enough monitor models to know whether one `hill_of_vision.json` can serve every deployed
device or whether per-model (or per-site, via `site_config`) tables are required.

**Sample.** 100 eyes, one eye per healthy volunteer (no history of glaucoma, retinal disease, or
uncorrected refractive error beyond ±3 D), stratified into age bands chosen to bracket and refine the
current model's single breakpoint at 50 (`hill_of_vision.json`'s `age_breakpoint_years`):

| Band | Target n | Purpose |
|---|---|---|
| 18–29 | 15 | Confirms the base slope (`0.06 log/deg`) at its intended reference population. |
| 30–39 | 15 | |
| 40–49 | 15 | Last band below the current breakpoint. |
| 50–59 | 15 | First band above the breakpoint; tests whether the +0.005/decade increment starts correctly at 50. |
| 60–69 | 15 | |
| 70–79 | 15 | |
| 80+ | 10 | Smaller target n given recruitment difficulty; still needed since §7a shows this band already exceeds the device's contrast range under the current model. |

**Devices.** ≥ 5 distinct monitor models spanning the platform matrix (`docs/platform-matrix.md`):
at minimum, one each of a 22" and a 27"+ panel, one laptop-integrated panel, one Android tablet/phone
screen, and one iPad screen — because §1.5 of `docs/protocol.md` shows panel geometry alone changes
which grid points are even testable, and panel technology (LCD vs OLED, local dimming) affects the
gamma and dark-step behaviour §2.2–2.3 exist to catch. Each volunteer is tested on **at least 2** of the
5+ devices (a partially-crossed design) so device is not fully confounded with subject.

**Procedure.** A research test mode presents each 24-2 point with its own short up/down staircase (the
same method already implemented for the foveal anchor, `staircase.ts` — reused per point rather than
invented fresh) instead of the production single-suprathreshold-presentation screening pass, to recover
a true per-point threshold rather than a seen/not-seen category. This is materially longer than a
production test and is run once per eye per device, not as a patient-facing screening test.

**Analysis.** Mixed-effects regression, `log10(threshold) ~ eccentricity + age_band + device_model +
(1 | subject)`, fit to the pooled per-point thresholds. Outputs:

- A re-fitted `base_slope_log_per_deg` and per-decade increment (replacing the current 0.06 /
  +0.005-per-decade pair) — or, if the data show the relationship is not well captured by a single
  slope + breakpoint (e.g. a genuinely curved fall-off, or a materially different breakpoint age), a
  revised functional form. Either way the output is a new `hill_of_vision.json` with its `version` bumped
  and a real `source` citation replacing the current placeholder string.
- A device-model term's effect size and significance determines whether one table suffices
  (`configVersion()`-wide) or whether per-device/per-site tables are needed (the `site_config` table
  already exists for exactly this: `kind: 'hill_of_vision'` rows with `status: 'proposed' | 'approved' |
  'retired'`, keyed by `siteId` — see §4).
- Before any candidate table reaches a real device, it is run against the **simulation harness's**
  synthetic fixtures (`FIELDS.normal`, `.arcuate`, `.nasal_step`, `.hemianopia`,
  `.generalised_depression`, `randomNoiseField`) with the candidate `hillOfVision` substituted into a
  `ConfigBundle`, and the existing `expectedTiers` assertions (`simulation/harness.test.ts`) re-checked.
  This catches a candidate table that would, for example, make `FIELDS.normal` no longer reliably GREEN,
  or make the arcuate fixture's RED rate drop — a regression the human normative study alone would not
  surface until the much slower agreement study.

## 2. Agreement study

**Objective.** Given a normative-study-validated `hill_of_vision.json`, measure how well this tool's
RED/AMBER/GREEN/RETEST tier agrees with Humphrey Field Analyzer 24-2 SITA (Standard or Fast, whichever
is the comparison clinic's routine protocol — record which) on the same eyes.

**Sample.** 150 eyes, same-day (or within 1 week) HFA 24-2 SITA and this tool, spanning the disease
spectrum rather than only clear-cut cases: normal, glaucoma suspect, and confirmed glaucoma of varying
severity. Two reference-positive criteria are used, since they capture different things a screening tool
should catch:

- **MD ≤ −6 dB** on the HFA printout (moderate-or-worse diffuse/focal loss by the standard MD severity
  banding).
- **GHT (Glaucoma Hemifield Test) outside normal limits** (catches localized/early loss that a
  diffuse MD cutoff can miss).

**Sample size rationale.** Targeting ±8 percentage points of precision on sensitivity (assumed ≈ 85 %)
and ±7 points on specificity (assumed ≈ 90 %) at 95 % confidence:

```
n_diseased  = 1.96² × 0.85 × 0.15 / 0.08²  ≈ 77
n_reference = 1.96² × 0.90 × 0.10 / 0.07²  ≈ 71
```

≈ 77 eyes meeting a reference-positive criterion plus ≈ 71 reference-negative eyes ≈ **148**, rounded to
**150** — i.e. roughly half-and-half recruitment by reference status, not a random unselected sample
(which would under-represent disease relative to community prevalence and starve the sensitivity
estimate). Recruitment should track actual observed MD/GHT status, adjusting the split if pilot data
shows sensitivity or specificity far from the assumed 85 %/90 %.

**Test–retest.** A subgroup of at least 50 eyes (drawn across all three disease strata) repeats this
tool's test **one week** later, same eye, same device where possible. Tier is treated as an ordinal
4-level outcome (RETEST is excluded from the agreement calculation itself, but its *rate* — how often a
repeat test yields RETEST rather than a stable tier — is reported separately, since a high RETEST rate
undermines usability regardless of what the *scored* tests agree on).

**Analysis plan.**

- Sensitivity/specificity of **RED vs not-RED** and of **AMBER-or-worse vs GREEN** against each
  reference criterion separately (four 2×2 tables), with exact (Clopper–Pearson) 95 % confidence
  intervals given the modest expected cell counts.
- Tier treated as an ordinal test against each binary reference criterion (ROC-style curve over the
  three cut points RED-only / RED-or-AMBER / any-non-GREEN) to see whether AMBER is doing useful
  intermediate work or just adding noise.
- Test–retest agreement: weighted Cohen's kappa on the ordinal tier (RED/AMBER/GREEN), plus the RETEST
  rate itself as a plain proportion with a confidence interval.
- Subgroup analysis by whether the field defect's location falls in a disc sector already flagged
  abnormal on OCT/disc photo (the `concordance()` `priority` flag, `src/lib/psychophysics/concordance.ts`)
  — does restricting to `priority = true` cases raise sensitivity at an acceptable cost to specificity,
  i.e. is structure-function concordance worth surfacing as an additional screening signal beyond the
  tier alone.
- All analyses re-run once for the shipped `hill_of_vision.json` (to document the baseline this plan
  exists to replace) and once for the normative-study-derived table, so the agreement study also serves
  as an end-to-end check that step 1 actually improved accuracy rather than just changing which points
  saturate the device range.

## 3. Technician usability study

**Objective.** Confirm the workflow (`docs/operator-guide.md`) and patient-facing instructions
(audio scripts, also in `docs/operator-guide.md`) are usable by technicians who did not build the tool,
before wider rollout.

**Sample.** 10 technicians, none of whom were involved in this tool's development, each running:

- 2–3 practice tests (not counted in the results) to get past the first-use learning curve.
- 10 assessed tests each on volunteer subjects (100 tests total across the group), covering a mix of
  easy (young, cooperative) and harder (elderly, mild tremor, limited English/Hindi/Marathi fluency)
  subjects so the instructions are tested where they are most likely to fail.

**Measures.**

- Device-check completion time and first-attempt pass rate per step (`check-item-<n>`,
  `check-diagonal`, `gamma-slider`, `dark-steps-ok`, `angle-ok`, `ambient-ok`) — a step with a low
  first-attempt pass rate across technicians indicates unclear instructions or an unrealistic tolerance,
  not necessarily technician error.
- Full-test completion time distribution, and RETEST rate attributable to technician-controlled factors
  (wrong occluder eye, mid-test pause mishandling, ended session early) versus patient-controlled factors
  (demo failure, reliability failure) — cross-checked against `abortReason` and `reliability.reasons` on
  the resulting `TestRecord`, not technician self-report alone.
- System Usability Scale (SUS) questionnaire per technician after their 10 assessed tests.
- Structured feedback specifically on the audio instruction scripts (§ `docs/operator-guide.md`) in each
  technician's working language, since those scripts are marked in that document as pending native
  clinical-speaker review — this study is one of the inputs to that review, not a substitute for it.
- Inter-technician reliability: a small number of subjects (≥ 10) tested by two different technicians
  within the same day, to see whether tier depends on who is running the test.

## 4. How the simulation harness and exports feed all three studies

- **`src/lib/psychophysics/simulation/`** (`harness.ts`, `observer.ts`, `fixtures/fields.ts`) is the
  first gate for *any* proposed change to `protocol.json` or `hill_of_vision.json`, run before that
  change is proposed to a real site. It answers "does this candidate config still score known synthetic
  pathology the way we intend" (`npm run simulate`) at effectively zero cost per run, long before a
  normative or agreement study could catch the same regression. It cannot validate the *human* numbers
  (a synthetic observer's psychometric function is an assumption, not a measurement) — that is what
  studies 1 and 2 are for — but it validates that the *scoring logic* built on top of those numbers
  keeps behaving sensibly as the numbers change.
- **`GET /api/exports/[entity].csv` and `.parquet`** (`entity` ∈ `test`, `point_result`, `presentation`,
  `session_check`, `device`) are the actual data-extraction path for both human studies. The normative
  study's regression (§1) needs point-level, presentation-level raw data — eccentricity, presented
  contrast, response — which only the `presentation` export carries; the agreement study's tier
  comparison only needs the `test`-level export (tier, reliability counts, `configVersion`); the
  usability study's timing analysis needs `session_check` (device-check pass/fail per step) joined to
  `test` (duration, abort reason). Each export is scoped by `siteId`/date range at the API level
  (`ARCHITECTURE.md`), so a multi-site normative study pulls per-site exports and pools them, keeping the
  site-scoping boundary intact throughout analysis rather than requiring direct database access.
- **`POST /api/reprocess`** (`{ testIds, config }` → stored `reprocessed_result` rows, original `test`
  row untouched) is what makes the normative study's output actionable without re-testing anyone. Once
  step 1 produces a candidate `hill_of_vision.json`:
  1. It is proposed as a `site_config` row (`kind: 'hill_of_vision'`, `status: 'proposed'`).
  2. Every historical test at that site (or a held-out evaluation subset) is reprocessed against it via
     `POST /api/reprocess`, which calls the same `computeResult()` the original scoring used
     (`reprocess.test.ts` demonstrates this is idempotent under an unchanged config and changes *only*
     the tests whose classification actually depends on the modified constants) — producing, for free,
     a retrospective answer to "how would the agreement study's 150 eyes have scored under this
     candidate table" without a second clinic visit.
  3. Only after a supervisor reviews that retrospective comparison does the `site_config` row move to
     `status: 'approved'`, at which point new tests adopt it (and `configVersion()` on those new tests
     records the change, so any future re-analysis can always tell which table scored which test).
  This is also how a table can later be **retired** (`status: 'retired'`) if a subsequent, larger
  normative study supersedes it — the historical `reprocessed_result` rows remain as an audit trail of
  what was tried and when, alongside the never-touched original results.
