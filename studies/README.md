# Test development tracker

What we have tried, what each version of the test achieved, what worked, what did not, and which assumptions turned out
to be wrong. Read this before proposing a change, so that nothing is assessed twice. The short version is
[`LESSONS.md`](LESSONS.md).

**No figure here comes from a patient tested with this software.** They are computer simulations. The best of them use
real Humphrey fields with invented patient behaviour. They compare versions; they do not give clinical accuracy.

| Look here for | File |
|---|---|
| Results of one protocol version | `real-fields/results/protocol-<version>.md` |
| Changes tried on 1.6.0 | [`real-fields/results/simulation.md`](real-fields/results/simulation.md) |
| Real data against our assumptions | [`real-fields/results/data.md`](real-fields/results/data.md) |
| How much results depend on our assumptions | [`real-fields/results/assumptions.md`](real-fields/results/assumptions.md) |
| What loss the test can and cannot find | [`real-fields/results/limits.md`](real-fields/results/limits.md) |
| Trade-offs between protocol rules | [`real-fields/results/trade-offs.md`](real-fields/results/trade-offs.md) |
| Council proposals, tested | [`real-fields/results/proposals.md`](real-fields/results/proposals.md) |
| Other numbers of points | [`real-fields/results/points.md`](real-fields/results/points.md) |
| Fewer false referrals in tired patients; quick part, then detail | [`real-fields/results/tired.md`](real-fields/results/tired.md) |
| Method, data sources, how to repeat | [`real-fields/README.md`](real-fields/README.md) |
| The approved rules and their decision log | [`docs/protocol.md`](../docs/protocol.md) section 8 |
| Published evidence and references | [`docs/scientific-basis.md`](../docs/scientific-basis.md) |

## 1. Versions: what changed and what happened

Every version was run again on 2026-12-23 or 24 on the same 91 normal and 30 glaucoma eyes with the same simulated patients.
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
| [1.6.0](real-fields/results/protocol-1.6.0.md) | Darker background, new anchor and demonstration | 2.0 | 4.1 | 18.6 | 23.5 | 18.6 | 43.3 | 37.2 | 3.5 |
| [1.7.0](real-fields/results/protocol-1.7.0.md) | Second practice attempt at the four central points | 2.0 | 4.1 | 18.6 | 23.3 | 18.9 | 43.2 | 37.3 | 3.5 |
| [1.8.0](real-fields/results/protocol-1.8.0.md) | 62 points: ten extra central, two beside the blind spot dropped | 1.6 | 4.1 | 16.7 | 23.8 | 17.2 | 48.8 | 38.6 | 3.7 |
| [1.9.0](real-fields/results/protocol-1.9.0.md) | RED at 7 defective or 3 absolute points, not 6 or 2 | 1.7 | 4.2 | 16.7 | 23.8 | 17.2 | 48.8 | 38.6 | 3.7 |
| [1.10.0](real-fields/results/protocol-1.10.0.md) | Two connected absolute points are RED as well | 1.7 | 4.1 | 16.7 | 23.8 | 17.2 | 48.8 | 38.6 | 3.7 |
| [1.11.0](real-fields/results/protocol-1.11.0.md) (current) | Fixation losses and three pauses are warnings, not RETEST | 1.6 | 4.0 | 6.6 | 26.7 | 19.1 | 48.3 | 37.8 | 3.7 |

What the table says:

- **One rule did most of the work.** Three misses, instead of two, at points already at maximum brightness took false
  referral from 19 % to 2 %. Its price was more missed loss (15 % to 25 %). It entered with 1.1.0, but the decision log
  recorded only the change in blanks.
- **1.6.0 bought specificity with sensitivity under the aligned conversion**: false referral 7.7 % to 4.1 %, missed loss
  10.7 % to 18.6 %. Under the direct conversion neither changed.
- **RETEST in normal eyes stayed near 18 % until 1.11.0, which cut it from 17 to 7 %.** The price is missed loss, 2 to 3 points more.
  The gain depends on an invented rate of fixation loss (10 % of checks).
- **Tired patients remain the largest source of false alarms.** The 1.3.0 rules moved about 19 points from referral to
  RETEST. They did not make tired patients testable.
- **1.9.0 changes urgency, not referral.** Tired normal eyes called RED fall from 23.7 to 15.9 %; they become AMBER, so the
  "referred" column stays the same. **1.10.0 gives small deep defects their urgency back** (three-point nasal step called RED:
  89 % in 1.8.0, 74 % in 1.9.0, 89 % now) and leaves tired normal eyes at 16.6 %.
- The table cannot show the value of the gross check, random-press protection, screen geometry or the central points.
  These eyes and patients do not exercise them. Nor can it show the gain from 1.7.0: only four of these eyes have severe
  loss. For that see section 2; for the rest see the invented fields in `docs/simulation-report.md`.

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

### Second round: limits, assumptions and council proposals (2026-12-23)

Here every assumption about patient, eye and screen was varied between limits, and so was every protocol rule. Many limits
are invented, so the spread shows how much we do not know; it is not a confidence interval. The eyes with loss are real: one
eye each of 1,998 patients in routine care at the University of Washington, of whom 614 have early loss (mean deviation -2 to
-6 dB) and 595 moderate or worse (below -6 dB). Their diagnosis is not recorded, and any eye disease can be the cause. The
normal eyes are the same 91 as in section 1. Moderate and advanced loss form
one group. Terms: **referred** is RED or AMBER after a completed test; **failed** is a demonstration in
which both attempts failed. The protocol then gives RETEST, one repeat the same day, and referral if that also fails. **Acted
on** is referred plus failed, so it assumes that the repeat fails too; this overstates it, most of all in normal eyes. Provisional targets, to be set by the clinical owner: normal eyes acted
on in at most 5 %, moderate or worse in at least 80 %.

**What the test can find.** An attentive patient, protocol 1.6.0; 4 % of normal eyes are acted on.

| Loss | Acted on (%) | Expectation |
|---|---|---|
| Mean deviation -6 dB or worse | 95 to 100 | Found |
| Mean deviation -5, -4, -3, -2 dB | 78, 63, 36, 21 | Found often to seldom |
| Built arcuate, half-field, tunnel or island pattern | 100 | Found |
| Three connected points, 20 / 15 / 12 / 8 dB deep | 99 / 79 / 55 / 16 | Deep found; 12 dB about half; 8 dB mostly missed |
| One point, 20 / 12 dB deep | 73 / 23 | Often missed |
| Three points, 12 dB: top two rows / bottom two rows | 71 / 52 | Loss in the lower field is easier to miss |
| Shallow early nasal step | 5 | Missed; no better than chance |
| Even loss over the whole field, 12 / 9 / 6 / 3 dB | 100 / 89 / 37 / 9 | Mild even loss is mostly missed; the test compares with the patient's own centre |

Loss between test points, outside 24 degrees, or deeper than the screen can show cannot be judged here. A GREEN result does
not exclude early glaucoma. Early loss stays a target.

**What decides the errors.**

- **Patient behaviour matters more than depth of loss.** With every difficulty at once, almost no normal eye is GREEN: about
  80 % are RETEST. The 2 % false referral in section 1 holds only for a patient who seldom errs.
- In an otherwise attentive patient, one behaviour at its upper limit raises normal eyes acted on from 4 % to 51 % (tiredness),
  43 % (late presses) or 34 % (clear spots missed). False, over-eager and blind-spot presses and unsteady fixation cause RETEST
  instead (66 to 85 %). Slow but steady responses cost almost nothing.
- **Patients who press where they see nothing** (guessing after three unseen spots, at its upper limit): moderate or worse loss
  acted on falls from 98 to 90 %, and in an otherwise attentive patient referral after a completed test falls from 62 to 53 %.
  The missing eyes become RETEST, not GREEN.
- Constant false presses do more harm: at their upper limit, moderate or worse loss acted on falls from 99 to 61 %.
- **"Moderate or worse, 99 % acted on" is misleading.** About 40 % of these eyes fail the demonstration and never get a field.
  No simulated patient misunderstands the task, so we cannot say how often a normal patient would fail for that reason.

**Changes tested.** Cooperative patients, %. The full list is in `proposals.md`.

| Change | Normal referred | Early referred | Early GREEN | Three points, 12 dB, acted on | Moderate or worse referred | Verdict |
|---|---|---|---|---|---|---|
| Protocol 1.6.0 | 12 | 56 | 31 | 58 | 55 | |
| Second practice attempt at the four central points | 13 | 59 | 31 | 58 | 68 | **Best change, confirmed on new eyes; adopted in 1.7.0.** More eyes with severe loss get a field. Cost: time per eye in moderate or worse loss 3.4 to 4.4 min, tunnel or half field 3.5 to 6.3 min |
| Both attempts in the centre | 12 | 56 | 32 | 59 | 70 | Much the same |
| Three misses, not two, before the brightest spot | 5 | 42 | 43 | 44 | 55 | Fewer false alarms, paid for with early loss |
| Four misses | 3 | 36 | 49 | 33 | 53 | Costs too much early loss |
| Extra misses only at isolated points (council's idea) | 7 | 48 | 38 | 49 | 54 | An intermediate trade; little gain in difficult patients |
| Second attempt in the centre + three misses | 5 | 44 | 44 | 43 | 67 | The practice gain holds; three misses costs more early loss than first thought |
| Centre + three misses + fixation loss as a warning | 5 | 44 | 46 | 43 | 70 | RETEST in normal eyes 15 to 10 |
| Pace from the patient's own speed, fixed or following | No change | No change | - | - | No change | Saves 0.1 to 0.2 min in cooperative patients, adds 0.2 to 0.7 min in difficult ones. This version could cut the response window to 1 s, which the council now advises against. Its version (window never below 1.5 s, shorter gaps only) has not been run |
| Repeat a spot after a press within 250 ms | No useful change | No useful change | - | - | No change | Not useful as built |
| Response window, RED and AMBER counts | Little change | Little change | - | - | No change | These settings hardly matter to who is acted on |

**Why the eyes were changed.** The first run used 18 glaucoma eyes, only four at -6 dB or worse, and patterns made deeper by
calculation. The changes were chosen there. On the clinic eyes, which played no part in that choice, moving the second practice
attempt helped as before (moderate or worse referred 55 to 68 %). Three misses looked cheap at first (early referred 63 to 54 %)
and is not: 56 to 42 %, probably because these eyes have more scattered, shallow loss. The first results are in commit `4db506d`.

Random sets of rules (`trade-offs.md`) only confirm that false alarms, missed early loss and RETEST trade against each other.
None is a candidate: they were chosen and reported on the same eyes.

**How many points?** The owner's rule is that the number of points is not fixed and evidence decides it. Protocol 1.7.0 on the
same eyes, cooperative patients, % (`points.md`):

| Points tested | Normal referred | Normal RETEST | Early referred | Three points, 12 dB, referred | Moderate or worse referred | failed practice | Minutes, normal | Minutes, moderate or worse |
|---|---|---|---|---|---|---|---|---|
| All 54 | 13 | 15 | 58 | 56 | 69 | 29 | 3.9 | 4.5 |
| 52, without the two beside the blind spot | 12 | 14 | 57 | 57 | 68 | 30 | 3.5 | 4.3 |
| **62: the 52 and ten extra central points** | 14 | 14 | 60 | 60 | 68 | 30 | 4.1 | 4.8 |
| 44, without the outer edge | 8 | 19 | 41 | 46 | 67 | 29 | 3.2 | 3.8 |
| 30, every second point, rules scaled down | 8 | 25 | 45 | 32 | 63 | 31 | 2.3 | 2.9 |
| 30, then all 54 unless GREEN | 7 | 6 | 46 | 33 | 68 | 29 | 2.9 | 4.5 |
| All 54, practice passed at 3 of 5 | 13 | 15 | 60 | 56 | 81 | 16 | 3.9 | 5.7 |

- **The two points beside the blind spot are gone (1.8.0).** They never count towards a result. Leaving them out saves about 0.4
  minutes in a normal eye and changes nothing else beyond noise.
- **Ten extra central points are now standard (1.8.0).** Round 20 dB defects placed at random in the central field are referred
  more often: 57 to 76 % when 7° wide, 28 to 37 % when 4° wide. Normal eyes stay the same within noise (13 and 14 %). The real
  fields have no values at the extra points, so these are filled in from their neighbours: the cost in normal eyes is only as good
  as that estimate, and the gain is shown only for built defects. Real eyes: Nishijima 2024 and Jin 2025 for, Wu 2018 and
  Phu 2020 against (`docs/scientific-basis.md`).
- **The price is paid by tired patients.** In section 1, tired normal eyes referred rise from 43 to 49 %, and RED from 17 to 24 %.
  The cause is studied below.
- **Fewer points find moderate or worse loss almost as well, but miss much more early and small loss.** With 30 points the test
  is about 40 % shorter; more normal eyes need a RETEST, because there are fewer checks.
- **Starting with 30 and adding the rest only when needed** keeps the detection of severe loss and saves a minute in normal eyes,
  but still loses early and small defects. Its low RETEST is partly an artefact: the simulation gives a fresh test after a poor
  first stage.
- **Passing the practice at 3 of 5 raises moderate or worse referred by 12 points**, with no change in normal eyes. We cannot
  tell how many patients who do not understand the task would then pass, because no simulated patient misunderstands it.
- Extra points outside the centre cannot be judged with these data.

**Why did tired patients get worse, and can it be cut?** Protocol 1.8.0, `tired.md`. Two causes, and not the one we first named
(clusters: RED from a cluster alone stayed at 3 %):

- The limits "6 defective or 2 absolute points" were kept when ten points were added.
- The test became longer (118 to 150 presentations in the main part), and more points already seen were shown again (10 to 16).
  Defects at the *old* points rose too, from 2.5 to 3.0 per test.

Twelve changes were written down before the run, chosen on half of the eyes and confirmed on the other half. The rule: largest
fall in tired normal eyes referred, with at most 3 points lost by cooperative patients in early loss, moderate or worse loss, or
7° central defects. Values are %, first half / second half.

| Change | Tired normal: RED | Tired normal: referred | Cooperative: early referred | 7° central defect referred | Three points, 12 dB, referred | Minutes, normal eye |
|---|---|---|---|---|---|---|
| Protocol 1.8.0 | 35 / 33 | 57 / 54 | 62 / 60 | 77 / 77 | 62 / 61 | 4.1 / 4.0 |
| Recheck a seen point at 3 missed neighbours, not 2 | 27 / 23 | 51 / 50 | 60 / 58 | 74 / 72 | 58 / 56 | 3.8 / 3.8 |
| RED at 7 defective or 3 absolute points | 26 / 25 | 56 / 54 | 62 / 60 | 77 / 77 | 62 / 61 | 4.1 / 4.0 |
| Both (added later) | 19 / 16 | 51 / 50 | 60 / 58 | 74 / 72 | 58 / 56 | 3.8 / 3.8 |
| **Quick part of 36 points, all 62 after a confirmed loss** | 33 / 29 | 49 / 46 | 58 / 58 | 70 / 69 | 53 / 49 | 3.3 / 3.2 |
| The same with both changes above (added later) | 16 / 13 | 43 / 41 | 56 / 54 | 68 / 66 | 50 / 46 | 3.2 / 3.1 |
| Quick part of 36 points, all 62 after any single miss | 36 / 31 | 57 / 52 | 61 / 61 | 75 / 75 | 61 / 57 | 4.0 / 4.0 |

- The fewer-rechecks change won on the first half. On the second half its benefit held, but 7° defects lost 5 points, more than
  the rule allows. It is a trade, not a free gain.
- **Adopted as protocol 1.9.0: RED at 7 defective or 3 absolute points.** It costs nothing in who is referred, and in moderate or
  worse loss 0 to 1 % of eyes move from RED to AMBER. Found only while releasing it: small deep defects lose urgency. In
  cooperative patients, RED falls from 43 / 40 to 28 / 26 % for 7° central defects, and from 43 / 42 to 35 / 34 % for early loss.
- **Two connected absolute points kept as RED (added later) repairs most of that:** 7° central defects 40 / 39 % RED, tired normal
  eyes still 27 / 26 %. **Adopted as protocol 1.10.0.**
- **Quick part, then detail, works for time and specificity.** About 55 % of cooperative normal eyes stop after 36 points, RETEST
  falls from 13 to 10 %, and moderate or worse loss is still found. It misses more small defects, because every second point
  is left out. Tired patients gain least time: only one in six stops early.
- Going on after any single miss keeps detection but saves no time.
- Patients with every difficulty at once are not helped by any change: about 85 % are RETEST.

**Council of 2026-12-23** (Codex, Gemini and Claude models; opinions, not evidence). They saw the first run, not the clinic
eyes. All three agreed:

1. Move only the second practice attempt to the centre. Codex would put this forward alone first; Gemini and Claude with
   three misses.
2. Use three misses everywhere, not a neighbour rule. The cost in early loss is the clinical owner's decision.
3. **Response speed sets the pace, never the diagnosis.** A quick correct press shows that this point was seen and that the
   patient understands. It does not show a good field: a patient with tunnel vision answers quickly in the centre. Shorten the
   gap between spots as the patient settles; lengthen the response window for slow patients, but never below 1.5 s, because responses
   to spots at or just beyond the limit of vision are slow (95 % within 0.8 s at threshold, 1.2 to 1.4 s beyond it; `data.md`).
4. **Quick then thorough comes after accuracy.** Show all 54 points once, stop if nothing is missed and the checks are clean,
   and spend the extra time on suspects. Do not start with fewer points.

They also found faults in the first run of this study, since corrected: late presses were timed wrongly, cataract was given the
response variability of a damaged eye, and built severe fields were too even.

Still not testable here: whether a comfortable pace or a rest makes a patient perform better, response-time rules (simulated
false presses are as slow as true ones), and a rule that keeps RED when presses cluster in one region.

## 3. Assumptions that did not hold

| We assumed | What we found | Source | State |
|---|---|---|---|
| The hill of vision falls 0.06 log/deg | About half that; outer spots ran out of brightness | Heijl 1987 | Corrected in hill 1.1.0 |
| The hill is round and our values fit everywhere | Relative to the four central points, normal eyes are about 2 to 4 dB better than the model in the lower and outer field. The margin there is larger than intended, so early loss is easier to miss | 91 SUNY eyes; Heijl 1987 agrees in direction | Open |
| One foveal measurement can set the level for the whole field | It predicts the field about three times less precisely than ten near-centre points (SD between eyes 1.44 against 0.46 dB) | Marín-Franch 2018 | Open. Four points did not pass our rule |
| The screen can show any normal foveal threshold | The published normal fovea is fainter than our lowest contrast | Heijl 1987 | Open; watch in the pilot |
| Patients respond equally consistently at all sensitivities | Responses vary far more where sensitivity is low | Henson 2000; confirmed in 30 glaucoma eyes | Used here; repository simulator not changed |
| A three-point nasal step is nearly always RED | 91 % with our simulated patients, 62 to 63 % with published variability; most others are AMBER. With 62 points: 89 % in `docs/simulation-report.md` (74 % in protocol 1.9.0 only) | Rerun in `docs/scientific-basis.md` section 5 | Known limit |
| Many fixation losses mean an unreliable field | Often an artefact of the check, with little effect on the result | Sanabria 1991; Yohannan 2017 | Warning instead of RETEST since protocol 1.11.0 |
| False negatives mean inattention | They also rise with disease | Bengtsson & Heijl 2000 | Partly handled: an absolute cluster can still be RED |
| The 1.3.0 rules halve false RED in tired normal eyes | True with invented fields (26 to 12 %). With real fields RED barely moved (16.3 to 14.8 %); the gain was in AMBER | This tracker | Decision log keeps the original figure |
| "Absolute" loss means a blind point | It means not seen at about 12 dB | Contrast conversion, `docs/scientific-basis.md` section 4 | Wording explained there |
| Price or the maker's data sheet shows whether a screen is good enough | Neither does; contrast can shift strongly with viewing angle | Ghodrati 2015; Hatanaka 2009 | Phone check proposed |
| A phone can serve as a light meter | Error of about 17 % or more | Zalewski & Skarżyński 2024 | Phone to compare patterns only, not to measure light |
| A sound method gives a useful test | A tablet test close to ours found 35 % of moderate or worse glaucoma at 90 % specificity in South India | Richardson 2023 | The reason for the accuracy study |

| The test refers few normal eyes (about 2 %) | Only if the patient seldom errs. With plausible lapses, late presses and tiredness it is 12 % or more | Section 2, second round | Open |
| Eyes with severe loss are found by their field | About 40 % never reach the field test: they fail the practice | Section 2, second round | Partly corrected in 1.7.0 |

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
6. Eyes with a known diagnosis. The 595 with moderate or worse loss come from routine care, so other diseases are included, and
   the hospital is in the United States.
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

1. Decided 2026-12-24: fixation loss is a warning, not a RETEST (protocol 1.11.0; last rows added to `tired.md`).
2. Decided 2026-12-23: the second practice attempt is held at the four central points (protocol 1.7.0). Still open: how to
   handle the 30 % of eyes with moderate or worse loss that fail both attempts.
3. Whether to correct the simulator (anchor and variability) and regenerate `docs/simulation-report.md`.
4. Regional normal values: wait for our own normal data, or adopt provisionally.
5. Three misses instead of two: false referral 12 to 5 %, but early loss referred 56 to 42 % and three-point 12 dB defects
   found 58 to 44 %.
6. Practice passed at 3 of 5 instead of 4: more severe loss gets a field, but the practice becomes a weaker test of
   understanding.
7. Decided 2026-12-23: RED at 7 defective or 3 absolute points (protocol 1.9.0). Two connected absolute
   points stay RED (1.10.0). Still open: fewer rechecks of points already seen.
8. Quick part of 36 points, then all 62 only after a confirmed loss: 0.8 minutes less for a normal eye, more small defects missed.
9. The targets for false referral and detection (5 % and 80 % are provisional).

## 7. Adding a version or a study

- **New protocol version:** commit it, add an entry to [`real-fields/versions.ts`](real-fields/versions.ts), run the study,
  and add a row to section 1.
- **New candidate change:** write the acceptance rule first, add the change to `VARIANTS` in
  [`real-fields/simulate.ts`](real-fields/simulate.ts), run, and add a row to section 2, including when it fails.
- **New assumption or rule:** add a line to `ASSUMPTIONS` or `RULES` in [`real-fields/scenario.ts`](real-fields/scenario.ts), and
  any combination to `PROPOSALS` in [`real-fields/uncertainty.ts`](real-fields/uncertainty.ts), before running it.
- **New study:** give it its own folder with a README, code and results. Commit no upstream data, PDFs or spreadsheets;
  link them with a commit or DOI and a checksum.
