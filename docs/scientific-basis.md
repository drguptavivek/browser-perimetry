# Scientific basis: what this test rests on, and what it can and cannot do

Written 2026-12-23 for protocol 1.6.0. `docs/protocol.md` says what the test does; this document says how good the
evidence is for doing it that way. `docs/prior-art.md` covers where each technique came from.

**How the literature was read.** Figures come from the published abstracts, found through PubMed and Europe PMC. The
IPS standards were read in the original, with parts of the full text of Heijl 1987, Richardson 2023, Jones 2020 and
Dzwiniel 2017. This is
a narrative review, not a systematic one. Check the full paper before quoting a figure in a manuscript.

## 1. Summary

- **There is no clinical accuracy figure for this test.** Every performance number we have is from simulation. The
  sensitivities and specificities below belong to other instruments.
- **The method is sound and old.** Threshold-related suprathreshold static perimetry is an accepted screening method,
  recognised by the Imaging and Perimetry Society (IPS) for screening and for inexperienced patients.
- **What the evidence supports:** finding moderate and advanced loss, and dense hemifield, quadrant and arcuate defects,
  in people who already have a reason to be tested.
- **What it does not support:** excluding early glaucoma, screening the general population with this test alone,
  measuring severity, or following progression.
- **The nearest published warning** is a suprathreshold tablet test in South India that found only 35 % of moderate or
  worse glaucoma at 90 % specificity (Richardson 2023). A sound principle did not guarantee a useful test. Ours has to
  be measured in the same setting before anyone relies on it.

## 2. What the test can and cannot do

| Question | Answer | Why |
|---|---|---|
| Flag a dense arcuate, altitudinal, quadrant or hemianopic defect | Probably; unproven | Large, deep defects survive most sources of error. Simulated detection for a typical patient is 88–97 % for arcuate, altitudinal, quadrant and complete hemianopic loss, and 71 % for hemianopia with macular sparing. The rest are RETEST, not GREEN |
| Flag moderate or advanced glaucoma | Probably; unproven | Comparable tools do better here than in early disease (section 6) |
| Detect early glaucoma | Not reliably | Points are shown 6 dB brighter than the expected threshold, so shallower loss is seen and passes. A simulated two-point early nasal step is flagged in 2–11 % of tests at age 45, depending on the variability assumed (section 5) |
| Rule out glaucoma | **No** | GREEN means no field-based priority. Field defects follow a substantial loss of ganglion cells: about 25–35 % in one histological study (Kerrigan-Baumrind 2000) |
| Detect diffuse loss (cataract, uniform depression) | No, by design | Every level is set from the patient's own foveal threshold, which absorbs uniform loss. Only the raised-anchor warning shows it |
| Detect loss confined to the central 10° | Partly | The standard test has 22 points there since protocol 1.8.0; the plain 24-2 has 12. Studies of the extra points mostly favour them (Nishijima 2024; Jin 2025), but not all do (Wu 2018; Phu 2020). Eyes with a normal 24-2 had 10-2 defects in 61.5 % of early glaucoma and 39.5 % of suspects (De Moraes 2017) |
| Detect loss outside 24° | No | Not tested, apart from the two nasal points at 27° |
| Give sensitivity in dB, MD, PSD or VFI | No | Each point is a bracket, not a threshold. The weighted defect score has no unit and is not MD |
| Follow progression | No | No thresholds, no normative limits and no measured repeatability |
| Tell total loss from a patient who does not respond | No | Both give RETEST. The instruction to repeat the same day or refer matters clinically |
| Find the cause of a defect | No | Lid position, lens rim, refraction, media and retinal disease all give defects |
| Describe binocular or everyday vision | No | Each eye is tested alone at one distance. A good area in one eye can cover a defect in the other, and this changes with depth (Liu 2020) |
| Serve as a disability, driving or medico-legal test | No | Not designed or calibrated for it |

## 3. Evidence for each design choice

Strength: **strong** = consistent human studies or an accepted standard; **moderate** = few studies, or indirect;
**weak** = simulation or reasoning; **none** = our own assumption.

| Choice | Strength | Evidence |
|---|---|---|
| Suprathreshold strategy for screening | Moderate | IPS 1990 and 2010 accept it. Johnson 1979 is an early clinical series. In 159 neuro-ophthalmic patients, a 4 dB margin gave sensitivity 79–87 % and specificity 81–89 %, and took 3.5 instead of 14.8 min (Siatkowski 1996). Against that, a 76-point test in a population (n = 88) reached 85/70, 78/78 or 74/86 % depending on the cut-off, and its authors advised against it in primary care with limited resources (Topouzis 2004) |
| Levels tied to the patient's threshold, not a fixed brightness | Strong | IPS 1990 rejects fixed-luminance suprathreshold testing for clinical use |
| +0.6 log (6 dB) margin | Weak | Siatkowski's 2 dB margin was more sensitive (87–94 %) and less specific (73–85 %) than 4 dB. Our 6 dB goes further towards specificity, as the owner asked. No human data exist for 6 dB on this display |
| Missed points repeated, then shown at maximum | Moderate | In simulation, multisampling (3 seen or 3 missed) matched full threshold and detected loss earlier than conventional suprathreshold testing (Artes 2003; Henson & Artes 2002). Our rule repeats misses only, so a single lucky response passes a point unless two or more neighbours were missed |
| 24-2 grid, 6° spacing | Strong | IPS 1990 advises 6° or less centrally, with points either side of both meridians. The known weakness is the macula (Hood 2013; Traynis 2014; De Moraes 2017), so ten central points are added (Hood 2014; Nishijima 2024) |
| Number of points: 62, not the usual 54 | Moderate | No IPS standard fixes a number. IPS 1990 asks for a density that suits the defects sought; IPS 2010 asks for a grid that respects the vertical and nasal horizontal meridians; IPS 1978 asks that tested points be shown on the record. Grids in clinical use differ: 24-2 has 54 points, 24-2C 64, 10-2 68 (Jin 2025). A changed grid needs its own name, published coordinates and its own validation. ISO 12866 covers the instrument; its full text has not been checked |
| Goldmann size III, constant size | Strong as a convention | Allows comparison with standard perimetry. Size V varies less in damaged areas (Wall 1997), and spatial summation is altered in early glaucoma (Redmond 2010), so III is the conventional choice rather than the proven best one |
| 200 ms exposure | Strong as a convention | Standard in static perimetry; shorter than a useful refixation. Delivered duration on LCD panels differs by model and needs measuring (Elze & Tanner 2012). Browser timing can be near-millisecond, but that depends on browser and system (Bridges 2020) |
| Hill of vision falls with eccentricity and steepens with age | Strong for the shape, moderate for our coefficients | Our model follows the published normal values at age 50 within 0.5 dB on average (Heijl 1987; section 4). Not tested on our display |
| Foveal anchor sets all levels | Weak | Practical and individual, but one measurement moves the whole test and hides diffuse loss. Its repeatability in people is unknown |
| ≥ 3 connected points in one hemifield | Moderate | Definitions based on localised loss performed equally well in 106 patients and 249 normal subjects, and those using only diffuse loss were less sensitive (Katz 1991). Our count and RED/AMBER boundary are unvalidated |
| Blind-spot fixation checks | Moderate | Heijl & Krakau 1975. Almost half of high fixation-loss scores were artefacts, and preventing them cut tests labelled with excessive fixation loss from 26 % to 14 % (Sanabria 1991). Fixation losses had little effect on reliability in Yohannan 2017 |
| False-positive gate (> 15 %) | Moderate | False positives mattered most in Yohannan 2017. Our estimate rests on about 15 blanks: a patient whose true rate is 15 % would pass about 60 % of the time |
| False-negative gate (> 20 %) | Weak | False negatives rise with disease as well as inattention (Bengtsson & Heijl 2000), so this can turn a damaged eye into RETEST. RED is still allowed when a cluster contains an absolute point |
| Fixed 1.5 s response window | Moderate | Patient-specific latency windows caught over 70 % of false positives and rejected under 3 % of true responses in 435 patients (Artes 2002). We record latency but do not use it this way |
| Demonstration before the test | Strong | First tests show concentric contraction and improve with practice (Heijl 1989; Heijl 1996). A demonstration reduces this but does not remove it |

IPS 2010 also warns that false-positive, false-negative and fixation-loss rates have limited value for judging a test.
They should support the technician's own observation, not replace it.

## 4. What the display limits mean on the familiar scale

The Humphrey maximum is 3183 cd/m² on a 10 cd/m² background, a Weber contrast of about 318. If contrast is what
matters, our levels translate as dB = 10·log10(318 / contrast). This is a conversion for orientation, not a
measurement; our background is estimated at 12–17 cd/m² and is not metered.

| Our level | Contrast | Approximate Humphrey dB |
|---|---|---|
| Panel maximum | 19 | 12 |
| Panel minimum used | 0.1 | 35 |
| Ordinary foveal anchor | 0.15 | 33 |
| Screening level near fixation (3°, 3°), age 45 | 1.5 | 23 |
| Screening level at (15°, 15°), age 45 | 5.3 | 18 |
| Screening level at 27° nasal, age 45 | 8.4 | 16 |

Four consequences:

1. **"Absolute" means not seen at about 12 dB. It does not mean blind.** A Humphrey field can still show sensitivity at
   such a point. This loses little: standard perimetry is itself unreliable below about 15–19 dB (Gardiner 2014).
2. The gap between the outer screening level and the maximum is only about 4–6 dB, so "relative" and "absolute" are
   not grades of severity in the periphery.
3. An outer point can lose about 6 dB before it is called missed. This is where early nasal loss sits.
4. **The panel may be too coarse for a sharp fovea.** The published normal foveal threshold at age 50 is 38 dB (Heijl
   1987), which converts to a contrast of about 0.05, below our minimum of 0.1. If real patients behave that way, many
   normal anchors will end at the floor and the working margin will be about 9 dB instead of 6. Simulated with a foveal
   contrast of 0.05 and the "direct" variability of section 5, normal eyes are unaffected but a three-point nasal step
   reaches RED in 44 % and AMBER in 45 %. The share of anchors that end at the floor in the first pilot patients will
   show whether this is real.

### How much ordinary screens change the stimulus

Contrast cancels anything that dims the spot and its background by the same factor. It does not cancel a change in the
shape of the grey scale, a raised black level or reflected light. The published measurements describe other uses and
other angles, so none of them gives the error of this test directly.

| Source | What was measured | Relevance here |
|---|---|---|
| Ghodrati 2015 | Five LCDs against a CRT. Luminance fell clearly beyond 15° off-axis; brighter centres and viewing angle together gave drops of up to 80 % towards a corner at 570 mm. The cheapest LCD was the least affected | We sit closer (350 mm), so angles are larger. This is luminance, not contrast: much of it should cancel. Price does not predict quality |
| Fox 2014 | One LCD: centre-to-edge luminance variation 24 % viewed squarely and 46 % at 25°; 60 min to reach stable luminance, against 10 min for a CRT | Warm-up time matters |
| Samei & Wright 2006; Badano & Fifadara 2004 | Medical LCDs: acceptable contrast only within cones of about ±22° to ±35°; none met a 20 % contrast tolerance over a 45° cone | Even good panels are near their limit at our outer points (21° vertically, 27° horizontally) |
| Hatanaka 2009 | A general-purpose LCD had narrower acceptable angles than a medical one, and both were narrower than the makers' figures | Specification sheets cannot be used to accept a screen |
| Jeong 2008 | Simulated conventional twisted nematic (TN) panel: grey levels shift strongly and in opposite directions above and below the axis, and invert beyond about +34° and −30° | The most direct evidence for a false upper or lower defect |
| de Wit 2023 | Four IPS panels: a fitted gamma curve was adequate for large contrasts, but errors could exceed 0.15 log unit (1.5 dB) for small ones (beyond log contrast sensitivity 1.5) | That range is below our 0.1 minimum. A fitted curve is weakest for the faintest spots |
| Perperidis 2013 | A perimeter on an LCD needed correction for non-uniform luminance before it could measure thresholds | Depth measurement needs more than the present central gamma match |

**Size of the TN effect.** Read by us from Jeong's figure 5(c), the contrast between two neighbouring dark greys changes by
about −2.5 dB at 10° and −5 dB at 20° in one vertical direction, and by about +3 dB at 10° in the other. For white on
dark grey the changes are about −5 dB at 10°, −9 dB at 20° and +6 dB at 10°. This is a simulated panel without the
compensation film that many monitors have, the "background" is 13 % of white rather than our 5 %, and the values are
read from a graph. Treat them as a warning about a bad case, not as an estimate for a typical TN monitor. We found no
published contrast measurements of consumer TN monitors at our background level and viewing geometry.

**Calibration without a meter.** To 2013 verified with a photometer that a person with normal vision can linearise a
display by matching. Thomas & Gerhardt 2012 replaced the eye with an uncalibrated webcam comparing halftone patterns with
plain patches, and found it about as accurate as visual matching (relative error 0.058 against 0.052 of the
spectrometer curve). They tested two projectors, not monitors, and the camera's automatic settings and saturation
affected bright levels. A phone used as a light meter is not supported: Zalewski & Skarżyński 2024 found a minimum error
of about 17 % in three high-end phones and judged none suitable for general luminance measurement. A camera can map
non-uniformity (Kawamoto 2017). Rodríguez-Vallejo 2016 found calibration unnecessary across six iPads of one type for steps
of 0.1 log unit or more, which cannot be assumed for mixed monitors.

### The hill of vision against published normal values

Heijl 1987 prints normal thresholds at each point for a 50-year-old. Taken as the fall from the fovea:

| Eccentricity | Published fall (dB) | Our model (dB) |
|---|---|---|
| 4° | 5.5 | 3.9 |
| 9.5° | 6.8 | 5.6 |
| 13–15° | 7.0–8.2 | 6.7–7.5 |
| 17.5° | 8.6 | 8.3 |
| 21° | 9.6 | 9.5 |
| 27° nasal | 11.9 | 11.5 |

Over the 52 points our model differs by 0.5 dB on average (root mean square 1.3 dB). This is real support for the
shape, on another instrument. Two differences remain. Our foveal step is about 1.5 dB too small near fixation. And the
real hill is not round: the top row (21° up) is 2.2–3.0 dB less sensitive than our model assumes, which uses up part of the 6 dB
margin there. That is where lid artefact and superior arcuate loss also sit. Neither coefficient has been changed.

## 5. How far the simulation can be trusted

The simulated eye uses the same hill of vision as the test, so agreement between them is not evidence for the hill.
Within that limit, simulation can answer whether the rules behave as intended.

**Weakness found in this review.** The simulated patients respond too consistently. Their frequency-of-seeing curve has
a fixed SD of 1.2–1.5 dB (up to 2.2 dB). In people it widens as sensitivity falls (Henson 2000). With the coefficients
that the Open Perimetry Interface takes from that paper, SD is about 2.3 dB at 30 dB and 5.2 dB at 20 dB.

The typical patient was rerun with that variability: age 45, 500 tests per cell, "combined" coefficients. SD depends
on where our levels sit on the Humphrey scale (section 4), so two mappings are shown. "Direct" uses the contrast
conversion and is the harsher case. "Aligned" shifts it by 4.7 dB so that our assumed normal fovea equals the published
normal of 38 dB. Each cell is RED / AMBER / GREEN / RETEST in %.
These runs used the earlier RED limits (6 defective or 2 absolute points). Since protocol 1.10.0 the limits are 7 defective,
3 absolute or 2 connected absolute points; see `docs/simulation-report.md`.

| Field | Current model | Aligned | Direct |
|---|---|---|---|
| Normal | 0 / 0.2 / 83 / 17 | 0 / 0.4 / 82 / 18 | 0.2 / 1.6 / 81 / 17 |
| Early nasal step (2 points) | 0 / 2 / 83 / 15 | 0 / 6 / 79 / 16 | 0.4 / 11 / 75 / 14 |
| Nasal step (3 points) | 91 / 5 / 0 / 4 | 63 / 29 / 3 / 5 | 62 / 30 / 3 / 5 |
| Superonasal central | 92 / 1 / 2 / 5 | 85 / 5 / 3 / 7 | 82 / 7 / 3 / 8 |
| Arcuate | 96 / 0 / 0 / 4 | 95 / 0.4 / 0 / 5 | 95 / 0.2 / 0 / 5 |
| Hemianopia | 88 / 0 / 0 / 12 | 88 / 0 / 0 / 12 | 88 / 0 / 0 / 12 |

The main conclusions hold. False referral of a normal typical eye stays under 2 % at 45 and under 4 % at 70, and dense
defects are still found. Shallow defects move from RED to AMBER, so the current report overstates how often they reach
RED. This was a one-off run; the personas and `docs/simulation-report.md` have not been changed.

**Real fields.** A later study replaced the invented fields with 91 normal and 30 glaucoma eyes measured on a Humphrey
perimeter, and ran every version of the protocol on them. For protocol 1.6.0 and the typical patient, 2 % (direct) or
4 % (aligned) of normal tests were referred and 17–19 % ended as RETEST. Of the tests in eyes with a mean deviation of
−2 dB or worse, 19–24 % ended GREEN. The normal eyes were about 2–4 dB better than our hill in the lower and outer
field, relative to the four central points. Patient behaviour was still simulated, so these are not accuracy figures.
Code, results, and what worked or failed: [`studies/README.md`](../studies/README.md).

The other weak point is behaviour. About 17 % of normal typical patients are asked to repeat, 49 % of fatigued and
41 % of inattentive normal observers are flagged, and none of these rates comes from real patients. In trials, first
abnormal fields often fail to repeat: 85.9 % in the Ocular Hypertension Treatment Study (Keltner 2000).

## 6. Other implementations

"Uses what we exclude" marks methods this project does not use (project rules on fixation, flicker, rings, size scaling
and Bayesian thresholding). They are comparators, not sources of code or design.

| Test | Method | Reported performance | Relevance |
|---|---|---|---|
| **Melbourne Rapid Fields** (Vingrys, Kong) | Tablet and web threshold test; 66 points, moving fixation, size scaled with eccentricity, Bayesian (Vingrys 2016; Kong 2016). Uses what we exclude | AUC 0.89 for MD (Schulz 2018). Stable over 6 months, 4.6 min (Prea 2018). Web version vs SITA-Faster, n = 232: bias −0.50 dB, limits −6.8 to +5.8 dB (Tiang 2025). Home MD ICC 0.905 (Kong 2026), but more variable, with learning, and underestimating damage (Montesano 2026). Weak agreement in Ghana, useful for moderate and advanced disease (Prince 2022). Not interchangeable with Humphrey (Basri 2026) | Best evidence that a consumer screen can yield a useful field. The limits of agreement show how far single tests can differ |
| **Online circular contrast perimetry** (Skalicky) | Browser threshold test; flickering concentric rings, spinning fixation star that moves mid-test, 52 points, 40–45 cm. Uses what we exclude | Normative set of 158 eyes, 1.0 relative dB loss per decade (Skalicky 2023). AUC 0.959, 98 % sensitivity and 85 % specificity, n = 95 (Meyerov 2022); AUC 0.885, 90/74 %, against 94/65 % for standard perimetry, n = 220 (Meyerov 2023). Retest ICC for MD 0.98 at baseline, 0.88 at 18 weeks (Meyerov 2024). Home use: limits ±5.3–5.8 dB, more false positives and fixation losses (Chen 2025). Central 10° normative set (Chen 2024). Tablet version (Abdul 2026). Nigeria, n = 404: moderate agreement (Olawoye 2026) | The most complete browser programme: normative data, accuracy, repeatability, then field use. Accuracy fell from the first study to the larger one |
| **visualFields Easy** | Tablet, suprathreshold | South India: AUC 0.64; 35 % sensitivity at 90 % specificity for moderate or worse glaucoma (Richardson 2023). Mild loss 77.8/52.6 %, judged unsuitable (Ichhpujani 2021). Nepal: fast, but missed early loss with many false positives (Johnson 2017) | **Closest in strategy and setting.** The result to beat |
| **Frequency doubling and Moorfields motion displacement** | Dedicated portable tests; flicker or motion | Same South Indian clinic, first-time patients: 55 % and 62 % sensitivity at 90 % specificity (Richardson 2023b) | Realistic benchmark for untrained patients |
| **Peristat Online** | Browser static test at three fixed contrast levels | AUC 0.77–0.81 mild, 0.85–0.87 moderate and severe (Lowry 2016) | Browser test with a few fixed levels, so close to our bracket |
| **Perimouse** | Online suprathreshold | 174 participants, 283 eyes; better in moderate and advanced than early disease (Shen 2026) | Same family |
| **Damato multifixation campimetry** | Browser; the eye moves between targets. Uses what we exclude | Detected 11.8 % of mild, 71.4 % of moderate and all advanced or severe cases; specificity 98.1 % (Olsen 2016) | High specificity cost most of the mild cases. We should expect the same trade |
| **Eyecatcher** (Jones) | Eye tracking instead of a button and chin rest | Waiting-room triage: 2.5 min, 10 % could not complete (Jones 2021). Threshold version in 64 young normal adults: repeatability ±1.86 dB against ±1.95 dB for Humphrey (Jones 2020) | Used a photometrically calibrated screen. Its normal data are from the young only |
| **Specvis** | Open-source Java desktop test, size III, 200 ms, photometer-calibrated, background about 3 cd/m² | Method paper with a handful of patients (Dzwiniel 2017) | Stimulus very close to ours. Its authors name the need for a photometer as a barrier |
| **OpenPerimetry** | Browser kinetic, static and experimental ring tests (Apache-2.0) | Its README says it is not validated and not a glaucoma screening tool | Stimulus opacity is not calibrated luminance there; our gamma match addresses that gap |
| **Open Perimetry Interface (OPI)** (Turpin, Marín-Franch, Artes) | R package controlling Octopus, Compass, imo, Kowa and phone headsets, with simulators and ZEST, staircase and constant-stimulus procedures (Apache-2.0) | Research infrastructure, not a screening test (Turpin 2012; Marín-Franch 2022) | Source of the variability model in section 5. Useful for checking our simulator and, on a supported perimeter, for a reference test at our exact coordinates. Not a runtime component: it is written in R |
| **PyVisualFields** (Eslami, Elze) | Python analysis package (BSD-3): deviation and probability maps, plots, progression, glaucoma classification | Not a test. Version 2 was validated by its authors for 24-2 only (Eslami 2023) | Can analyse the Humphrey reference fields in the validation study, outside this repository, which excludes Python and machine learning. Its deviation functions need dB thresholds, so they do not apply to our results. **Do not use its "Heijl 1987" normal set** (version 2.0.9): at age 50 it gives 29.4 dB for (−9°, 21°) and 26.4 dB for (−3°, 3°), where the paper prints 25.8 and 32.3 |
| **opiApp** (Marín-Franch) | R Shiny front end for the OPI, with grid and patient modules (last change 2024) | Tool, no accuracy data | A ready screen for running a reference test on a supported perimeter |
| **perimetry-custom-grids** (Chong) | R scripts for wide-field grids with size III, V and VI on an OPI perimeter; Bayesian thresholds (last change 2019). Uses what we exclude | Tool, no accuracy data | Example of testing beyond 24°. No licence file, so nothing may be copied |
| **MEDTEG** (Jones) | Algorithm that adds the most informative new test point between existing ones, from a probability distribution at each point (MATLAB) | Simulation only (Jones 2025) | Aims at two of our gaps: small central scotomas and patients who tire early. It needs a threshold distribution per point, which we do not have, so it cannot be added as it is. Placing extra points around a missed one would be a protocol change needing its own validation. GPLv3: code must not be copied here |

Across devices, a 2026 meta-analysis of 21 studies gave pooled sensitivity 86 % and specificity 88 %, with
case-control bias (Alajlan 2026). An earlier review of home perimetry rated all 18 studies at high risk of bias in at
least one domain (Daka 2022). Studies of known patients against healthy volunteers flatter a test. For comparison, the
Humphrey analyser itself reached 87 % sensitivity (95 % CI 69–95) and 82 % specificity (66–92) as a screening test
(Chou 2022).

## 7. Who is tested matters as much as the test

In Chennai, 3.51 % of people over 40 had primary open-angle glaucoma and over 90 % did not know (Vijaya 2008). Of
277 people referred by vision centres who attended a tertiary hospital, 40 % had glaucoma and 48 % were suspects
(Rengappa 2021). The same test gives very different answers in the two groups. The accuracy pairs here are **examples, not claims
about our test**.

| Assumed sensitivity / specificity | Prevalence 3.5 %: positive result is right | Prevalence 3.5 %: negative result is right | Prevalence 40 %: positive result is right | Prevalence 40 %: negative result is right |
|---|---|---|---|---|
| 80 / 85 % | 16 % | 99 % | 78 % | 86 % |
| 80 / 95 % | 37 % | 99 % | 91 % | 88 % |
| 35 / 90 % (Richardson 2023) | 11 % | 97 % | 70 % | 68 % |

- In unselected adults most positives are false, even at 95 % specificity. The high negative figure is mostly low
  prevalence, not a good test.
- In people already suspected, a positive result is useful for setting urgency, but one negative in seven or eight is
  wrong in the better examples. **A GREEN field must not cancel a referral made for disc, pressure or symptoms.**
- The US Preventive Services Task Force found insufficient evidence for or against glaucoma screening in adults (2022).
  A review of screening tests found none clearly superior (Mowatt 2008). An Indian model addresses the cost-utility of
  population screening (Purohit 2025), but not with this test.

The supported role is triage of people who already have a reason for a field test, alongside disc and pressure findings.

## 8. Against the IPS standards

The IPS published standards in 1978, 1990 (automated screening) and 2010. The 2010 document replaces the earlier two.
The 1990 file also carries draft requirements for perimeter hardware, written for the ISO standard that became ISO
12866. The final ISO standard was not consulted. The draft's limits are laboratory tests of an instrument at its design
eye position. They are used below as **a yardstick**, not as requirements this test has failed.

| Recommendation | Status |
|---|---|
| Threshold-related, not fixed-luminance, levels (1990) | Met |
| Central points 6° apart or less, on both sides of each meridian (1990) | Met |
| Normal sensitivity gradient disclosed (1990) | Met: `hill_of_vision.json`, `docs/protocol.md` section 5.1 |
| Fixation monitored (2010) | Met by blind-spot checks |
| Background 1–10 cd/m² is usual for standard perimetry (2010); at least 10 preferred (1978) | Estimated 12–17 cd/m²: fits 1978, slightly above the usual range |
| Near correction worn for the test distance (2010) | Recorded as yes or no; the lens power is not recorded |
| Pupil size recorded (1990, 2010) | **Not recorded** |
| Results compared with healthy subjects of known age and selection (2010) | **Not met**; needs the normative study |
| Diagnostic studies reported to STARD (2010) | Planned; use STARD 2015 (Bossuyt 2015) |

| Draft hardware limit (1990) | Our position |
|---|---|
| Luminance in photometric units, within ±25 % | Not verified. Contrast comes from a visual gamma match, luminance from the monitor specification |
| Target within 1° of its stated position inside 30° | Met at the nominal distance. With the head at the edge of our ±30 mm tolerance the 27° nasal point moves by about 2°. Keeping it within 1° needs about ±14 mm |
| Target size within ±20 % of solid angle | Area ×1.20 at 320 mm and ×0.85 at 380 mm. Flat-panel obliquity separately reduces the 27° spot to about 0.71 of the central area |
| Exposure within ±20 % | Frame timing is logged; light output has not been measured |

A chin rest or a fixed 350 mm spacer would reduce the position error without a clinical study.

## 9. Data exchange

IPS 2010 asks for export in open formats and endorses DICOM. A FHIR mapping is
specified but not built (`docs/fhir.md`). OVFX (draft 0.5.0, from
the OpenPerimetry authors) is an open JSON format that covers static tests, screen set-up, timing and catch trials. It
is another candidate. Its dB sensitivity field must stay empty for our data, because we record responses and not
thresholds.

## 10. Gaps, in the order they matter

1. **Accuracy in the intended patients.** Consecutive vision-centre patients, masked Humphrey 24-2 and clinical
   reference, both eyes handled correctly, RETEST counted (`docs/validation-plan.md`).
2. **Normal data on the target monitors**, by age, to replace the provisional hill.
3. **Repeatability**: the same eye twice, for tier, anchor and points.
4. **Light output**: background, maximum and 200 ms waveform, metered once per monitor model, and contrast at the
   centre and at the top and bottom of the field from the patient's eye position (section 4).
5. **Viewing distance** held more tightly than ±30 mm, and a record of near-lens power and pupil size.
6. **Simulator variability** that widens as sensitivity falls (section 5).
7. **Foveal floor and hill**: how often the anchor ends at the floor, and whether the upper field needs its own term
   (section 4).
8. **The 6 dB margin and the RED/AMBER boundary**, chosen from data and frozen before the final evaluation.

Items 5 to 8 change set-up, records or protocol meaning, so each needs the clinical owner's decision.

## References

- Abdul R, Khoder AA, Gong A, et al. Online circular contrast perimetry: Tablet validation study against desktop test and standard automated perimetry. *Optom Vis Sci* 2026;103(4):e70051. doi:[10.1002/ovs2.70051](https://doi.org/10.1002/ovs2.70051) PMID 42045136
- Alajlan RS, Almazrou A, Althubiti L, et al. Diagnostic accuracy and reliability of portable visual field-testing devices for detecting manifest glaucomatous visual-field loss: a systematic review and meta-analysis. *BMC Ophthalmol* 2026;26(1):466. doi:[10.1186/s12886-026-05092-1](https://doi.org/10.1186/s12886-026-05092-1) PMID 42563154
- Artes PH, McLeod D, Henson DB. Response time as a discriminator between true- and false-positive responses in suprathreshold perimetry. *Invest Ophthalmol Vis Sci* 2002;43(1):129-132. PMID 11773022
- Artes PH, Henson DB, Harper R, McLeod D. Multisampling suprathreshold perimetry: a comparison with conventional suprathreshold and full-threshold strategies by computer simulation. *Invest Ophthalmol Vis Sci* 2003;44(6):2582-2587. doi:[10.1167/iovs.02-1036](https://doi.org/10.1167/iovs.02-1036) PMID 12766060
- Badano A, Fifadara DH. Goniometric and conoscopic measurements of angular display contrast for one-, three-, five-, and nine-million-pixel medical liquid crystal displays. *Med Phys* 2004;31(12):3452-3460. doi:[10.1118/1.1824198](https://doi.org/10.1118/1.1824198) PMID 15651628
- Basri MH, Cheng TC, Nasaruddin RA, Hamzah JC. Agreement, Reliability, and Feasibility of Melbourne Rapid Fields Tablet Perimetry Compared with Humphrey Field Analyzer in Glaucoma. *Diagnostics (Basel)* 2026;16(21):3528. doi:[10.3390/diagnostics16213528](https://doi.org/10.3390/diagnostics16213528) PMID 43028400
- Bengtsson B, Heijl A. False-negative responses in glaucoma perimetry: indicators of patient performance or test reliability? *Invest Ophthalmol Vis Sci* 2000;41(8):2201-2204. PMID 10892863
- Bossuyt PM, Reitsma JB, Bruns DE, et al. STARD 2015: an updated list of essential items for reporting diagnostic accuracy studies. *BMJ* 2015;351:h5527. doi:[10.1136/bmj.h5527](https://doi.org/10.1136/bmj.h5527) PMID 26511519
- Bridges D, Pitiot A, MacAskill MR, Peirce JW. The timing mega-study: comparing a range of experiment generators, both lab-based and online. *PeerJ* 2020;8:e9414. doi:[10.7717/peerj.9414](https://doi.org/10.7717/peerj.9414) PMID 33005482
- Chen YX, Meyerov J, Skalicky SE. Online Circular Contrast Perimetry via a Web-Application: Establishing a Normative Database for Central 10-Degree Perimetry. *Clin Ophthalmol* 2024;18:201-213. doi:[10.2147/opth.s440964](https://doi.org/10.2147/opth.s440964) PMID 38269363
- Chen YX, Corbett J, Gale J, et al. Online Circular Contrast Perimetry: Validity and Repeatability of Home Performance. *J Glaucoma* 2025;34(11):853-868. doi:[10.1097/ijg.0000000000002635](https://doi.org/10.1097/ijg.0000000000002635) PMID 40960404
- Chou R, Selph S, Blazina I, et al. Screening for Glaucoma in Adults: Updated Evidence Report and Systematic Review for the US Preventive Services Task Force. *JAMA* 2022;327(20):1998-2012. doi:[10.1001/jama.2022.6290](https://doi.org/10.1001/jama.2022.6290) PMID 35608575
- Daka Q, Mustafa R, Neziri B, et al. Home-Based Perimetry for Glaucoma: Where Are We Now? *J Glaucoma* 2022;31(6):361-374. doi:[10.1097/ijg.0000000000002022](https://doi.org/10.1097/ijg.0000000000002022) PMID 35394454
- De Moraes CG, Hood DC, Thenappan A, et al. 24-2 Visual Fields Miss Central Defects Shown on 10-2 Tests in Glaucoma Suspects, Ocular Hypertensives, and Early Glaucoma. *Ophthalmology* 2017;124(10):1449-1456. doi:[10.1016/j.ophtha.2017.04.021](https://doi.org/10.1016/j.ophtha.2017.04.021) PMID 28551166
- de Wit GC. Display Characterization for Contrast Sensitivity Testing. *Optom Vis Sci* 2023;100(4):271-275. doi:[10.1097/opx.0000000000002009](https://doi.org/10.1097/opx.0000000000002009) PMID 36888979
- Dzwiniel P, Gola M, Wójcik-Gryciuk A, Waleszczyk WJ. Specvis: Free and open-source software for visual field examination. *PLoS One* 2017;12(10):e0186224. doi:[10.1371/journal.pone.0186224](https://doi.org/10.1371/journal.pone.0186224) PMID 29028825
- Elze T, Tanner TG. Temporal properties of liquid crystal displays: implications for vision science experiments. *PLoS One* 2012;7(9):e44048. doi:[10.1371/journal.pone.0044048](https://doi.org/10.1371/journal.pone.0044048) PMID 22984458
- Eslami M, Kazeminasab S, Sharma V, et al. PyVisualFields: A Python Package for Visual Field Analysis. *Transl Vis Sci Technol* 2023;12(2):6. doi:[10.1167/tvst.12.2.6](https://doi.org/10.1167/tvst.12.2.6) PMID 36745440
- Fox M, Barber C, Keating D, Perkins A. Comparison of cathode ray tube and liquid crystal display stimulators for use in multifocal VEP. *Doc Ophthalmol* 2014;129(2):115-122. doi:[10.1007/s10633-014-9451-0](https://doi.org/10.1007/s10633-014-9451-0) PMID 24985710
- Gardiner SK, Swanson WH, Goren D, et al. Assessment of the reliability of standard automated perimetry in regions of glaucomatous damage. *Ophthalmology* 2014;121(7):1359-1369. doi:[10.1016/j.ophtha.2014.01.020](https://doi.org/10.1016/j.ophtha.2014.01.020) PMID 24629617
- Ghodrati M, Morris AP, Price NS. The (un)suitability of modern liquid crystal displays (LCDs) for vision research. *Front Psychol* 2015;6:303. doi:[10.3389/fpsyg.2015.00303](https://doi.org/10.3389/fpsyg.2015.00303) PMID 25852617
- Hatanaka S, Morishita J, Hiwasa T, et al. Comparison of viewing angle and observer performances in different types of liquid-crystal display monitors. *Radiol Phys Technol* 2009;2(2):166-174. doi:[10.1007/s12194-009-0061-6](https://doi.org/10.1007/s12194-009-0061-6) PMID 20821116
- Heijl A, Krakau CE. An automatic static perimeter, design and pilot study. *Acta Ophthalmol (Copenh)* 1975;53(3):293-310. doi:[10.1111/j.1755-3768.1975.tb01161.x](https://doi.org/10.1111/j.1755-3768.1975.tb01161.x) PMID 1174394
- Heijl A, Lindgren G, Olsson J. Normal variability of static perimetric threshold values across the central visual field. *Arch Ophthalmol* 1987;105(11):1544-1549. doi:[10.1001/archopht.1987.01060110090039](https://doi.org/10.1001/archopht.1987.01060110090039) PMID 3675288
- Heijl A, Lindgren G, Olsson J. The effect of perimetric experience in normal subjects. *Arch Ophthalmol* 1989;107(1):81-86. doi:[10.1001/archopht.1989.01070010083032](https://doi.org/10.1001/archopht.1989.01070010083032) PMID 2642703
- Heijl A, Bengtsson B. The effect of perimetric experience in patients with glaucoma. *Arch Ophthalmol* 1996;114(1):19-22. doi:[10.1001/archopht.1996.01100130017003](https://doi.org/10.1001/archopht.1996.01100130017003) PMID 8540846
- Henson DB, Chaudry S, Artes PH, et al. Response variability in the visual field: comparison of optic neuritis, glaucoma, ocular hypertension, and normal eyes. *Invest Ophthalmol Vis Sci* 2000;41(2):417-421. PMID 10670471
- Henson DB, Artes PH. New developments in supra-threshold perimetry. *Ophthalmic Physiol Opt* 2002;22(5):463-468. doi:[10.1046/j.1475-1313.2002.00055.x](https://doi.org/10.1046/j.1475-1313.2002.00055.x) PMID 12358319
- Hood DC, Raza AS, de Moraes CG, et al. Glaucomatous damage of the macula. *Prog Retin Eye Res* 2013;32:1-21. doi:[10.1016/j.preteyeres.2012.08.003](https://doi.org/10.1016/j.preteyeres.2012.08.003) PMID 22995953
- Hood DC, Nguyen M, Ehrlich AC, et al. A Test of a Model of Glaucomatous Damage of the Macula With High-Density Perimetry: Implications for the Locations of Visual Field Test Points. *Transl Vis Sci Technol* 2014;3(3):5. doi:[10.1167/tvst.3.3.5](https://doi.org/10.1167/tvst.3.3.5) PMID 24959387
- Ichhpujani P, Thakur S, Sahi RK, Kumar S. Validating tablet perimetry against standard Humphrey Visual Field Analyzer for glaucoma screening in Indian population. *Indian J Ophthalmol* 2021;69(1):87-91. doi:[10.4103/ijo.ijo_1847_19](https://doi.org/10.4103/ijo.ijo_1847_19) PMID 33323582
- Jeong E, Chin MH, Lim YJ, et al. Switching of off-axis viewing quality in twisted nematic liquid crystal display by controlling phase retardation of additional liquid crystal layers. *J Appl Phys* 2008;104(3):033108. doi:[10.1063/1.2951603](https://doi.org/10.1063/1.2951603)
- Johnson CA, Keltner JL, Balestrery FG. Suprathreshold static perimetry in glaucoma and other optic nerve disease. *Ophthalmology* 1979;86(7):1278-1286. doi:[10.1016/s0161-6420(79)35399-4](https://doi.org/10.1016/s0161-6420(79)35399-4) PMID 233860
- Johnson CA, Thapa S, George Kong YX, Robin AL. Performance of an iPad Application to Detect Moderate and Advanced Visual Field Loss in Nepal. *Am J Ophthalmol* 2017;182:147-154. doi:[10.1016/j.ajo.2017.08.007](https://doi.org/10.1016/j.ajo.2017.08.007) PMID 28844641
- Jin E, Wong NSQ, Goh CXY, et al. Advancements in Visual Field Testing: A Systematic Review of the 24-2C Test Grid. *Bioengineering* 2025;12(7):711. doi:[10.3390/bioengineering12070711](https://doi.org/10.3390/bioengineering12070711) PMID 40722403
- Jones PR. An Open-source Static Threshold Perimetry Test Using Remote Eye-tracking (Eyecatcher): Description, Validation, and Preliminary Normative Data. *Transl Vis Sci Technol* 2020;9(8):18. doi:[10.1167/tvst.9.8.18](https://doi.org/10.1167/tvst.9.8.18) PMID 32855865
- Jones PR, Lindfield D, Crabb DP. Using an open-source tablet perimeter (Eyecatcher) as a rapid triage measure for glaucoma clinic waiting areas. *Br J Ophthalmol* 2021;105(5):681-686. doi:[10.1136/bjophthalmol-2020-316018](https://doi.org/10.1136/bjophthalmol-2020-316018) PMID 32747334
- Jones PR. MEDTEG (Minimum Entropy Dynamic Test Grids): A Novel Algorithm for Adding New Test Locations to a Perimetric Test Grid. *Transl Vis Sci Technol* 2025;14(2):25. doi:[10.1167/tvst.14.2.25](https://doi.org/10.1167/tvst.14.2.25) PMID 40009356
- Katz J, Sommer A, Gaasterland DE, Anderson DR. Comparison of analytic algorithms for detecting glaucomatous visual field loss. *Arch Ophthalmol* 1991;109(12):1684-1689. doi:[10.1001/archopht.1991.01080120068028](https://doi.org/10.1001/archopht.1991.01080120068028) PMID 1841576
- Kawamoto K, Tokurei S, Morishita J. A method for evaluating luminance non-uniformity of displays by use of a commercially available digital camera. *Radiol Phys Technol* 2017;10(4):409-414. doi:[10.1007/s12194-017-0412-7](https://doi.org/10.1007/s12194-017-0412-7) PMID 28815467
- Keltner JL, Johnson CA, Quigg JM, et al. Confirmation of visual field abnormalities in the Ocular Hypertension Treatment Study. Ocular Hypertension Treatment Study Group. *Arch Ophthalmol* 2000;118(9):1187-1194. doi:[10.1001/archopht.118.9.1187](https://doi.org/10.1001/archopht.118.9.1187) PMID 10980763
- Kerrigan-Baumrind LA, Quigley HA, Pease ME, et al. Number of ganglion cells in glaucoma eyes compared with threshold visual field tests in the same persons. *Invest Ophthalmol Vis Sci* 2000;41(3):741-748. PMID 10711689
- Kong YX, He M, Crowston JG, Vingrys AJ. A Comparison of Perimetric Results from a Tablet Perimeter and Humphrey Field Analyzer in Glaucoma Patients. *Transl Vis Sci Technol* 2016;5(6):2. doi:[10.1167/tvst.5.6.2](https://doi.org/10.1167/tvst.5.6.2) PMID 27847689
- Kong GYX, Dirani M, Tiang J, et al. Melbourne Rapid Fields Online Perimeter Home Visual Field Study for Glaucoma: 3-Month Results. *Ophthalmol Glaucoma* 2026;9(2):185-192. doi:[10.1016/j.ogla.2025.10.008](https://doi.org/10.1016/j.ogla.2025.10.008) PMID 41260529
- Liu P, McKendrick A, Ma-Wyatt A, Turpin A. A Depth-Dependent Integrated VF Simulation for Analysis and Visualization of Glaucomatous VF Defects. *Transl Vis Sci Technol* 2020;9(3):8. doi:[10.1167/tvst.9.3.8](https://doi.org/10.1167/tvst.9.3.8) PMID 32704428
- Lowry EA, Hou J, Hennein L, et al. Comparison of Peristat Online Perimetry with the Humphrey Perimetry in a Clinic-Based Setting. *Transl Vis Sci Technol* 2016;5(4):4. doi:[10.1167/tvst.5.4.4](https://doi.org/10.1167/tvst.5.4.4) PMID 27486554
- Marín-Franch I, Artes PH, Chong LX, Turpin A, Wall M. Data obtained with an open-source static automated perimetry test of the full visual field in healthy adults. *Data Brief* 2018;21:75-82. doi:[10.1016/j.dib.2018.09.079](https://doi.org/10.1016/j.dib.2018.09.079)
- Marín-Franch I, Turpin A, Artes PH, et al. The Open Perimetry Initiative: A framework for cross-platform development for the new generation of portable perimeters. *J Vis* 2022;22(5):1. doi:[10.1167/jov.22.5.1](https://doi.org/10.1167/jov.22.5.1)
- McKendrick AM, Denniss J, Turpin A. Response times across the visual field: empirical observations and application to threshold determination. *Vision Res* 2014;101:1-10. doi:[10.1016/j.visres.2014.04.013](https://doi.org/10.1016/j.visres.2014.04.013)
- Meyerov J, Deng Y, Busija L, Skalicky SE. Circular Contrast Perimetry via Web Application: A Patient Appraisal and Comparison to Standard Automated Perimetry. *Ophthalmol Sci* 2022;2(3):100172. doi:[10.1016/j.xops.2022.100172](https://doi.org/10.1016/j.xops.2022.100172) PMID 36245753
- Meyerov J, Deng Y, Busija L, et al. Online Circular Contrast Perimetry: A Comparison to Standard Automated Perimetry. *Asia Pac J Ophthalmol (Phila)* 2023;12(1):4-15. doi:[10.1097/apo.0000000000000589](https://doi.org/10.1097/apo.0000000000000589) PMID 36706329
- Meyerov J, Chen Y, Busija L, et al. Repeatability of Online Circular Contrast Perimetry Compared to Standard Automated Perimetry. *J Glaucoma* 2024;33(7):505-515. doi:[10.1097/ijg.0000000000002384](https://doi.org/10.1097/ijg.0000000000002384) PMID 38595156
- Montesano G, Chen A, Lu R, Lee CS, Lee AY. UWHVF: A Real-World, Open Source Dataset of Perimetry Tests From the Humphrey Field Analyzer at the University of Washington. *Transl Vis Sci Technol* 2022;11(1):2. doi:[10.1167/tvst.11.1.1](https://doi.org/10.1167/tvst.11.1.1) PMID 34978561. Dataset (BSD-3-Clause): [github.com/uw-biomedical-ml/uwhvf](https://github.com/uw-biomedical-ml/uwhvf)
- Montesano G, Nathwani N, Yu J, et al. Fields from home: device-independent online perimetry with Melbourne Rapid Fields. *Br J Ophthalmol* 2026;110(8):869-875. doi:[10.1136/bjo-2025-328016](https://doi.org/10.1136/bjo-2025-328016) PMID 41494811
- Nishijima E, Fukai K, Sano K, et al. Comparative Analysis of 24-2C, 24-2, and 10-2 Visual Field Tests for Detecting Mild-Stage Glaucoma With Central Visual field Defects. *Am J Ophthalmol* 2024. doi:[10.1016/j.ajo.2024.07.024](https://doi.org/10.1016/j.ajo.2024.07.024) PMID 39094994
- Phu J, Kalloniatis M. Ability of 24-2C and 24-2 Grids to Identify Central Visual Field Defects and Structure-Function Concordance in Glaucoma and Suspects. *Am J Ophthalmol* 2020;219:317-331. doi:[10.1016/j.ajo.2020.06.024](https://doi.org/10.1016/j.ajo.2020.06.024) PMID 32621896
- Mowatt G, Burr JM, Cook JA, et al. Screening tests for detecting open-angle glaucoma: systematic review and meta-analysis. *Invest Ophthalmol Vis Sci* 2008;49(12):5373-5385. doi:[10.1167/iovs.07-1501](https://doi.org/10.1167/iovs.07-1501) PMID 18614810
- Olawoye O, Meyerov J, Bigirimana D, et al. Online circular contrast perimetry performed in glaucoma patients in Sub-Saharan Africa: a multi-centre comparative study in Nigeria. *Eye (Lond)* 2026;40(16):2597-2606. doi:[10.1038/s41433-026-04810-9](https://doi.org/10.1038/s41433-026-04810-9) PMID 42642657
- Olsen AS, Alberti M, Serup L, et al. Glaucoma detection with damato multifixation campimetry online. *Eye (Lond)* 2016;30(5):731-739. doi:[10.1038/eye.2016.25](https://doi.org/10.1038/eye.2016.25) PMID 26987590
- Perperidis A, Murray I, Brash H, et al. Correcting LCD luminance non-uniformity for threshold Saccadic Vector Optokinetic Perimetry (SVOP). *Annu Int Conf IEEE Eng Med Biol Soc* 2013;2013:1636-1639. doi:[10.1109/embc.2013.6609830](https://doi.org/10.1109/embc.2013.6609830) PMID 24110017
- Prea SM, Kong YXG, Mehta A, et al. Six-month Longitudinal Comparison of a Portable Tablet Perimeter With the Humphrey Field Analyzer. *Am J Ophthalmol* 2018;190:9-16. doi:[10.1016/j.ajo.2018.03.009](https://doi.org/10.1016/j.ajo.2018.03.009) PMID 29550190
- Prince J, Thompson A, Mwanza JC, et al. Glaucoma Screening Using an iPad-Based Visual Field Test in a West African Population. *Ophthalmol Glaucoma* 2022;5(3):275-283. doi:[10.1016/j.ogla.2021.09.002](https://doi.org/10.1016/j.ogla.2021.09.002) PMID 34537412
- Purohit N, Buttan S, Gupta PC, et al. Seizing the silent vision loss: cost-utility analysis of population-based glaucoma screening in India. *BMJ Open* 2025;15(4):e098113. doi:[10.1136/bmjopen-2024-098113](https://doi.org/10.1136/bmjopen-2024-098113) PMID 40180372
- Redmond T, Garway-Heath DF, Zlatkova MB, Anderson RS. Sensitivity loss in early glaucoma can be mapped to an enlargement of the area of complete spatial summation. *Invest Ophthalmol Vis Sci* 2010;51(12):6540-6548. doi:[10.1167/iovs.10-5718](https://doi.org/10.1167/iovs.10-5718) PMID 20671278
- Rengappa R, Chandrashekharan S, Gunaselvi R, et al. Agreement of findings of glaucoma screening between trained vision center technicians and glaucoma specialists at a tertiary hospital in South India. *Indian J Ophthalmol* 2021;69(4):871-875. doi:[10.4103/ijo.ijo_1390_20](https://doi.org/10.4103/ijo.ijo_1390_20) PMID 33727450
- Richardson QR, Kumar RS, Ramgopal B, et al. Diagnostic accuracy of an iPad application for detection of visual field defects. *Eye (Lond)* 2023;37(8):1690-1695. doi:[10.1038/s41433-022-02223-y](https://doi.org/10.1038/s41433-022-02223-y) PMID 36064770
- Richardson QR, Kumar RS, Ramgopal B, et al. Diagnostic Accuracy of Frequency-Doubling Technology and the Moorfields Motion Displacement Test for Glaucoma. *Ophthalmol Glaucoma* 2023 (2023b);6(3):239-246. doi:[10.1016/j.ogla.2022.11.005](https://doi.org/10.1016/j.ogla.2022.11.005)
- Rodríguez-Vallejo M, Monsoriu JA, Furlan WD. Inter-Display Reproducibility of Contrast Sensitivity Measurement with iPad. *Optom Vis Sci* 2016;93(12):1532-1536. doi:[10.1097/opx.0000000000000972](https://doi.org/10.1097/opx.0000000000000972) PMID 27560848
- Samei E, Wright SL. Viewing angle performance of medical liquid crystal displays. *Med Phys* 2006;33(3):645-654. doi:[10.1118/1.2168430](https://doi.org/10.1118/1.2168430) PMID 16878568
- Sanabria O, Feuer WJ, Anderson DR. Pseudo-loss of fixation in automated perimetry. *Ophthalmology* 1991;98(1):76-78. doi:[10.1016/s0161-6420(91)32338-8](https://doi.org/10.1016/s0161-6420(91)32338-8) PMID 2023737
- Schulz AM, Graham EC, You Y, et al. Performance of iPad-based threshold perimetry in glaucoma and controls. *Clin Exp Ophthalmol* 2018;46(4):346-355. doi:[10.1111/ceo.13082](https://doi.org/10.1111/ceo.13082) PMID 28976067
- Shen X, Chen Z, Tan K, et al. Evaluation of the Perimouse Online Suprathreshold Visual Field Test for Glaucoma Screening in a Chinese Population: A Comparison with the Humphrey Field Analyzer. *Clin Ophthalmol* 2026;20:649252. doi:[10.2147/opth.s649252](https://doi.org/10.2147/opth.s649252) PMID 42953797
- Siatkowski RM, Lam BL, Anderson DR, et al. Automated suprathreshold static perimetry screening for detecting neuro-ophthalmologic disease. *Ophthalmology* 1996;103(6):907-917. doi:[10.1016/s0161-6420(96)30588-5](https://doi.org/10.1016/s0161-6420(96)30588-5) PMID 8643246
- Skalicky SE, Bigirimana D, Busija L. Online circular contrast perimetry via a web-application: optimising parameters and establishing a normative database. *Eye (Lond)* 2023;37(6):1184-1190. doi:[10.1038/s41433-022-02085-4](https://doi.org/10.1038/s41433-022-02085-4) PMID 35577922
- Thomas JB, Gerhardt J. Webcam based display calibration. *Color and Imaging Conference* 2012;20:82-87. doi:[10.2352/cic.2012.20.1.art00015](https://doi.org/10.2352/cic.2012.20.1.art00015)
- Tiang J, Vingrys AJ, Lin S, et al. Multi-centre comparison between device-independent web-browser perimetry (Melbourne Rapid Fields-web) and SITA-Faster for glaucoma. *Front Ophthalmol (Lausanne)* 2025;5:1485950. doi:[10.3389/fopht.2025.1485950](https://doi.org/10.3389/fopht.2025.1485950) PMID 39981306
- To L, Woods RL, Goldstein RB, Peli E. Psychophysical contrast calibration. *Vision Res* 2013;90:15-24. doi:[10.1016/j.visres.2013.04.011](https://doi.org/10.1016/j.visres.2013.04.011) PMID 23643843
- Topouzis F, Coleman AL, Yu F, et al. Sensitivity and specificity of the 76-suprathreshold visual field test to detect eyes with visual field defect by Humphrey threshold testing in a population-based setting: the Thessaloniki eye study. *Am J Ophthalmol* 2004;137(3):420-425. doi:[10.1016/j.ajo.2003.09.045](https://doi.org/10.1016/j.ajo.2003.09.045) PMID 15013863
- Traynis I, De Moraes CG, Raza AS, et al. Prevalence and nature of early glaucomatous defects in the central 10° of the visual field. *JAMA Ophthalmol* 2014;132(3):291-297. doi:[10.1001/jamaophthalmol.2013.7656](https://doi.org/10.1001/jamaophthalmol.2013.7656) PMID 24407153
- Turpin A, Artes PH, McKendrick AM. The Open Perimetry Interface: an enabling tool for clinical visual psychophysics. *J Vis* 2012;12(11):22. doi:[10.1167/12.11.22](https://doi.org/10.1167/12.11.22) PMID 23104815
- US Preventive Services Task Force, Mangione CM, Barry MJ, et al. Screening for Primary Open-Angle Glaucoma: US Preventive Services Task Force Recommendation Statement. *JAMA* 2022;327(20):1992-1997. doi:[10.1001/jama.2022.7013](https://doi.org/10.1001/jama.2022.7013) PMID 35608574
- Vijaya L, George R, George R, et al. Prevalence of primary open-angle glaucoma in an urban south Indian population and comparison with a rural population. The Chennai Glaucoma Study. *Ophthalmology* 2008;115(4):648-654.e1. doi:[10.1016/j.ophtha.2007.04.062](https://doi.org/10.1016/j.ophtha.2007.04.062) PMID 17664010
- Vingrys AJ, Healey JK, Liew S, et al. Validation of a Tablet as a Tangent Perimeter. *Transl Vis Sci Technol* 2016;5(4):3. doi:[10.1167/tvst.5.4.3](https://doi.org/10.1167/tvst.5.4.3) PMID 27486553
- Wall M, Kutzko KE, Chauhan BC. Variability in patients with glaucomatous visual field damage is reduced using size V stimuli. *Invest Ophthalmol Vis Sci* 1997;38(2):426-435. PMID 9040476
- Wu Z, Medeiros FA, Weinreb RN, Zangwill LM. Performance of the 10-2 and 24-2 Visual Field Tests for Detecting Central Visual Field Abnormalities in Glaucoma. *Am J Ophthalmol* 2018. doi:[10.1016/j.ajo.2018.08.010](https://doi.org/10.1016/j.ajo.2018.08.010) PMID 30099037
- Yohannan J, Wang J, Brown J, et al. Evidence-based Criteria for Assessment of Visual Field Reliability. *Ophthalmology* 2017;124(11):1612-1620. doi:[10.1016/j.ophtha.2017.04.035](https://doi.org/10.1016/j.ophtha.2017.04.035) PMID 28676280
- Zalewski S, Skarżyński K. The Photometric Testing of High-Resolution Digital Cameras from Smartphones-A Pilot Study. *Sensors (Basel)* 2024;24(21):6936. doi:[10.3390/s24216936](https://doi.org/10.3390/s24216936) PMID 39517833

Further reading, collected but not cited above:

- Burr JM, Mowatt G, Hernández R, et al. The clinical effectiveness and cost-effectiveness of screening for open angle glaucoma: a systematic review and economic evaluation. *Health Technol Assess* 2007;11(41):iii-iv, ix-x, 1-190. doi:[10.3310/hta11410](https://doi.org/10.3310/hta11410) PMID 17927922
- Ding J, Tecson IC, Ang BCH, et al. The performance of iPad-based noise-field perimeter versus Humphrey Field Analyser in detecting glaucomatous visual field loss. *Eye (Lond)* 2022;36(4):800-811. doi:[10.1038/s41433-021-01541-x](https://doi.org/10.1038/s41433-021-01541-x) PMID 33879855
- Garway-Heath DF, Poinoosawmy D, Fitzke FW, Hitchings RA. Mapping the visual field to the optic disc in normal tension glaucoma eyes. *Ophthalmology* 2000;107(10):1809-1815. doi:[10.1016/s0161-6420(00)00284-0](https://doi.org/10.1016/s0161-6420(00)00284-0) PMID 11013178
- George R, Ve RS, Vijaya L. Glaucoma in India: estimated burden of disease. *J Glaucoma* 2010;19(6):391-397. doi:[10.1097/ijg.0b013e3181c4ac5b](https://doi.org/10.1097/ijg.0b013e3181c4ac5b) PMID 20711029
- Harris PA, Johnson CA, Chen Y, et al. Evaluation of the Melbourne Rapid Fields Test Procedure. *Optom Vis Sci* 2022;99(4):372-382. doi:[10.1097/opx.0000000000001889](https://doi.org/10.1097/opx.0000000000001889) PMID 35383736
- Heijl A, Patella VM, Chong LX, et al. A New SITA Perimetric Threshold Testing Algorithm: Construction and a Multicenter Clinical Study. *Am J Ophthalmol* 2019;198:154-165. doi:[10.1016/j.ajo.2018.10.010](https://doi.org/10.1016/j.ajo.2018.10.010) PMID 30336129
- Hood DC, Kardon RH. A framework for comparing structural and functional measures of glaucomatous damage. *Prog Retin Eye Res* 2007;26(6):688-710. doi:[10.1016/j.preteyeres.2007.08.001](https://doi.org/10.1016/j.preteyeres.2007.08.001) PMID 17889587
- Katz J, Sommer A. Screening for glaucomatous visual field loss. The effect of patient reliability. *Ophthalmology* 1990;97(8):1032-1037. doi:[10.1016/s0161-6420(90)32467-3](https://doi.org/10.1016/s0161-6420(90)32467-3) PMID 2402414
- Katz J, Sommer A. Reliability indexes of automated perimetric tests. *Arch Ophthalmol* 1988;106(9):1252-1254. doi:[10.1001/archopht.1988.01060140412043](https://doi.org/10.1001/archopht.1988.01060140412043) PMID 3046588
- Kerr NM, Chew SS, Eady EK, et al. Diagnostic accuracy of confrontation visual field tests. *Neurology* 2010;74(15):1184-1190. doi:[10.1212/wnl.0b013e3181d90017](https://doi.org/10.1212/wnl.0b013e3181d90017) PMID 20385890
- Kumar H, Thulasidas M. Comparison of Perimetric Outcomes from Melbourne Rapid Fields Tablet Perimeter Software and Humphrey Field Analyzer in Glaucoma Patients. *J Ophthalmol* 2020;2020:8384509. doi:[10.1155/2020/8384509](https://doi.org/10.1155/2020/8384509) PMID 32908686
- Nasim P. Readiness of the tabletop screen-based perimetry tests for screening and monitoring glaucoma. *Clin Exp Optom* 2026;:1-14. doi:[10.1080/08164622.2026.2691058](https://doi.org/10.1080/08164622.2026.2691058) PMID 42392837
- Oetjen S, Ziefle M. A visual ergonomic evaluation of different screen types and screen technologies with respect to discrimination performance. *Appl Ergon* 2009;40(1):69-81. doi:[10.1016/j.apergo.2008.01.008](https://doi.org/10.1016/j.apergo.2008.01.008) PMID 18329628
- Olsen AS, la Cour M, Damato B, Kolko M. Detection of visual field defects by opticians - with Damato Multifixation Campimetry Online. *Acta Ophthalmol* 2019;97(6):577-582. doi:[10.1111/aos.14005](https://doi.org/10.1111/aos.14005) PMID 30593721
- Ong EL, Zheng Y, Aung T, et al. Performance of the Moorfields motion displacement test for identifying eyes with glaucoma. *Ophthalmology* 2014;121(1):88-92. doi:[10.1016/j.ophtha.2013.08.036](https://doi.org/10.1016/j.ophtha.2013.08.036) PMID 24139154
- Rowe FJ, Sueke H, Gawley SD. Comparison of Damato campimetry and Humphrey automated perimetry results in a clinical population. *Br J Ophthalmol* 2010;94(6):757-762. doi:[10.1136/bjo.2009.161240](https://doi.org/10.1136/bjo.2009.161240) PMID 20447958
- Tagoh S, Kyei S, Quainoo R, et al. Comparison of Anxiety Levels in Glaucoma Patients Undergoing Standard Automated Perimetry and Online Circular Contrast Perimetry. *J Glaucoma* 2027;36(1):32-38. doi:[10.1097/ijg.0000000000002786](https://doi.org/10.1097/ijg.0000000000002786) PMID 42842808
- Tielsch JM, Katz J, Singh K, et al. A population-based evaluation of glaucoma screening: the Baltimore Eye Survey. *Am J Epidemiol* 1991;134(10):1102-1110. doi:[10.1093/oxfordjournals.aje.a116013](https://doi.org/10.1093/oxfordjournals.aje.a116013) PMID 1746520

Software and standards:

- International Perimetric Society, now Imaging and Perimetry Society. Perimetric Standards and Glossary (1978); First
  Codicil (1990); Standards and Guidelines (2010). <https://www.perimetry.org/publications/>
- Open Perimetry Interface 3.1.1. <https://github.com/turpinandrew/OPI>
- MEDTEG (GPLv3). <https://github.com/petejonze/MEDTEG>
- opiApp. <https://github.com/imarinfr/opiApp>; perimetry-custom-grids.
  <https://github.com/lxchong/perimetry-custom-grids>
- OpenPerimetry. <https://github.com/openperimetry/openperimetry>; OVFX.
  <https://github.com/openperimetry/ovfx-spec>
- PyVisualFields 2.0.9. <https://github.com/mohaEs/PyVisualField>
- Specvis Desktop (GPLv3: ideas may be cited, code must not be copied here).
  <https://github.com/piotrdzwiniel/Specvis-Desktop>
