# Prior art

This tool's design choices are adaptations of long-established clinical perimetry technique, not novel
psychophysical methods. This document names the specific prior art each design choice draws on, and —
separately, and just as deliberately — the techniques from that same literature that were **not**
carried over.

`docs/scientific-basis.md` assesses how strong the evidence is, compares other implementations, and lists the
references with DOI and PMID.

Citations below are given as author, year, and journal/venue, per the level of detail that can be
stated with confidence from general knowledge of the perimetry literature. Where a source's exact
volume, issue, or page range cannot be verified here, it is omitted rather than invented; where even the
general citation is uncertain (the Bjerrum reference), that uncertainty is stated explicitly rather than
papered over.

## What was adapted, and from where

### Suprathreshold, age-corrected screening levels (protocol §5.1–5.2)

Full-threshold static perimetry (measuring the exact sensitivity at every point) is slow; screening
strategies instead present each point once at a contrast expected to be comfortably visible for a
*normal* eye at that age and eccentricity, and treat a miss as the signal worth following up. This
"threshold-related" or "two-zone" (later "three-zone", adding a borderline category) suprathreshold
design, using an age-corrected expected-normal sensitivity as the baseline that the fixed suprathreshold
offset is measured from, is the strategy family used by Humphrey Field Analyzer screening tests and
traces to the foundational work on age-related normal variation and the natural history of early
glaucomatous field loss by:

- **Armaly MF (1969).** *Ocular pressure and visual fields: a ten-year follow-up study.* Archives of
  Ophthalmology. Established that visual field defects can be demonstrated well before they are obvious
  on kinetic perimetry, and characterised the early paracentral and arcuate pattern of glaucomatous loss
  that this protocol's cluster rule (§5.8) is designed to catch.
- **Drance SM**, in a series of studies through the 1960s–70s on early glaucomatous field defects (the
  nasal step, paracentral scotomas, and their relationship to disc appearance) that, together with
  Armaly's work, is conventionally credited as the basis for age-corrected suprathreshold screening
  strategies in commercial perimeters. (Specific paper titles are not repeated here with confidence
  beyond this general attribution.)

This protocol's implementation is a single-zone version of that family: one presentation per point at
`log C_f + 0.25 + slope(age)·e + 0.6` (§5.1–5.2, clamped to the panel range), no borderline/three-zone re-test-at-intermediate-contrast step — see
[Deliberately not implemented](#features-deliberately-not-implemented).

### Blind-spot fixation monitoring (protocol §5.4, §5.6)

Presenting a supra-maximal stimulus at the mapped physiological blind spot and treating any response as
a fixation loss — used here both to locate the blind spot once per eye and then continuously through
the main test — is the method introduced for automated static perimetry by:

- **Heijl A, Krakau CE (1975).** *An automatic static perimeter, design and pilot study.* Acta
  Ophthalmologica. Describes the blind-spot monitoring technique later adopted, essentially unchanged,
  by the Humphrey Field Analyzer as its default fixation-loss check (the "Heijl-Krakau method").

### Catch trials and reliability indices (protocol §5.10)

False-positive (blank) and false-negative (re-presentation at raised contrast of an already-seen point)
catch trials, combined with the fixation-loss rate, into a small set of numeric reliability indices used
to flag a test as untrustworthy, is the reliability-index model formalised for automated perimetry by:

- **Heijl A, Lindgren G, Olsson J (c. 1987).** Reliability parameters in computerised perimetry.
  Proceedings of the International Perimetric Society (published in the Documenta Ophthalmologica
  Proceedings Series). Establishes false-positive, false-negative and fixation-loss rates as the
  standard reliability triad for automated static perimeters.
- **Katz J, Sommer A (1988).** *Reliability indices of automated perimetric tests.* Archives of
  Ophthalmology. An independent, widely cited analysis of the same three indices and the behaviour of
  false-negative rate as a confound with genuine field loss — directly relevant to why this protocol
  gives false negatives the widest tolerance of the three (§5.10's table).

### Tangent-screen / Bjerrum psychophysics (protocol §5.8, geometry §1.2)

The idea of mapping a scotoma on a flat surface at a fixed viewing distance, using the visual angle from
fixation rather than physical distance on the surface, and the specific arcuate ("Bjerrum") scotoma
pattern this protocol's cluster and tier rules are built to detect, originate with tangent-screen
perimetry:

- **Bjerrum J (1889).** Original description of the tangent screen and the arcuate scotoma that bears
  his name, reported to the Danish Ophthalmological Society. The primary report is in 19th-century
  Danish ophthalmological literature that has not been independently verified for this document; the
  attribution is standard in glaucoma teaching (via secondary historical sources such as Duke-Elder's
  *System of Ophthalmology*) but is flagged here rather than given a fabricated full citation.

This protocol's flat-panel, `d·tan(θ)`-per-axis geometry (§1.2) is the direct digital descendant of a
tangent screen: a flat surface at a fixed distance, angle read off directly rather than corrected to a
spherical bowl (contrast with Goldmann's projection perimeter, below, which used a spherical bowl
specifically to avoid the tangent screen's off-axis distortion — this protocol accepts that same
distortion in exchange for using an ordinary flat display).

### Goldmann size III stimulus

The 0.43° stimulus diameter (`protocol.json.stimulus_diameter_deg`) is the modern digital-perimeter
convention descending from:

- **Goldmann H (1945).** Description of the projection perimeter and its standardised stimulus-size
  series (sizes 0 through V, each four times the area and twice the diameter of the last). "Size III" (4 mm² at the Goldmann
  bowl's standard distance, ≈0.43° of visual angle) became, and remains, the conventional stimulus size
  for both Goldmann kinetic and Humphrey/Octopus static automated perimetry; this protocol keeps that
  angular size constant at every eccentricity rather than scaling it (see
  [Deliberately not implemented](#features-deliberately-not-implemented)).

### Weber contrast

Expressing stimulus intensity as `C = ΔL / L_bg` rather than absolute luminance or Michelson contrast
(the latter conventional for periodic gratings, not a small increment on a uniform field) follows
Weber's law as formalised for vision science by Weber EH (1834) and Fechner GT (1860); it is the
contrast definition used throughout clinical increment-threshold perimetry, Goldmann and Humphrey/Octopus
included.

### Classic up/down staircase (protocol §5.3)

The foveal anchor's 1-down/1-up staircase (descend after every "seen" response, ascend after every "missed"
one) is the classical adaptive psychophysical method of:

- **Cornsweet TN (1962).** *The staircase-method in psychophysics.* American Journal of Psychology.

The coarse 0.3 log descent followed by fine 0.15 log steps is a standard refinement. Since protocol 1.6.0 the
estimate is not the mean of the reversals but the midpoint between the dimmest level seen twice and the brightest
level missed twice, after two warm-up presentations (§5.3); that stopping rule is our own.

### Garway-Heath structure-function map (`src/lib/config/sector_map.json`, `concordance.ts`)

The correspondence between six optic-disc sectors and regions of the 24-2 visual field — used here only
for the `priority` structure-function concordance flag, never for scoring — is adapted from:

- **Garway-Heath DF, Poinoosawmy D, Fitzke FW, Hitchings RA (2000).** *Mapping the visual field to the
  optic disc in normal tension glaucoma eyes.* Ophthalmology.

`sector_map.json` states in its own `note` field that it is a coarse, rule-based approximation of that
map (temporal/central, nasal/direct, superotemporal-and-inferotemporal/arcuate,
superonasal-and-inferonasal/peripheral-nasal-field), not a per-patient or per-site validated
correspondence, and should be checked against local OCT/disc-photo correlation before being used for
anything beyond the soft priority flag it currently drives.

### Visual-field phenomenology used for the simulation fixtures (`src/lib/psychophysics/fixtures/fields.ts`)

The synthetic fields the harness runs against are caricatures of published defect families, not copies of any
product's normative data:

- Kim H, Moon S, Lee J, et al. Fuzzy clustering of 24-2 visual field patterns can detect glaucoma progression.
  *PLOS ONE* 2024;19(9):e0309011. Archetypal analysis of 132,938 24-2 fields yields 16 archetypes: normal, four
  superior and four inferior hemifield defects (including a superior altitudinal pattern), double arcuate,
  temporal wedge, ring scotoma, total loss, central scotoma, temporal hemianopsia and superior depression
  (ptosis). The fixtures `arcuate`, `inferior_arcuate`, `nasal_step`, `altitudinal_superior`, `double_arcuate`,
  `temporal_wedge`, `ring_scotoma`, `total_loss`, `central_scotoma`, `hemianopia` and
  `superior_depression_ptosis` map onto these families.
- Wang M, Shen LQ, Pasquale LR, et al. Artificial intelligence classification of central visual field patterns
  in glaucoma. *Ophthalmology* 2020;127(6):731-738. Seventeen 10-2 archetypes; superonasal, inferonasal and
  extended inferonasal central loss were the strongest predictors of central worsening, and four of five
  diffuse-loss patterns spared the less vulnerable inferotemporal macular zone. The fixtures `paracentral_mvz`,
  `superonasal_central` and `inferonasal_central` approximate these on the 24-2 grid (which samples the central
  10 deg at only 12 points).
- Hood DC, Raza AS, de Moraes CG, Liebmann JM, Ritch R. Glaucomatous damage of the macula. *Progress in Retinal
  and Eye Research* 2013;32:1-21. The macular vulnerability zone: the inferotemporal disc projects to a superior
  paracentral field region close to fixation.

The observer personas (`simulation/personas.ts`) are likewise caricatures: fixation instability and searching
saccades, trigger-happy pressing, fatigue with rising lapses, slow reaction times, media opacity, inattention,
non-response and random pressing. They are meant to stress the reliability and tier rules, not to reproduce any
measured population.

### The central 10 degrees and tablet perimetry (central supplement, `grid_24-2.json: central_supplement`)

- Hood DC, Raza AS, de Moraes CG, Liebmann JM, Ritch R. Glaucomatous damage of the macula. *Prog Retin Eye Res*
  2013;32:1-21. The 24-2 grid's 6-degree spacing samples the macula poorly; the inferotemporal macula (which
  projects to the superior nasal field) is the most vulnerable zone.
- Traynis I, De Moraes CG, Raza AS, Liebmann JM, Ritch R, Hood DC. Prevalence and nature of early glaucomatous
  defects in the central 10 degrees of the visual field. *JAMA Ophthalmol* 2014;132(3):291-297. Central
  defects on 10-2 in eyes whose 24-2 looked normal; a single depressed central point can be significant.
- The Humphrey 24-2C pattern (Carl Zeiss Meditec, HFA3) adds ten points inside the central 10 degrees to the
  24-2. The *concept* of supplementing the 24-2 centrally is public prior art through the 10-2 pattern; the
  specific 24-2C coordinates are the manufacturer's selection and are **not** copied here. Our supplement is
  our own selection of ten points, five per hemifield, weighted to the superior and inferior nasal
  paracentral region, and is stored in config so it can be revised.
- Vingrys AJ, Healey JK, Liew S, et al. Validation of a tablet as a tangent perimeter. *Transl Vis Sci Technol*
  2016;5(4):3, and Kong YXG, He M, Crowston JG, Vingrys AJ. A comparison of perimetric results from a tablet
  perimeter and Humphrey Field Analyzer in glaucoma patients. *Transl Vis Sci Technol* 2016;5(6):2. The
  Melbourne Rapid Fields tablet perimeter demonstrates that consumer displays at a fixed working distance can
  produce fields comparable to the HFA 24-2; our tool differs in being a fixed vision-centre installation
  with a device check, a suprathreshold screening strategy and a triage tier rather than thresholds.

## Features deliberately NOT implemented

These are conscious scope exclusions, not omissions — each has a specific, checkable reason it stays out
of this codebase, tied to what the source actually does:

- **No moving fixation target.** The fixation target is a single fixed on-screen position for the whole
  test (`protocol.json.fixation_target`; there is no camera, eye-tracker, or gaze-contingent
  repositioning code anywhere in this repository). Some perimeters offer a moving or gaze-tracked
  fixation target to actively correct for drift; this tool instead relies entirely on the passive
  blind-spot method (above) to *detect* fixation loss after the fact, never to *correct* it in real
  time.
- **No flicker, ring, or contrast-pattern stimuli.** Every stimulus is a single static disc at one Weber
  contrast for a fixed duration (`Trial.contrast: number | null`, a scalar; `PresentationKind` has no
  flicker, temporal-modulation, ring, or grating-pattern variant anywhere in `types.ts`). Frequency-
  doubling (FDT-style flicker), Octopus-style ring stimuli, and contrast-pattern (grating) perimetry are
  all out of scope.
- **No eccentricity-scaled stimulus size.** `angularDiameterPx()` (`geometry.ts`) computes the same
  0.43° angular diameter regardless of eccentricity (`geometry.test.ts`, "renders the stimulus at a
  constant pixel size at all eccentricities"). Some kinetic and a few static strategies scale stimulus
  size with eccentricity to compensate for cortical magnification and peripheral spatial summation; this
  protocol does not, so a peripheral miss reflects contrast sensitivity at a fixed retinal-image size,
  not a size-compensated equivalent.
- **No Bayesian or ZEST-style thresholding.** The only adaptive algorithm anywhere in this codebase is
  the classical up/down staircase for the single foveal anchor point (`staircase.ts`, above); the other
  53 points are never adaptively thresholded at all, only screened suprathreshold once (with the
  bounded pass-2 re-test of §5.5/§5.7). There is no maximum-likelihood or Bayesian posterior update
  (SITA-style), no ZEST (Zippy Estimation by Sequential Testing) implementation, and no per-point
  threshold estimate is ever produced or stored — `PointResult.classification` is a three-way category
  (`normal`/`relative`/`absolute`), not a dB value.
