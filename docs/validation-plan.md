# Prospective validation plan — provisional protocol

Decision with the clinical owner, 2026-09-11: stimulus levels, hill-of-vision coefficients, anchor rules and reliability/classification cutoffs are **starting priors only**. They will be finalised after real-world data collection. The immediate target is detection of functional loss with few false abnormal results within this test. Fundus-model combination is deferred.

## Reference and protocol separation

Plain **SAP 24-2** is the primary reference for the 52 points it shares with the browser test. The ten extra central points, standard since protocol 1.8.0, need a reference that measures the centre, such as a 10-2 test. Record instrument, software, threshold strategy, eye, date, optical correction and raw pointwise results; the grid name does not specify SITA Standard/Fast/Faster. An additional 24-2C protocol should be evaluated separately against a matching reference. The current browser central supplement is custom and cannot be assumed coordinate-equivalent to manufacturer 24-2C.

Match actual coordinates before pointwise analysis. Additional temporal locations outside the SAP grid require a separate reference that measures those locations; they cannot inherit validation from the central comparison. Analyse full and reduced browser fields separately. For reduced fields, distinguish agreement within shared measured locations from whole-eye detection: a defect confined to an omitted region may still be missed by the screening workflow.

## Hardware and setup (protocol 1.6.0, decided 2026-09-12)

The primary target is a vision centre with a 23.5–24 inch or larger 16:9 IPS monitor at 1920×1080 or more, fixation centred, viewing distance 350 mm nominal with a ±30 mm tolerance, grey background at 5 % of panel white (C_max 19), monitor brightness 100 % with every automatic mode off. Laptops and tablets are not target hardware; a 22 inch panel runs a labelled 46-point reduced field. All pilot and validation data are collected on that hardware and under those settings, and the display profile name records the monitor model and brightness setting for each test.

No luminance meter is assumed, and monitor models will differ between sites and over time: heterogeneity is expected, not controlled away. What makes displays comparable is the per-display calibration every test carries (ruler and corner geometry, the technician's gamma match, the model and brightness setting in the profile name); the absolute background level is stated from each model's specification at 100 % brightness (about 12–17 cd/m² for a 250–350 cd/m² panel) and reported as such, and the display is a covariate in the analysis, not a fixed factor. Per model, once: the brightness/automatics rule as a device-check item; a black-screen reflection check from the patient's seat; a phone camera in manual mode comparing the centre and corners of the grey background (uniformity); and 240 fps slow-motion phone video of a stimulus confirming the 200 ms exposure to ±4 ms. A photographer's screen colorimeter would settle the cd/m² per model but is not required.

## Verify delivered stimuli before modelling normal responses

Check ruler calibration, visible bounds, tested-eye position at 350 mm ± 30 mm, coverage of all phases, display/viewing-angle luminance, ambient conditions and exposure timing on representative devices. Browser frame logs do not prove photon timing; geometric calibration does not establish photometric calibration. Record display calibration and the delivered geometry for each test. Include repeat measurements on the same eyes/devices to estimate repeatability.

Two effects of the 1.6.0 constants must be measured rather than assumed. First, with the doubled ceiling the outer ring is screened at the intended +0.6 log margin instead of at the old ceiling, so shallow outer-ring loss (about 1 log or less at 21°) is nearer the detection boundary than the earlier simulations suggested; the paired SAP sample must include such eyes. Second, the bracket anchor estimator removes the single-lapse bias in simulation, but its repeatability on real eyes and its relation to the SAP foveal threshold are unmeasured; test–retest of the anchor on the same eye is part of the normative work.

The present two-reversal anchor is not an independently validated threshold measurement. Establish a defensible threshold/reference procedure, its precision and floor/ceiling handling before using it to collect normal thresholds. Do not infer accurate normal tails from a small pilot. Include normal participants across age and display types, while recording acuity and relevant ocular/media conditions. Estimate variability as well as the mean hill. Avoid fully confounding participant, age and display.

## Staged evaluation: screens, set-up aids and test changes (proposed 2026-12-23)

Status: proposal for the clinical owner. None of it is in protocol 1.6.0. Numbers marked † are starting values for a
statistician, not calculated sample sizes. The evidence on screens is in `docs/scientific-basis.md` section 4.

**Principle.** The accuracy study tests one frozen version of the test. Anything that only records is added to that
study. Anything that changes what the patient sees, hears or does is tried earlier and is then frozen in or left out.

| Stage | Question | Content | Passes when |
|---|---|---|---|
| A. Reference screen | Does the test work when the screen is not the problem? | One uniform IPS model in a dim room, metered once in the laboratory: background, maximum, contrast steps, centre against top, bottom and sides from the eye position, and the 200 ms waveform | Contrast error at most 0.5 dB at the centre and 1 dB across the field† |
| B. Normal eyes | Are the assumed normal values right on this screen? | About 100 normal eyes over the age range†; thresholds at several points and the anchor; how often the anchor ends at the panel minimum | Hill, foveal floor and variability estimated, with a decision on each |
| C. Changes to the test | Which changes help first-time and tired patients? | Current against changed version in the same people, order randomised (list below) | The owner's criteria, set before the data are seen |
| D. Repeatability | How much does the result vary? | The same eye twice: about 30 normal and 30 glaucoma participants† | Variation known for tier, points and depth |
| E. Accuracy, frozen version | How well does it detect loss in the intended patients? | Consecutive patients, masked SAP 24-2, as described below | Pre-specified sensitivity and specificity, with RETEST counted |
| F. Other screens | Does it still work on ordinary monitors? | The same people on the reference screen and on graded monitors, including poor ones | Difference within the limit set from stage D |

**Recorded for every test in stages B to F, without affecting the result**

- Screen: model, panel type if known, room-light check, warm-up time, phone-match result at the centre, top, bottom and
  sides, the technician's match by eye, and the resulting grade (depth and screening / screening only / reject).
- Position: distance by strip or string at the start and after each pause; marker-based drift where a camera exists.
  Only distances are kept, never images. Camera processing must first be shown not to disturb stimulus timing.
- Responses: every response time, early and stray presses, pauses, technician interventions with a reason, and time on
  test.
- Patient: near lens, near acuity at the test distance, pupil size, previous field tests and reason for stopping.

**Candidate changes for stage C, simulated first where possible**

Items 1 and 2 have been simulated in part. Only fixation loss as a warning met the acceptance rule and is in protocol 1.11.0; see
[`studies/README.md`](../studies/README.md) section 2.

1. Blind spot confirmed by repeated misses, no fixation checks when it is not found, and fixation loss reported as a
   warning.
2. Rechecks spread through the test, with a third presentation for one-seen, one-missed points.
3. Practice in the patient's language that teaches both pressing and not pressing.
4. A tiredness check at mid-test, with rest and a recovery measurement.
5. A targeted recheck after lifting the lid or repositioning when only the top row or the outer ring is missed. The
   original responses are kept.
6. Never GREEN when the anchor is confirmed high.
7. Known glaucoma only: depth measured at missed points, with a repeat of 8 to 10 points in the same sitting.

Phone matching is judged against the laboratory meter on four to six monitors, with two inexpensive phones and three
technicians, before it is used to accept any screen.

## Paired functional-loss study

Recruit the intended range of glaucoma suspects and eyes with functional loss, including early focal, diffuse and severe loss. Keep the reference definition tied to functional loss rather than glaucoma diagnosis or referral urgency. Predefine masked SAP interpretation, repeat requirements for uncertain/unreliable SAP, and adjudication of disagreements. Total-deviation information helps describe overall depression; pattern-deviation/cluster information helps describe focal loss. Neither a single MD cutoff nor GHT alone should silently define every kind of functional loss.

Test the same eye close in time with order randomised or counterbalanced and appropriate rest. Mask SAP interpretation to the browser result where practical. Record learning, fatigue, correction and timing. Split development and independent evaluation by participant, not by individual eye or visit; account for within-participant dependence if both eyes are included.

## ROC and operating-point selection

Preserve ordered candidate measures: count/proportion of confirmed defective points, absolute misses, spatial clusters, anchor status/value and the explicitly provisional weighted defect score. Predefine how these become candidate scores; do not report the historical index as measured dB or SAP MD. Assess focal and diffuse loss separately so adaptation to a raised anchor does not erase evidence of global depression.

Use development data to choose an operating point favouring specificity subject to an agreed sensitivity floor, with confidence intervals. Freeze the scoring rule and stimulus protocol before evaluating a separate sample. Report protocol/device/age/severity subgroups and justify sample size from the required confidence-interval precision rather than treating earlier pilot numbers as established requirements.

**Rescoring limitation:** raw responses can evaluate alternative classification cutoffs applied to the stimuli actually shown. They cannot reveal responses to different hill coefficients, screening margins or brightness levels that were never presented. Those changes require prospective presentation and fresh observations. The simulation uses the same hill model for its synthetic truth and therefore does not validate that model clinically.

## Unresolved and recovery outcomes

RETEST is an unresolved state, not a severity category on an ROC axis. Do not discard it without reporting its denominator. Show:

- First-attempt sensitivity/specificity among interpretable paired tests, with the unresolved proportion.
- All-enrolled counts, including incomplete browser tests, uncertain SAP and non-completion.
- Final outcomes after the predefined recovery pathway, its workload and completion rate.
- False abnormal results counting both RED and AMBER wherever either triggers action.

A gross recovery is a separate linked assessment. Consistently missed regions with responses elsewhere may support suspected severe loss. Seeing large spots does not establish a normal standard field. Repeated absent responses everywhere remain unresolved: profound loss cannot be excluded, but lack of responses alone does not establish it. Retain the original result and analyse discordant/repeated attempts explicitly.

The current provisional FP gate trades some first-attempt detection for fewer false alarms; FN gating is retained pending data and, since the +0.3 log catch increment, has evidence to act on for most patients. Simulation tables report all-run results and the FP-gated RETEST fraction separately. A GREEN whose anchor was high on both attempts is a separate stratum ("central sensitivity reduced"), not an ordinary negative. Neither conditional simulation benchmarks nor the fundus model's reported 91% sensitivity/82% specificity are estimates of this test's clinical accuracy.
