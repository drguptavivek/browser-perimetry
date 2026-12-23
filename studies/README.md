# Test development tracker

What we have tried, what each version of the test achieved, what worked, what did not, and which assumptions turned out
to be wrong. Read this before proposing a change, so that nothing is assessed twice.

**No figure here comes from a patient tested with this software.** They are computer simulations. The best of them use
real Humphrey fields with invented patient behaviour. They compare versions; they do not give clinical accuracy.

| Look here for | File |
|---|---|
| Results of one protocol version | `real-fields/results/protocol-<version>.md` |
| Changes tried on 1.6.0 | [`real-fields/results/simulation.md`](real-fields/results/simulation.md) |
| Real data against our assumptions | [`real-fields/results/data.md`](real-fields/results/data.md) |
| Method, data sources, how to repeat | [`real-fields/README.md`](real-fields/README.md) |
| The approved rules and their decision log | [`docs/protocol.md`](../docs/protocol.md) section 8 |
| Published evidence and references | [`docs/scientific-basis.md`](../docs/scientific-basis.md) |

## 1. Versions: what changed and what happened

Every version was run again on 2026-12-23 on the same 91 normal and 30 glaucoma eyes with the same simulated patients.
"Referred" is RED or AMBER. "Missed" is GREEN in the 18 glaucoma eyes with mean deviation of -2 dB or worse. All values
are %. "Direct" and "aligned" are two ways to convert Humphrey dB to contrast on our screen; the truth is unknown and
may lie between them.

| Version | Main change | Normal referred, direct | Normal referred, aligned | Normal RETEST, direct | Missed, direct | Missed, aligned | Tired normal: referred | Tired normal: RETEST | Minutes per eye |
|---|---|---|---|---|---|---|---|---|---|
| [1.0.0](real-fields/results/protocol-1.0.0.md) | First engine | 19.4 | 42.4 | 17.5 | 15.0 | 1.5 | 84.5 | 3.6 | 2.8 |
| [1.0.0 + three misses](real-fields/results/protocol-1.0.0-three-misses.md) (test only) | Three misses needed at maximum brightness | 1.7 | 8.7 | 24.7 | 25.0 | 9.3 | 52.8 | 13.3 | 2.8 |
| [1.1.0](real-fields/results/protocol-1.1.0.md) | The same, and blanks 8 to 15 % | 1.6 | 8.6 | 18.8 | 26.0 | 9.6 | 59.4 | 9.3 | 3.1 |
| [1.2.0](real-fields/results/protocol-1.2.0.md) | Gross check after a failed demonstration | 1.6 | 8.6 | 18.8 | 26.0 | 9.6 | 59.4 | 9.3 | 3.1 |
| [1.3.0](real-fields/results/protocol-1.3.0.md) | Stricter false-negative rules | 1.4 | 8.2 | 19.1 | 26.0 | 10.1 | 40.2 | 35.6 | 3.4 |
| [1.4.0](real-fields/results/protocol-1.4.0.md) | Central points and central AMBER rule | 1.4 | 8.3 | 19.1 | 25.7 | 10.1 | 40.4 | 35.6 | 3.4 |
| [1.4.0, hill 1.1.0](real-fields/results/protocol-1.4.0-hill-1.1.0.md) | Gentler hill of vision | 1.9 | 9.0 | 19.1 | 22.8 | 10.2 | 40.8 | 35.5 | 3.4 |
| [1.5.0](real-fields/results/protocol-1.5.0.md) | False-positive failure means RETEST | 1.9 | 7.7 | 18.3 | 23.8 | 10.7 | 42.0 | 32.1 | 3.3 |
| [1.6.0](real-fields/results/protocol-1.6.0.md) (current) | Darker background, new anchor and demonstration | 2.0 | 4.1 | 18.6 | 23.5 | 18.6 | 43.3 | 37.2 | 3.5 |

What the table says:

- **One rule did most of the work.** Three misses, instead of two, at points already at maximum brightness took false
  referral from 19 % to 2 %. Its price was more missed loss (15 % to 25 %). It entered with 1.1.0, but the decision log
  recorded only the change in blanks.
- **1.6.0 bought specificity with sensitivity under the aligned conversion**: false referral 7.7 % to 4.1 %, missed loss
  10.7 % to 18.6 %. Under the direct conversion neither changed.
- **RETEST in normal eyes has stayed near 18 % since the start.** No released change reduced it.
- **Tired patients remain the largest source of false alarms.** The 1.3.0 rules moved about 19 points from referral to
  RETEST. They did not make tired patients testable.
- The table cannot show the value of the gross check, random-press protection, screen geometry or the central points.
  These eyes and patients do not exercise them; see the invented fields in `docs/simulation-report.md`.

## 2. Changes tried on 1.6.0, none adopted

Rule fixed before the first run: accept only if false referral rises by at most 1 point **and** missed loss (all 30
glaucoma eyes) or RETEST falls by at least 3 points.

| Change | Typical patient, direct | Typical patient, aligned | Verdict |
|---|---|---|---|
| Fixation loss reported as a warning, not RETEST | RETEST 18.6 to 8.9; missed +5.8 | RETEST 17.3 to 7.5; missed +4.8 | **Passes.** Releasing the retests also releases some eyes with loss as GREEN |
| Regional normal values from the 91 normal eyes | Referral +1.0, missed -3.5 | Referral +2.9, missed -5.9 | Passes in one conversion only. Needs normal data from our own screen |
| Four-point anchor in place of the fovea | Referral +2.4, missed -3.1 | Referral +1.3, missed -0.7 | Fails; adds about 20 s |
| Fainter lowest level for the anchor | Referral +1.3, missed -2.3 | No useful change | Fails, unless foveas are much sharper than assumed |
| Four points only when the fovea reaches the floor | No useful change | No useful change | Fails |
| Blind spot confirmed by repeated misses | No useful change | No useful change | Fails |
| Rechecks spread through the test | No useful change | No useful change | Fails the rule, but cuts false referral of tired normal eyes by 4.8 points |
| Blind spot confirmed, warning and spread rechecks | RETEST to 8.5; missed +6.4 | RETEST to 9.1; missed +4.8 | Passes, but no better than the warning alone |
| The same with the four-point anchor | Referral +2.2; RETEST to 8.0 | Referral +0.9; RETEST to 8.0 | Passes in one conversion only |
| The same with regional normal values as well | Referral +6.6 | Referral +6.5 | Fails: too many false referrals |
| Warning and spread rechecks together | RETEST to 8.8; missed +5.8 | RETEST to 8.1; missed +4.6 | Passes, but was chosen after seeing the results |

Two faults found on the way, **not fixed**:

1. **Clear glaucoma can end as RETEST before the test starts.** In the four eyes with mean deviation of -6 dB or worse,
   25 % (direct) to 40 % (aligned) of runs failed the demonstration, because practice spots can fall in blind areas. The
   gross check then found no pattern severe enough for RED.
2. **The repository simulator overstates the anchor.** When the simulated eye drifts, the central spot is judged with the
   threshold of a point about 4 degrees away. The typical patient's anchor comes out 2.1 dB too high (0.3 dB in the ideal
   patient). `docs/simulation-report.md` carries this error. The runs in this folder do not.

## 3. Assumptions that did not hold

| We assumed | What we found | Source | State |
|---|---|---|---|
| The hill of vision falls 0.06 log/deg | About half that; outer spots ran out of brightness | Heijl 1987 | Corrected in hill 1.1.0 |
| The hill is round and our values fit everywhere | Relative to the four central points, normal eyes are about 2 to 4 dB better than the model in the lower and outer field. The margin there is larger than intended, so early loss is easier to miss | 91 SUNY eyes; Heijl 1987 agrees in direction | Open |
| One foveal measurement can set the level for the whole field | It predicts the field about three times less precisely than ten near-centre points (SD between eyes 1.44 against 0.46 dB) | Marín-Franch 2018 | Open. Four points did not pass our rule |
| The screen can show any normal foveal threshold | The published normal fovea is fainter than our lowest contrast | Heijl 1987 | Open; watch in the pilot |
| Patients respond equally consistently at all sensitivities | Responses vary far more where sensitivity is low | Henson 2000; confirmed in 30 glaucoma eyes | Used here; repository simulator not changed |
| A three-point nasal step is nearly always RED | 91 % with our simulated patients, 62 to 63 % with published variability; most others are AMBER | Rerun in `docs/scientific-basis.md` section 5 | Known limit |
| Many fixation losses mean an unreliable field | Often an artefact of the check, with little effect on the result | Sanabria 1991; Yohannan 2017 | Warning instead of RETEST awaits a decision |
| False negatives mean inattention | They also rise with disease | Bengtsson & Heijl 2000 | Partly handled: an absolute cluster can still be RED |
| The 1.3.0 rules halve false RED in tired normal eyes | True with invented fields (26 to 12 %). With real fields RED barely moved (16.3 to 14.8 %); the gain was in AMBER | This tracker | Decision log keeps the original figure |
| "Absolute" loss means a blind point | It means not seen at about 12 dB | Contrast conversion, `docs/scientific-basis.md` section 4 | Wording explained there |
| Price or the maker's data sheet shows whether a screen is good enough | Neither does; contrast can shift strongly with viewing angle | Ghodrati 2015; Hatanaka 2009 | Phone check proposed |
| A phone can serve as a light meter | Error of about 17 % or more | Zalewski & Skarżyński 2024 | Phone to compare patterns only, not to measure light |
| A sound method gives a useful test | A tablet test close to ours found 35 % of moderate or worse glaucoma at 90 % specificity in South India | Richardson 2023 | The reason for the accuracy study |

What held: threshold-related suprathreshold testing is an accepted screening method (IPS 1990, 2010); age changes the
level of the hill much more than its shape (Marín-Franch 2018); the 1.5 s response window is long enough for visible
spots (12 people, McKendrick 2014).

## 4. What the evidence still lacks

1. Any patient tested on this software against a Humphrey field. No sensitivity or specificity is known.
2. Normal values on our screens, by age, including foveal thresholds.
3. Light output of any target monitor, and which dB conversion is right. The two conversions change the results as much
   as most rule changes do.
4. How often real patients lose fixation, press by mistake or tire. Every such rate here is our assumption: the benefit
   of the fixation-loss change depends on an invented 10 % rate, and the tired patient on an invented 25 % lapse rate.
5. Repeatability in the same eye.
6. Advanced loss: only four eyes here are at -6 dB or worse.
7. Rest breaks, lid recheck and taught practice. They were not simulated, because the result would only repeat whatever
   effect we assumed.

`docs/validation-plan.md` stages A to F are designed to fill these gaps.

## 5. Other assessments already made

| Assessment | Result | Where |
|---|---|---|
| Invented fields by simulated patients, every release from 1.4.0 | Regression check for each rule change | `docs/simulation-report.md`, and its copy in each version file |
| Published evidence for each design choice | Method sound; exact limits unproven | `docs/scientific-basis.md` sections 3 to 5 |
| Ordinary screens, calibration without a meter | A phone comparing patterns first, the eye as fallback | `docs/scientific-basis.md` section 4 |
| Other tests and open-source projects | Comparison and licences | `docs/scientific-basis.md` section 6 |
| Ideas in those projects worth considering | OpenPerimetry: resume an interrupted test, blind-spot distance check. perimetry-custom-grids: technician deletes the last responses after a known false press; more blanks in the first minute. MEDTEG: extra points beside a missed one. OVFX: exchange format | Not adopted, not simulated |
| Opinions from other AI models (Codex, Gemini, Claude) on improvements | Ideas only, not evidence. Usable ones are listed for trial | `docs/validation-plan.md`, stage C |
| Code audits | Software faults, not test performance | `docs/glm_adit.md`, `Astra-audit.md` |

## 6. Decisions waiting for the clinical owner

1. Fixation loss as a warning instead of RETEST.
2. How clear glaucoma that fails the demonstration should be handled.
3. Whether to correct the simulator (anchor and variability) and regenerate `docs/simulation-report.md`.
4. Regional normal values: wait for our own normal data, or adopt provisionally.

## 7. Adding a version or a study

- **New protocol version:** commit it, add an entry to [`real-fields/versions.ts`](real-fields/versions.ts), run the study,
  and add a row to section 1.
- **New candidate change:** write the acceptance rule first, add the change to `VARIANTS` in
  [`real-fields/simulate.ts`](real-fields/simulate.ts), run, and add a row to section 2, including when it fails.
- **New study:** give it its own folder with a README, code and results. Commit no upstream data, PDFs or spreadsheets;
  link them with a commit or DOI and a checksum.
