# FHIR R4 mapping (documented, not implemented)

This document specifies how a completed `TestRecord` (`src/lib/domain.ts`) *would* map onto a FHIR R4
`Observation`, for a future export/interop endpoint. **No FHIR resources are produced by this codebase
today** — there is no `/api/fhir/*` route, no FHIR library dependency, and nothing here should be read
as describing existing behaviour. It exists so that whoever builds that endpoint later has a single
place that already resolved the harder mapping questions (what goes in a component vs. what needs a
separate resource, which coded terminologies apply and which don't exist).

Several codes below are marked **TBC** (to be confirmed) rather than asserted as final: this document
was written without access to a specific site's deployed LOINC/SNOMED CT release, and inventing a
precise code with false confidence would be worse than flagging it for whoever implements this to
confirm against their FHIR server's actual supported terminology.

## Resource shape

One `Observation` per `TestRecord` (one eye, one session). Top-level fields:

| FHIR element | Source | Notes |
|---|---|---|
| `id` | `test.id` (ULID) | |
| `status` | `'final'` normally; `'corrected'` if a `reprocessed_result` row exists for this test with a different tier than the original (see [Reprocessing](#reprocessing-and-provenance)) | |
| `category` | `[{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'exam' }] }]` | Standard category code, high confidence. |
| `code` | see [Test code](#test-code) | |
| `subject` | `Reference(Patient/{patient.id})` | Assumes a `Patient` resource keyed the same as `patient.id`; this repo has no `Patient` FHIR resource today, only `PatientRecord`. |
| `effectiveDateTime` | `test.completedAt` (fallback `test.testDate` if a session was interrupted and never completed) | |
| `performer` | `[Reference(Practitioner/{test.technicianId})]` | |
| `device` | `Reference(Device/{test.deviceId})`, see [Device](#device) | |
| `bodySite` | eye laterality, see [Body site](#body-site) | |
| `interpretation` | tier, see [Interpretation](#interpretation-from-tier) | |
| `derivedFrom` | see [Derivation and raw data](#derivation-and-raw-data) | |
| `component` | one per `point_result` row, plus reliability/range summary components, see [Components](#components) | |
| `note` | free text: `abortReason` if non-null, `gridVariant`/`omittedPoints` if reduced, `configVersion` | Anything that does not have a clean coded home elsewhere is better as a readable note than a fabricated code. |

### Test code

```json
{
  "coding": [
    { "system": "http://loinc.org", "code": "TBC", "display": "Visual field test" },
    { "system": "https://example.org/fhir/CodeSystem/perimetry", "code": "suprathreshold-24-2-screening", "display": "Suprathreshold 24-2 visual field screening" }
  ],
  "text": "Suprathreshold 24-2 visual field screening"
}
```

A LOINC code for a specific visual-field-test panel is plausible but not confirmed here — implementers
should search the deployed LOINC release for a perimetry/visual-field-test code at implementation time
rather than trust the placeholder above. The local `CodeSystem` entry is the reliable fallback either
way, since "suprathreshold, non-diagnostic, 24-2, this specific algorithm version" is not a distinction
any standard terminology is likely to encode precisely.

### Body site

```json
{ "coding": [{ "system": "http://snomed.info/sct", "code": "TBC", "display": "Structure of right eye" }] }
```

SNOMED CT has laterality-qualified eye-structure concepts; implementers should confirm the exact concept
ids for "right eye structure" / "left eye structure" against their terminology server rather than the
placeholder above. `eye: 'OD' | 'OS'` (`domain.ts`) maps directly to right/left.

### Device

A separate `Device` resource, referenced from the Observation, not inlined — because the same physical
device produces many tests and should be one persistent resource:

| FHIR element | Source |
|---|---|
| `id` | `device.id` |
| `deviceName` | `device.label` |
| `type` | local code, e.g. `{ text: "Browser-based perimetry screening device" }` — no standard device-type code fits a "whatever monitor was on hand" screening setup. |
| extension | `diagonalIn`, `cssWidth`/`cssHeight`, `platform`, `userAgent`, `measuredRefreshHz` (`device.*`) — none of these have standard FHIR `Device` fields; carry them as a small custom extension block, since they matter for `docs/protocol.md` §1's geometry traceability but are not clinically standard device attributes. |

### Interpretation, from tier

`ObservationInterpretation` (`http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation`) has
established codes for normal/abnormal/indeterminate that map reasonably cleanly onto the four tiers,
though the choice for RED (below) is a judgement call worth confirming with whoever consumes this
downstream:

| Tier | Interpretation code (TBC where noted) | Rationale |
|---|---|---|
| GREEN | `N` (Normal) | Direct fit. |
| AMBER | `A` (Abnormal) | Direct fit. |
| RED | `AA` (Critical abnormal) **TBC** | `AA` is conventionally used for a result requiring urgent clinical attention, which matches RED's "refer within 2 weeks" action sentence, but confirm this reads correctly to a downstream EHR's alerting logic before using it — an inappropriately triggered critical-alert flag is worse than an under-flagged one. |
| RETEST | `IND` (Indeterminate) **TBC** | Confirm this code exists and is supported in the target FHIR server's `ObservationInterpretation` value set; if not, omit `interpretation` entirely for a RETEST result and rely on `status` + a `note` instead, since a RETEST is not a clinical finding about the patient at all — it is a statement that this particular attempt produced no usable finding. |

### Components

One `Observation.component` per point result (`point_result` rows for this test — 62 on the standard grid, 52 on the plain
24-2, 54 or 64 before protocol 1.8.0, fewer on a `-reduced` grid):

```json
{
  "code": {
    "coding": [{ "system": "https://example.org/fhir/CodeSystem/perimetry-24-2-point", "code": "P23" }],
    "text": "24-2 point P23 (OD frame: x=-3°, y=3°)"
  },
  "valueCodeableConcept": {
    "coding": [{ "system": "https://example.org/fhir/CodeSystem/perimetry-point-classification", "code": "normal" }]
  },
  "interpretation": [{ "coding": [{ "system": "http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation", "code": "N" }] }]
}
```

`classification` (`normal`/`relative`/`absolute`/`untested`) has no standard coded terminology at this
granularity, so it is carried as a local `CodeSystem` value in `valueCodeableConcept`, mirrored into the
component's own `interpretation` (`N`/`A`/`AA`/omitted for `untested`, same reasoning as the top-level
tier mapping) so a system that only reads standard interpretation codes still gets a usable per-point
abnormal flag without needing to understand the local code system. `confidence` (`normal`/`low`,
`docs/protocol.md` §5.7) has no standard FHIR home on a component either; carry it as a small boolean
extension (`low-confidence`) on the component, since it changes how much weight a reader should give the
value without itself being a different kind of finding.

Beyond the point components, add fixed summary components for everything `docs/protocol.md` §5.9–§5.10
scores from but that doesn't belong to any single point:

| Component | Value | Source |
|---|---|---|
| Reliability — fixation losses | `valueQuantity` (fraction), `referenceRange` upper bound 0.20 | `reliability.flCount/flTotal` |
| Reliability — false positives | `valueQuantity`, `referenceRange` upper bound 0.15 | `reliability.fpCount/fpTotal` |
| Reliability — false negatives | `valueQuantity`, `referenceRange` upper bound 0.33 | `reliability.fnCount/fnTotal` |
| Range limited | `valueBoolean` | `rangeLimited` — see `docs/protocol.md` §7 before treating this as a minor detail; it is frequently true even for normal eyes under the current constants. |
| Foveal threshold (C_f) | `valueQuantity` (Weber contrast, dimensionless) | `cF` |
| Structure-function concordance | `valueBoolean` (`priority`) plus `note` listing `concordantSectors` | `concordance()` output (`src/lib/psychophysics/concordance.ts`) — this is a derived, secondary flag, not part of the tier itself; represent it as its own component so a downstream consumer can distinguish "this tool's own tier" from "this tool's tier agreed with a previously reported disc/OCT finding." |

Clusters (`TestResult.clusters`, a list of point-id groups) have no clean single-value FHIR
representation — a component can hold one value, not a graph of point adjacency. Represent each cluster
as a `note` entry (e.g. "Cluster: lower hemifield, points P28, P29, P37") rather than forcing it into a
coded field that doesn't fit, and rely on `derivedFrom` (below) for anything that needs the full
structure.

### Derivation and raw data

`Observation.derivedFrom` should reference:

- A `DocumentReference` wrapping the raw per-presentation export (`GET
  /api/exports/presentation.csv?...` or `.parquet`, scoped to this `testId`) — trial-by-trial data
  (contrast shown, response latency, onset/offset timing) is exactly the kind of detailed, non-clinical
  data FHIR expects to live in an attached document rather than inline in the Observation.
- A second `Observation` (or `Observation` with `category: 'procedure'`) representing the device-check
  session (`session_check` row: gamma estimate, dark-step/angle/ambient pass status) this test was run
  under, since a downstream reviewer may reasonably want to know the calibration state a given result
  was produced under without it cluttering the primary result Observation.

### Reprocessing and provenance

`POST /api/reprocess` (`docs/validation-plan.md` §4) produces a `reprocessed_result` row alongside,
never over, the original `test` row. In FHIR terms this is naturally a **new** `Observation` with:

- `status: 'corrected'` if it materially changes the reported tier, else `'final'`.
- `basedOn` or `derivedFrom` pointing back at the original Observation's `id`.
- A `Provenance` resource recording which `configVersion` produced which Observation, so a chain of
  re-scorings under successive `hill_of_vision.json` revisions (`docs/validation-plan.md`) remains
  fully auditable in FHIR terms, mirroring what `reprocessed_result` already guarantees at the database
  level (original rows are never mutated).

## Summary of what needs implementer confirmation before this is built

- Exact LOINC code for the test `code` (placeholder above).
- Exact SNOMED CT laterality codes for `bodySite` (placeholder above).
- Whether the target FHIR server's `ObservationInterpretation` value set includes `AA` and `IND`, and
  whether mapping RED → `AA` is an appropriate severity signal for that deployment's alerting rules.
- Registration of the two local `CodeSystem`s referenced above (`perimetry-24-2-point`,
  `perimetry-point-classification`) with the target FHIR server, plus a stable base URI for them (the
  `example.org` placeholders above are not real).
