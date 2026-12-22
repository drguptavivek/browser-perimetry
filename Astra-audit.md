# Astra audit: technical basis of the perimetry screen

**Date:** 11 September 2026
**Reviewed:** working tree at `f1edaede419e807ccbc34801b7b387a2b65f4035`, including the existing uncommitted documentation.
**Configuration at the read-only review:** `protocol@1.4.0+hov@1.1.0+grid@1.1.0`.
**Scope:** perimetric method, stimulus delivery, calibration, scoring, reliability, simulation evidence and clinical validation. The initial review was read-only. Subsequent owner-approved fixes are documented in the implementation follow-up and disposition below (protocol 1.5.0). Finding line references describe the pre-fix working tree.

## Overall assessment

The project has a reasonable architecture for developing a **browser-based suprathreshold visual-field screening test**. A fixed fixation target, static spots, a familiar field lattice, repeated misses before escalation, catch trials and retained presentation records provide a useful foundation. The single runner and scoring function make the behaviour inspectable and testable.

The present evidence does **not** establish adequate sensitivity with maximum specificity in vision-centre patients. The strongest evidence is software consistency under a synthetic observer. The normative model, individual anchor, device output and referral rules still require measurement and validation. There are also reproducible implementation defects capable of turning display limitations into apparent field loss or overstating the numerical loss reported.

The appropriate current status is **a research/development screening prototype**. This agrees with the restriction already stated at the start of [the validation plan](/Users/vivekgupta/workspace/browser-perimetry/docs/validation-plan.md:3). Becoming a useful screening tool does not require converting it into a threshold perimeter. It requires reliable delivery of its chosen stimuli, calibrated claims about what its categories mean, and prospective evidence for the intended referral pathway.

## What was verified

- Read `AGENTS.md`, `HANDOFF.md`, `Tech.md`, the protocol and decision log, prior-art and validation documents, simulation documentation/report, and the relevant earlier audit findings/dispositions.
- Traced geometry → canvas presentation → runner → point classification → reliability/tier → numerical interpretation, and the server reprocessing path.
- Checked selected scientific claims against primary publications, manufacturer documentation and browser standards, linked below. This was a focused evidence check, not a systematic literature review. The exact numerical derivation attributed to Heijl 1987 could not be established from the accessible abstract.
- Ran `npm run check`: **0 errors, 0 warnings**.
- Ran `npx vitest run src/lib/psychophysics src/lib/canvas`: **14 test files, 141 tests passed**.
- Ran **12 temporary TypeScript/Vitest audit probes**, all passing after correcting the audit harness. These deliberately demonstrate current behaviour, rather than assert that the behaviour is clinically correct. The probes included 1,200 additional simulated tests. Temporary probe code was removed; parameters and results are recorded below.
- Did not measure panel luminance, use a photodiode, test a human observer, run a new browser end-to-end session, or establish clinical accuracy. The clipped-window demonstration is a deterministic execution of the real runner with the renderer's coordinate calculation, not an observed patient test.

**Evidence labels:** **EXEC** = reproduced against code; **SOURCE** = traced in source; **METHOD** = scientific or validation limitation. **High** findings affect the validity of the measurement, referral decision or principal evidence claims. **Medium** findings affect interpretation, coverage or reproducibility and should be resolved before a validation freeze.

## Sound elements worth retaining

| Element | Assessment |
|---|---|
| Screening rather than threshold estimation at every point | Appropriate to the programme objective. Age-corrected and threshold-related suprathreshold modes are established perimetry approaches; this does not validate this particular implementation. See [ZEISS HFA3 specifications](https://www.zeiss.com/meditec/en/products/perimetry/humphrey-field-analyzer-3.html). |
| Static spots, nominal size III, 200 ms | Sensible conventional starting choices. The manufacturer also specifies 200 ms. The actual screen implementation still needs the checks in A01, A08 and A11. |
| Anatomical point IDs and OD/OS mirroring | A clear and useful convention. The same ID follows the corresponding anatomical location between eyes. |
| Rechecking misses, excluding blind-spot-adjacent points from counts, bounded escalation | Directionally consistent with preferring specificity. Exact thresholds remain locally chosen rules. |
| Central supplement | There is a sound reason to improve central sampling. Traynis et al. found central defects on 10-2 in some hemifields classed as normal on 24-2. That supports denser sampling, not these exact coordinates or cutoffs. [Traynis 2014](https://pubmed.ncbi.nlm.nih.gov/24407153/). |
| Single `TestRunner`, pure `computeResult()`, retained raw presentations | Strong foundations for regression testing and audit. Their limitations are important: a shared implementation is not an independent clinical reference, and replay cannot recover responses to unpresented intensities. |

## Findings

### A01 — High — Points outside the drawable area can be scored as field loss

**EXEC + SOURCE.** [Device check](</Users/vivekgupta/workspace/browser-perimetry/src/routes/(app)/test/[patientId]/+page.svelte:237>) computes the fit from `window.screen.width/height`. [The presenter](/Users/vivekgupta/workspace/browser-perimetry/src/lib/canvas/presenter.ts:133) then centres the stimuli on the actual canvas, whose dimensions follow the browser window. Resizing recentres/repaints but does not recompute the included points or invalidate the geometry. Continuing without fullscreen is explicitly supported.

On a correctly entered **23.8-inch, 1920×1080 panel**, the engine includes all **64 points**. With a **1024×768 canvas**, **18 included point centres fall outside the canvas**. P19, at (−27°, +3°), is drawn at approximately **x = −193.6 px**, outside the left edge.

A deterministic healthy observer, responding to visible spots above its model threshold and missing clipped spots, completed the actual runner with:

```text
tier RED; reliable true; 18 countable absolute points; 0 omitted points
```

There is a second coverage problem in [the gross phase](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/phases/gross.ts:25): its fixed 12-point grid never receives the screen fit. A 13.3-inch 16:9 panel is accepted with **34 main/supplement points**, but its four gross-check points at (±15°, ±15°) do not fit, even in fullscreen. Missing these four points with central vision retained matches the geometry of the gross outer-ring rule. This can mimic constriction if the gross phase is reached.

**Required direction:** retain physical pixel calibration, but separately validate every presented spot against the actual drawable area, including its radius and the gross/blind-spot phases. A resize, zoom or monitor change needs an explicit validity decision. Never score an undeliverable spot as a patient miss. Do not rescale the grid or move fixation to compensate.

### A02 — High — The device check estimates gamma; it does not establish delivered luminance or contrast

**METHOD + SOURCE.** [The luminance model](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/luminance.ts:1) explicitly assumes unknown absolute luminance, a zero-offset power response, and a background equal to 10% of maximum output. [The match patch](/Users/vivekgupta/workspace/browser-perimetry/src/lib/canvas/GammaPatch.svelte:1) and dark-step check are useful practical checks, but they do not measure black luminance, reflected ambient light, spatial uniformity, viewing-angle dependence, or the panel response around each requested stimulus level.

For the assumed model, `Cmax = 1/0.1 − 1 = 9` is correct. It is a **model ceiling**, not a measurement of every deployed display. If black output and reflected light contribute an additive luminance `B`, and the controllable white-minus-black range is `D`, the actual Weber contrast is:

```text
C_actual = C_requested × (0.1D) / (0.1D + B)
```

Gamma correction alone does not remove this difference. Nor does equal Weber contrast guarantee equal detection across different adaptation levels and eccentricities.

Consumer-display perimetry is feasible, but the cited MRF work characterised luminance and used a different combination of background, stimulus sizes and fixation positions. Its results do not transfer directly to this fixed-size, fixed-fixation protocol. [Vingrys et al., 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC4959816/).

**Required direction:** bench-characterise the intended monitor models and operating settings, then measure repeatability of the technician match. Record the operating luminance range and test spatial uniformity, black offset, ambient conditions and 8-bit quantisation. Use those measurements to define the supported device envelope. The current check can remain a daily operational check within that envelope.

### A03 — High — The hill of vision is plausible in form but unvalidated in its coefficients and normal limits

**METHOD + SOURCE.** The active [hill table](/Users/vivekgupta/workspace/browser-perimetry/src/lib/config/hill_of_vision.json:1) and [screening function](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/screening.ts:20) implement, for non-foveal points:

```text
log10(C_screen) = log10(C_f) + 0.25
                 + [0.033 + 0.005 × completed decades above 50] × eccentricity
                 + 0.6
```

The result is clamped to `[0.1, 9]`. The 0.6 log margin is a factor of 3.98, or 6 dB of contrast increment. It is **not a demonstrated population specificity level**. There is no measured distribution of normal residuals by point, age, device or patient characteristic from which a normal limit is calculated.

Heijl, Lindgren and Olsson reported eccentricity-dependent variability, age effects and non-Gaussian deviations. That supports accounting for these factors; it does not, from the accessible material, establish the precise 0.033 slope and 0.25 step claimed here. In particular, the citation does not demonstrate transportability from a calibrated conventional perimeter to this display, background and anchor procedure. [Heijl et al., 1987](https://jamanetwork.com/journals/jamaophthalmology/article-abstract/636979).

The age rule also changes abruptly at 60, 70, etc., rather than continuously from age 50. This is an explicit modelling choice, not a measured biological breakpoint.

**Required direction:** treat these numbers as candidate parameters. Fit and validate both the expected field and the relevant normal-limit distribution using the actual delivered stimuli. Define the sensitivity target and acceptable referral/retest burden before choosing the margin and tier cutoffs. Resolve owner approval for the currently active proposal before freezing a study protocol.

### A04 — High — A very short and potentially biased foveal anchor controls the whole field

**EXEC + METHOD.** [The staircase](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/staircase.ts:54) can finish after only two presentations: miss the initial `C=2`, then see the next presentation at approximately `C=2.825`. It returns **C_f=2.377, status=high**. A single initial lapse can therefore make the subsequent screen much brighter without establishing a repeatable foveal threshold.

The algorithm is an asymmetric coarse/fine bracket search with two reversals. Calling its result the “true foveal threshold” is too strong; a two-reversal result is not evidence of convergence or a known precision. An unsuccessful anchor falls back to 0.25, but anchor status is not an input to [tier assignment](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/runner.ts:313).

At the other boundary, an observer who sees `C=0.1` is assigned that value. If the true threshold were 0.02, subsequent unclamped screening levels would be five times brighter than levels derived from the true anchor: an additional **6.99 dB**. This is a floor-censoring example, not an estimate of the prevalence of such observers.

Finally, normalising everything to the patient's fovea absorbs genuine diffuse loss as well as media-opacity effects. The repository intentionally models uniform depression this way. That is a specificity choice with a cost: a reassuring tier cannot exclude diffuse or fovea-involving disease.

**Required direction:** measure anchor bias and repeatability, especially with first-trial lapses, floor/high/fallback results, reduced acuity and central disease. Decide how such anchors qualify the test. A better-defined anchor need not use Bayesian thresholding or size scaling, but any changed staircase or tier rule requires owner approval.

### A05 — High — The claimed numerical “lower bound” can overstate loss

**EXEC.** [The index](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/indices.ts:54) assigns every relative point 6 dB of loss and every absolute point `6 + rangeDb`, including points whose screening intensity was clamped. At the ceiling, the intended 6 dB suprathreshold margin may no longer exist.

An executed counterexample used `C_f=0.4`, eccentricity 27°, age 45:

| Quantity | Value |
|---|---:|
| Predicted normal threshold under the current model | 5.534 |
| Intended screening contrast | 22.032 |
| Delivered/model-clamped contrast | 9 |
| Hypothetical true threshold, just beyond the display ceiling | 10 |
| Actual contrast-threshold loss relative to the model | 2.569 dB |
| Loss assigned by the index to this absolute point | 6 dB |

Thus even with a deterministic observer and a correct underlying model, the proposed lower bound exceeds the actual loss. The 27° calculation is an illustrative eccentricity; P19 is used only as a countable ID for the index calculation.

There is another ambiguity: two misses at `C=9`, followed by a hit at the same `C=9`, return **relative**. The evidence then describes response inconsistency at one intensity, not a threshold bracket between two intensities. More generally, a probabilistic hit or miss does not prove a hard threshold inequality.

**Required direction:** describe the values as model/device-relative screening outcomes unless valid bounds can be derived with their assumptions stated. Any bound calculation must use the actual available margin, handle identical-intensity repeats, and recognise response uncertainty. The dB conversion `10 log10(Cmax/C)` itself is valid as a device-relative scale; it is neither an HFA threshold nor an HFA mean deviation.

### A06 — High — Reliability rules can mistake disease or ceiling effects for inattention, and still permit unreliable referral patterns

**SOURCE + METHOD.** [False-negative checks](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/phases/main.ts:128) select any point seen previously and request 0.6 log extra contrast. [The contrast increase](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/screening.ts:76) clamps at 9: a previously seen ceiling stimulus is checked at **the same intensity**. Such a miss does not establish failure to respond to a substantially brighter stimulus. The seen-point set also retains locations after later misses.

The [tier logic](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/classification.ts:297) sends FN failures to RETEST unless an absolute-containing cluster supports RED. FP and FN failure together force RETEST. However, FP failure alone, fixation-loss failure, or excessive pauses do not veto a RED pattern; the pattern rule takes precedence.

This is not necessarily an implementation error relative to the chosen protocol, but it is a consequential, unvalidated trade-off. Published conventional-perimetry evidence shows that reliability effects depend on disease severity and that FN and FP indices are not interchangeable measures of cooperation. Its numerical cutoffs should not simply be transplanted to this test. [Yohannan et al., 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5675138/).

**Required direction:** distinguish catch trials with genuine visibility headroom from ceiling-limited checks; retain denominators and uncertainty; evaluate FP, FN and fixation failure separately against independent disease truth. Measure the joint effect on referral and RETEST, including absolute-containing clusters in lapse-heavy normal observers. Do not silently tighten or loosen the present cutoffs.

### A07 — Medium — Blind-spot mapping can accept a single lapse as a mapped blind spot

**EXEC + SOURCE.** [Mapping](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/phases/blindspot.ts:57) accepts any unseen probe among the initial five, then uses the mean position of all unseen probes. An executed sequence with one miss and four hits returned `mapped` at the single missed position, without a confirmation presentation. With several unseen positions, the calculated centroid need not itself have been tested.

Failure to find the blind spot falls back to its expected location. `blindSpotStatus` is supplied to classification but does not alter its reliability calculation. The UI does display a warning, which is a useful mitigation; this is not a claim that the information is hidden.

**Required direction:** validate the chosen monitoring location and its repeatability. Distinguish an established blind-spot check from a nominal-location probe whose diagnostic meaning is uncertain. Study how physiological blind-spot variation, adjacent scotoma and fixation drift affect this method. No moving fixation target is needed to address the issue.

### A08 — High — Timing is logged but malformed exposures remain scoreable

**SOURCE + EXEC.** [Presentation timing](/Users/vivekgupta/workspace/browser-perimetry/src/lib/canvas/presenter.ts:339) removes the spot on the first rAF callback at least 200 ms after onset. This is the right general browser scheduling mechanism, but a delayed callback extends the exposure. Nothing in `computeResult()` rejects an overlong or malformed stimulus. A scorer probe with **1000 ms exposures** and seen responses still returned reliable GREEN.

There is also a telemetry defect in [finalisation](/Users/vivekgupta/workspace/browser-perimetry/src/lib/canvas/presenter.ts:407): frame interval statistics include successive stored “showing” timestamps but omit the interval from the last stored timestamp to offset. A stall immediately before removal can therefore be absent from `frameIntervalMaxMs`, although onset-to-offset duration exposes it.

rAF timestamps describe the rendering schedule, not direct measurement of photons at the display. Browser standards distinguish rendering completion from presentation time. [W3C Paint Timing](https://www.w3.org/TR/paint-timing/). The existing records are useful software telemetry; their names should not imply photometric verification.

**Required direction:** include the final interval, define approved timing tolerances and handling of malformed trials, and verify representative hardware with an external timing measurement. Preserve the required 200 ms target and raw telemetry. A quality-handling policy needs an explicit decision; logging a bad exposure alone does not neutralise its scoring effect.

### A09 — High — The simulation does not independently test the hill model, and current difficult-observer results challenge the specificity objective

**EXEC + SOURCE.** [Synthetic truth](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/fixtures/fields.ts:321) is constructed using the **same `hillDelta()`** that selects screening intensity. Changing the hill table changes both the test and its simulated normal observer. This is useful for testing the mechanics of an assumed model, but cannot validate that model against human performance.

Other assumptions are also favourable or simplified: fixed/parametric psychometric functions, a simple blind-spot shape, nearest-point interpolation for displaced stimuli, and an assumed large-spot gain. None establishes sensitivity in actual patients. The browser simulation also retains an old off-grid expression, `0.06 * 15`, at [its observer setup](</Users/vivekgupta/workspace/browser-perimetry/src/routes/(app)/test/[patientId]/+page.svelte:357>), while the headless harness uses the current `hillDelta()`. Sharing the runner does not make the observer models identical.

Additional runs during this audit used `simulateBatch`, **200 runs per row, seeds 0–199, OD, age 45, foveal contrast 0.15, reference 23.8-inch FHD screen, current config**:

| Synthetic field / persona | RED | AMBER | GREEN | RETEST |
|---|---:|---:|---:|---:|
| Normal / typical | 0% | 0% | 86% | 14% |
| Normal / fatigued | 26% | 25.5% | 10.5% | 38% |
| Normal / inattentive | 18.5% | 23.5% | 10.5% | 47.5% |
| Early nasal step / typical | 0% | 5.5% | 81.5% | 13% |
| Generalised depression / typical | 0% | 1.5% | 84.5% | 14% |
| Total loss / typical | 0% | 0% | 0% | 100% |

These are **simulation proportions, not estimates of clinical accuracy or persona prevalence**. Nevertheless, the internal referral burden is material: **51.5%** of fatigued normal runs and **42%** of inattentive normal runs were RED or AMBER. AMBER is a referral too. Counting only false RED understates that burden.

The standard matrix test passes partly because it uses different seed blocks and caps false RED rather than all referrals for difficult healthy personas. Its name suggesting random/non-responders “never” reach RED/GREEN also allows an 8% combined rate in its assertion. Passing the suite should not be translated into stronger prose.

**Required direction:** retain this harness as regression testing. Add independently specified threshold maps, fixed while candidate models change; include shallow continuous defects, realistic spatial variation and optical artefacts. Report uncertainty and all four outcomes, and measure the actual mix of patient behaviours in the field.

### A10 — High — Historical suprathreshold responses cannot validate a new hill table by rescoring alone

**EXEC + SOURCE.** [The validation plan](/Users/vivekgupta/workspace/browser-perimetry/docs/validation-plan.md:175) promises retrospective evaluation of a candidate hill table without retesting. [Server reprocessing](/Users/vivekgupta/workspace/browser-perimetry/src/lib/server/reprocess.ts:71) calls `computeResult()` on the old presentations. [Point classification](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/classification.ts:32) reads response presence and presentation-pass tags, not the candidate hill or candidate screening contrast.

An executed probe changed only the hill slope to an intentionally extreme 0.9 log/degree and rescored fixed nasal-step presentations: **the entire computed result was unchanged**. This is expected from the implementation, not evidence that the new table performs equally well.

Even a different reprocessing implementation could not infer how the patient would have answered a stimulus never presented. One old suprathreshold hit does not locate the threshold needed to evaluate a dimmer candidate stimulus.

**Required direction:** limit retrospective claims to rules that can be evaluated from recorded observations, such as some tier/reliability changes. Evaluate new intensity-selection rules prospectively, or against sufficiently sampled independent threshold data with uncertainty. Retain original acquisition settings separately from rescoring settings.

### A11 — Medium — Constant screen diameter is not constant retinal angular diameter off-axis

**METHOD + SOURCE.** [The renderer](/Users/vivekgupta/workspace/browser-perimetry/src/lib/canvas/render.ts:101) uses [a diameter calibrated at the fovea](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/geometry.ts:75) at every position. This meets the project's prohibition on eccentricity-dependent size scaling. On a flat screen, however, an off-axis circular spot subtends a smaller and anisotropic retinal angle.

By elementary projection geometry, at 27° on the horizontal meridian the small-spot diameters are approximately `0.43 cos²(27°) = 0.341°` radially and `0.43 cos(27°) = 0.383°` tangentially. The nominal 0.43° therefore describes the central reference size, not an exact retinal size at every location. This affects spatial summation and transportability of a conventional size-III normative hill.

**Required direction:** document the projection explicitly and derive normal limits using the actual unscaled spots. **Do not implement size compensation without the owner's decision on the MUST.** A tangent-plane screen remains a reasonable design; the problem is claiming physical equivalence it does not have.

### A12 — Medium — The custom central grid and reduced fields need their own identity and validated counting rules

**SOURCE + METHOD.** [The grid](/Users/vivekgupta/workspace/browser-perimetry/src/lib/config/grid_24-2.json:288) explicitly contains an original selection of ten central points, not the manufacturer's coordinates. Yet [the variant name](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/grid.ts:63) is `24-2C`. The 64 presented locations comprise 54 base plus 10 supplement points; after the two blind-spot-adjacent exclusions there are 62 countable locations. A familiar count does not establish pattern equivalence.

The exact “two central non-normal points → AMBER” and “three connected non-normal points → RED” rules are hypotheses. Evidence for central testing does not establish those cutoffs. Adding points also creates more opportunities for chance misses and connections. The 24-point minimum includes supplement points, so a permitted reduced field may have markedly different peripheral coverage from a full grid.

**Required direction:** identify the output as the project's custom 24-2-plus-central screen, preserve a versioned coordinate map and omitted-point list, and validate full and reduced variants separately. Report regional coverage, not just the number tested. Coordinate or cutoff changes remain protocol decisions.

### A13 — Medium — Missing evidence can still be labelled reliable GREEN

**EXEC + SOURCE.** [Reliability](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/classification.ts:128) treats a zero denominator as a zero failure fraction. [Tier assignment](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/classification.ts:297) does not check whether points were actually tested. With 64 expected points, no presentations and `abortReason=null`, `computeResult()` returns **64 untested points, reliable=true, GREEN**.

This is a scorer-boundary robustness defect, **not evidence that a normal completed browser run currently submits an empty test**. It matters for incomplete imports, malformed stored bundles, new point sets during reprocessing and future callers. An independent warning from `interpretField()` (“No points were tested”) does not make the GREEN tier consistent.

**Required direction:** define minimum evaluable evidence and distinguish “not measured” from “0 failures”. Enforce incomplete-data handling at the shared scoring boundary. Catch-rate adequacy and any changed clinical minimum should be approved; basic internal consistency should be restored.

### A14 — Medium — Configuration and documentation do not yet provide a reproducible protocol freeze

**EXEC + SOURCE.** [HANDOFF section 5](/Users/vivekgupta/workspace/browser-perimetry/HANDOFF.md:87) and the decision log call the hill revision and FN changes proposals awaiting confirmation, while `DEFAULT_CONFIG` activates them. [Protocol section 5.1](/Users/vivekgupta/workspace/browser-perimetry/docs/protocol.md:244) still describes the old 0.06 slope without the offset. The saved simulation report has an old-slope age heading despite its current-config header. These should be reconciled before someone implements or evaluates “the protocol” from the documents.

There is a concrete configuration leak: [neighbourIds()](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/grid.ts:82) defaults the central connection radius from global `DEFAULT_CONFIG`. `findClusters()` passes the requested grid spacing but not its central radius. Setting a candidate config's `connect_within_deg=0` still joins C01/C02/C03 into a cluster; explicitly supplying zero to `neighbourIds()` produces no neighbours. Candidate-config reprocessing can therefore silently use today's radius.

Some clinically relevant rules also remain source literals: the minimum accepted grid count, parts of the gross central-island rule, and pattern-recognition thresholds. A JSON version string alone does not identify a change to those rules. Historical report geometry also uses the current grid in [PointMap](/Users/vivekgupta/workspace/browser-perimetry/src/lib/components/PointMap.svelte:80).

**Required direction:** obtain and record outstanding decisions, reconcile the current description, pass configuration explicitly through all scoring helpers, and preserve an immutable acquisition configuration plus implementation revision. Do not present a proposal as approved merely because it is executable.

### A15 — Medium — Gross-field wording and repeat instructions can imply more certainty than the observations support

**SOURCE + METHOD.** [Gross classification](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/classification.ts:220) can identify a severe half-field pattern when **four of six** points are missed and at least four on the opposite side are seen. [The interpretation](/Users/vivekgupta/workspace/browser-perimetry/src/lib/psychophysics/interpretation.ts:46) then says the **whole** half was not seen while the other half was seen. A point with one hit and one miss is also counted as not seen by the gross classifier. The language should preserve those observations rather than imply complete absence of vision throughout an unmeasured region.

The two failed demonstrations already performed within a run lead to an instruction to repeat the demonstration again that day and refer if it fails again. The inspected test-page history checks support eye selection, but do not implement a patient/eye-level repeated-failure referral decision. The escalation is an operator instruction, not an enforced result state. The total-loss simulation's 100% RETEST therefore relies on follow-through in the service pathway.

**Required direction:** use observed counts and qualified pattern language, keep gross screening separate from threshold field loss, and make the intended repeat episode and subsequent referral responsibility unambiguous. Review the universal “within 2 weeks” action within the clinical pathway; this perimetry result does not establish symptom onset or urgency for every possible cause of field loss.

## Changes needed in the validation plan

The proposed normative → agreement → usability sequence is sensible. Its design needs the following corrections before recruitment:

1. **Verify delivery first.** Measure luminance and timing on supported displays and close the clipping issue before collecting normative observations. Otherwise the normal database will partly model avoidable implementation artefacts.
2. **Use a defensible reference threshold procedure.** Reusing the current two-reversal anchor at every location, as proposed, does not by itself deliver accurate normal thresholds. Establish bias, repeatability, floor/ceiling handling and the intended detection probability. Record optical correction, acuity, pupil/adaptation conditions and relevant ocular/media findings.
3. **Model variation as well as means.** Include location and within-eye dependence, and estimate normal residual limits. The proposed 100 eyes across age bands and several devices is a pilot starting point, not an established sample size for precise age/device/location normal tails. Justify the final design for the performance claim sought.
4. **Separate model development from evaluation.** Freeze the candidate algorithm before assessing an independent sample. Randomise test order, mask reference interpretation where practical, and account for two-eye/participant dependence if both eyes are recruited. Do not use historical binary screening observations as counterfactual responses to new intensities (A10).
5. **Treat RETEST as an indeterminate workflow outcome.** It is not a disease-severity level between GREEN, AMBER and RED. Define its denominator treatment in every 2×2 table, show accuracy among interpretable tests, and also show all-enrolled yield and referral/retest burden. Report the result after the specified repeat pathway, including non-completion.
6. **Align the reference and sample with the intended use.** HFA MD/GHT endpoints assess aspects of visual-field abnormality; they do not alone validate glaucoma diagnosis, all neurological/retinal patterns, or urgent referral. Include appropriate clinical adjudication and central testing for the central claims. A deliberately balanced accuracy sample cannot supply population predictive values without the intended prevalence.
7. **Set an explicit specificity objective.** The current plan's approximate ±7-point precision around 90% specificity may be useful for a pilot, but is too broad to substantiate “maximum specificity”. Specify a target, confidence bound and acceptable repeat/referral workload. Count both RED and AMBER referrals and report subgroups vulnerable to lapses or restricted device range.

These are proposed revisions for review, not changes made by this audit. The existing MUSTs, accepted screening trade-offs and protocol constants remain unchanged.

## Suggested order of work

1. Fix or contain stimulus-delivery and scoring defects: drawable-area/gross-grid coverage, malformed exposures, the invalid numerical-bound claim and empty-evidence GREEN.
2. Resolve the current protocol's approval/version inconsistencies and the configuration leak; freeze one fully described research configuration.
3. Complete bench measurements, then validate anchor behaviour and normal limits on the intended devices and patients.
4. Evaluate the frozen four-outcome referral pathway prospectively, with repeat completion and referral burden included.

## Reproduction notes

The temporary probes imported the repository's existing functions and did not alter production code or constants. The main executable counterexamples can be reconstructed as follows:

| Probe | Inputs and expected current behaviour |
|---|---|
| Window clipping | `computeGeometry({diagonalIn:23.8, cssWidth:1920, cssHeight:1080, dpr:1})`; `fitGridToScreen('OD', geom)` includes 64; change only `centerPx` to `{x:512,y:384}` as the presenter does; 18 centres from `degToPx()` lie outside 1024×768. |
| Whole-run clipping | Same geometry; real `TestRunner`, seed 4, OD, age 45; normal `thresholdMap` with foveal contrast 0.15; deterministic detection above threshold only for visible spots, no responses within radius 2.6° of (15.5°,−1.5°), 400 ms responses, 200 ms exposures; advance phases, decline rest. Returns reliable RED, 18 absolute, no omissions. |
| Gross-grid clipping | 13.3-inch FHD geometry; main fit has 34 points; `GrossPhase('OD', DEFAULT_CONFIG, createRng(3))` includes four ±15° outer spots outside the panel when their 0.86° radius is included. |
| Invalid bound | `screeningContrast(0.4,27,45)` returns raw 22.0323, contrast 9. `computeIndices()` for one countable absolute point with `screeningDb=rangeDb=0` gives −6 dB; a true threshold of 10 is only 2.5694 dB worse than `raw/10**0.6`. |
| Same-intensity relative | `classifyPoint()` on screen1 miss, screen2 miss and cmax hit, all contrast 9, returns relative; `raiseContrast(9,0.6)` is still 9. |
| Empty evidence | `computeResult([], {points:64-point-grid, angleOk:true, blindSpotStatus:'not_found', pauses:0, abortReason:null})` gives reliable GREEN and all points untested. |
| Ignored quality metadata | One seen stimulus per point, every exposure 1000 ms, `angleOk=false`, `blindSpotStatus='not_found'`, no catch records, no abort: reliable GREEN. This is a scorer-input probe, not a normal browser acquisition. |
| Anchor lapse | `createStaircase()` → `staircaseStep(false)` → `staircaseStep(true)` → `staircaseResult()` gives 2.3770, high, 2 presentations. |
| Blind-spot confirmation | `BlindSpotPhase`, seed 1; miss first probe, see next four: mapped at the single missed probe, no confirmation. |
| Config radius leak | Clone config; set central connection radius to zero; three relative results at C01/C02/C03 still form one cluster through `findClusters()`. |
| Hill-only rescoring | Simulate nasal_step, seed 123; rescore the same presentations with the default hill and a cloned config whose base slope is 0.9: identical `computeResult()` outputs. |
| Additional simulations | `simulateBatch({field:FIELDS[field], persona, ageYears:45, fovealContrast:0.15}, 200, 0)` for the six combinations in A09. |

At the read-only review stage, only this audit report was added. The subsequently approved implementation is described below. Existing working-tree changes were preserved; no commit was made.

## Owner decisions and implementation follow-up — 2026-09-11

The review above describes the pre-fix code. The owner subsequently approved implementation and the following research direction:

- Physical calibration uses a central **15 cm ruler line** plus adjustable visible corners, saved per display and reused across patients, application logins and reloads. No routine per-test display confirmation. Browser storage is not a universal hardware identifier; unsupported monitor switching uses an explicit Change display control.
- Each eye has one stationary off-centre target: OD left, OS right. Maximise offset while retaining the centred drawable selected grid, including its nasal and vertical locations. Reduced fields are allowed and explicitly labelled. The full gross grid must fit independently. Offset uses a gaze-relative ray-plane projection, not translated canvas coordinates.
- Plain **24-2** is the primary protocol and SAP reference. An additional central protocol is separate. Existing custom central coordinates are labelled honestly; manufacturer-matched 24-2C and additional temporal coordinates/classification rules remain to be specified. Wider available geometry alone does not add measurements.
- All HOV, anchor and reliability/classification parameters are **priors**, not validated normal limits. Finalisation requires paired real-world SAP and normal/repeatability data. Functional-loss accuracy is the present target; fundus-positive prioritisation is deferred.
- Retain the existing FN gate as a provisional specificity safeguard. Add a failed-FP-index RETEST gate. Inconsistent/incomplete evidence stays unresolved. Gross recovery is separate and linked; it cannot turn a coarse response into a normal standard field.

The owner reported fundus-model sensitivity of 91% and specificity of 82% for referable glaucoma among glaucoma suspects. Those are user-provided model figures, not verified here. The proposed later use is to prioritise fundus-positive patients. Ranking those patients does not by itself change the fundus model's binary specificity or remove false-positive referrals. Any future change in who is referred requires paired outcome data, including performance conditional on a positive fundus result and the handling of unresolved fields; independence between the tests must not be assumed.

### Reliability trade-off reviewed with the owner

The interim 150-run comparison shown when choosing the gates used seeds 0–149, the current simulated observers, age 45 and the shared synthetic hill. With corrected catch eligibility, healthy fatigued runs produced RED/AMBER in 80/150 with the FN gate versus 118/150 without it. Keeping the FN gate and adding an FP gate moved 48/150 random-presser false RED results to RETEST; in typical nasal-step runs it moved 5/150 results to RETEST (from RED 147/AMBER 3 to RED 142/AMBER 3/RETEST 5). The owner explicitly selected **retain FN gate; add FP repeat gate**. These are synthetic workflow comparisons, not clinical sensitivity/specificity estimates.

**Final headroom correction:** the interim comparison excluded equal-intensity FN catches but still allowed a partially clamped increment. Final code requires the full +0.6 log increment. Repeating the same seed-0–149 comparisons after that correction gives the table below. It supersedes the interim numbers for the implemented version; the owner's selected gates remain unchanged.

| Synthetic case | FN gate, no FP gate (RED/AMBER/GREEN/RETEST) | Selected FN + FP gates | Effect |
|---|---|---|---|
| Healthy fatigued | 41 / 45 / 25 / 39 | 40 / 42 / 25 / 43 | Four additional unresolved tests. Removing FN as well gives 50 / 67 / 25 / 8. |
| Healthy random presser | 64 / 0 / 0 / 86 | 0 / 0 / 0 / 150 | 64 simulated false RED results withheld for repeat assessment. |
| Typical nasal step | 147 / 2 / 1 / 0 | 141 / 2 / 1 / 6 | Six RED results become RETEST; one false GREEN remains in both policies. |

Reproduce with `COMPARE_PRIORS=1 npx vitest run src/lib/psychophysics/simulation/prior-comparison.test.ts`; raw counts are in `docs/prior-comparison.json`. Each row includes all 150 attempts. These figures do not establish clinical specificity, sensitivity or SAP agreement. The healthy fatigued case still produces many abnormal results and is a material unresolved validation concern.

An initially over-strict implementation rejected a whole gross test after any mixed response. This was corrected: mixed locations are neither seen nor missed, while sufficient confirmed evidence elsewhere still contributes to the configured regional rule. Global rejection was not the agreed interpretation of partial responses.

### Disposition

| Finding | Follow-up |
|---|---|
| A01 clipping | Calibrated actual viewport bounds; stationary projected fixation; full-circle preflight; geometry changes abort without recording interrupted trials as misses; full gross coverage required. |
| A02 photometry | Still requires bench validation. Ruler calibration does not measure luminance, ambient light or display angular uniformity. |
| A03 HOV | Source claim corrected; coefficients explicitly accepted only as priors. Normal limits and real-world sensitivity/specificity remain unestablished. |
| A04 anchor | Unreliable anchors no longer produce a resolved normal field; high/floor anchors remain visible warnings. Stronger repeatability criteria remain open. |
| A05 numerical bound | Unsupported lower-bound/MD claim withdrawn from reports. Legacy calculation is an explicitly unitless provisional weighted defect score. It is not a measured threshold. |
| A06 reliability | FN checks need actual full headroom and non-conflicting prior responses; unavailable evidence is not shown as 0% error. Existing FN gate retained; failed FP index requires RETEST. |
| A07 blind spot | Confirmation design remains open. Geometry guards prevent out-of-bounds probes becoming misses, but do not establish fixation validity. |
| A08 timing | Final interval through measured offset included; interrupted trials not scored. Photon timing and exposure-quality tolerance validation remain open. |
| A09 simulation | Browser off-grid hill brought into line with the headless driver. Reports explicitly describe shared-model synthetic truth, the custom central grid and all-run tier distributions and FP-gate repeat fractions. |
| A10 rescoring | Validation plan corrected: new levels require new presentations. Reprocessing preserves recorded size/window metadata. |
| A11 off-axis size | Physical stimulus size remains constant as required; no claim of constant off-axis angular size. |
| A12 grid | Plain 24-2 selected independently; optional existing supplement is labelled custom. Reduced coverage and omitted points persist. Exact additional grids remain open. |
| A13 empty/incomplete GREEN | Expected missing points, absent blank-catch evidence and unreliable anchors remain unresolved. Planned omitted locations do not count as incomplete acquisition. |
| A14 configuration | Explicit central connectivity radius; protocol version bumped; current choices and provisional status recorded. Historical configuration-dependent report reconstruction still needs care. |
| A15 gross | Complete expected set/repeats required; mixed points do not count as misses; qualified pattern wording and one linked recovery. Persistent non-response remains unresolved, not established total loss. Referral urgency still requires clinical pathway definition. |

Validation results for this implementation are recorded in HANDOFF.md after the combined checks. No clinical accuracy claim or fundus-combination rule is implemented.

### Software verification after integration

- Type check: zero errors/warnings; 212 unit/simulation/server tests pass; production build succeeds.
- Chromium scenario matrix passes, including the linked gross recovery; Chromium and Firefox workflow/calibration smoke checks pass. A queue-write failure/Retry saving regression preserves exactly the original and its one gross repeat.
- 58 HTML sample reports regenerated; plain/custom/gross PDF outputs were rendered and visually checked. Report pagination and metadata wrapping defects discovered during this check were corrected.
- The read-only code-quality audit findings were addressed and rechecked. WebKit stopped at login on the local HTTP server; no WebKit, Android/iPad/Linux physical-device, photometric or clinical accuracy sign-off is claimed.
- Exact manufacturer 24-2C coordinates, additional temporal sampling, stronger anchor/blind-spot confirmation and measured normal limits remain open clinical design/validation work. No commit or deployment was made.

## Decisions of 2026-09-12 (protocol 1.6.0)

A second review pass (physics and maths of the methods, plus a code review of commit `57630c6`) led the owner
to fix the target hardware — a vision centre with a 23.5–24″ or larger IPS FHD monitor, no luminance meter,
head position held to about 3 cm — and to decide: viewing distance 350 mm with a ±30 mm tolerance and a 5 mm
inner margin; fixation centred (the maximised offset of 1.5.0 is capped at 0 by config; A11's off-axis effect
is thereby the same on every panel); background 5 % of white with C_max 19 and dark steps 1–5 %; false-negative
catch increment 0.3 log; anchor warm-up, four reversals, repeat-on-high, display-quantised levels; the
central-10° rule kept on the plain 24-2 and documented. The reasons, numbers and simulated consequences are
in `docs/protocol.md` §8 (rows dated 2026-09-12) and `HANDOFF.md` §11. The 1.5.0 follow-up above describes the
state before these decisions.
Later the same day the owner replaced the four-reversal anchor mean with a bracket estimator (dimmest level
seen twice one step above the brightest level missed twice), made the demonstration contrast age-scaled, and
accepted that monitor models will vary between sites (display as a covariate, per-display calibration as the
equaliser). Same references.
