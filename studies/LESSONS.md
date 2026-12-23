# Lessons from the simulations

The short version, for anyone about to change the protocol. Numbers and method are in the [tracker](README.md) and in
`real-fields/results/`. Add a line here whenever a study changes what we believe.

**No patient has been tested with this software.** The fields are real Humphrey fields; the patients' behaviour, and the values
at the ten extra central points, are assumed. The lessons compare versions of the test. They do not give clinical accuracy.

## What the test can do

1. **Moderate or worse loss is hardly ever called GREEN** (about 1 %). That is not the same as found: about 68 % are referred by
   the field and 30 % fail the practice twice (cooperative patient, 62 points). With every difficulty at once, only 11 to 12 % are
   referred and nearly all the rest need a RETEST. Early loss is called GREEN in about 30 % of eyes, and in 46 to 50 % when the
   patient is attentive: lapses, not detection, make the first figure look better.
2. **The weak step for severe loss is the practice, not the field test.** About 40 % of these eyes failed the practice; holding
   the second attempt in the centre (1.7.0) cut this to about 30 %: 16 % in moderate loss, about 45 % in worse loss.
3. **Deep and wide defects are found, small and shallow ones are not.** Three points 20 dB deep: 99 %. The same at 12 dB: 55 %, and
   at 8 dB: 16 %. Attentive patient, protocol 1.6.0; "found" here includes a practice failed twice.
4. **Even loss over the whole field, as from cataract, is mostly missed when mild**, because the test compares with the patient's
   own centre.

## What causes errors

5. **Patient behaviour matters more than any rule we tested.** Tiredness, late presses and lapses cause false referral. False or
   over-eager presses and unsteady fixation cause RETEST.
6. **Of the behaviours we tried, tiredness causes the most false alarms.** How often it happens, and how strongly, is our assumption:
   missed clear spots rise from 3 to 25 % over 120 spots.
7. **A longer test makes tired patients worse everywhere.** With ten more points, a tired patient sees 150 presentations, not 118,
   and misses more at the old points too.
8. **Limits on counts must follow the number of points.** We added ten points and kept "RED at 6 defective or 2 absolute points".
   That caused part of the extra RED. Our first explanation, that close points join into clusters, was mostly wrong.
9. **Repeating points that were already seen makes false defects in tired patients.** More than a quarter of their false defects
   were points seen the first time. (This share and the counts in lesson 7 come from a one-off count that was not saved as a result.)
10. **The unknown light output of the screen matters as much as the rules.** Over the plausible range of the dB conversion, early
    loss acted on moves from 42 to 81 %.

## What works

| Change | Gain | Price | State |
|---|---|---|---|
| Three misses at the brightest level | Normal eyes referred 19 to 2 % (section 1 patients) | More missed loss, 15 to 25 % | In use since 1.1.0 |
| Second practice attempt in the centre | Moderate or worse loss referred 55 to 68 % | Longer test in these eyes | In use since 1.7.0 |
| Leaving out the two points beside the blind spot | 0.4 minutes | None found | In use since 1.8.0 |
| Ten extra central points | Central defect 7° wide referred 57 to 76 % | Tired normal eyes RED 17 to 24 % | In use since 1.8.0 |
| RED at 7 defective or 3 absolute points | Tired normal eyes RED 34 to 26 % | None in who is referred, but small deep defects become less urgent: 7° central defects RED 42 to 27 % | In use since 1.9.0 |
| The same, but two connected absolute points stay RED | Tired normal eyes RED 34 to 26 %; 7° central defects RED 40 % | Early loss RED 43 to 37 % | In use since 1.10.0 |
| Fixation loss and three pauses as warnings | RETEST in normal eyes 14 to 9 % | Early loss GREEN 2 points more, central 4° defects 3 to 4 points more; moderate or worse unchanged. In a patient who cannot hold fixation, a small defect is often GREEN with a warning | In use since 1.11.0; the gain depends on an invented rate |
| The 1.9.0 limits, and fewer repeats of seen points | Tired normal eyes RED 34 to 18 %, referred 56 to 51 %; 0.2 to 0.8 minutes shorter | Small and central defects referred 4 points less (5 in the confirmation half, over our limit of 3) | Awaits decision |
| Quick part of 36 points, all 62 after a confirmed loss | Normal eye 4.1 to 3.3 minutes; normal eyes GREEN 72 to 80 % | Three-point 12 dB defects referred 61 to 51 % (61 to 49 % in the confirmation half), central 7° 77 to 70 %, early loss 61 to 58 % | Awaits decision |
| The 1.9.0 limits, fewer repeats and the quick part together | Normal eye 3.2 minutes; tired normal eyes RED 34 to 15 %, referred 56 to 42 % | Three-point 12 dB defects referred 61 to 48 %, central 7° 77 to 67 %, early loss 61 to 55 % | Awaits decision |

## What does not work

- **Fewer points for everyone.** With 30 points, moderate or worse loss is still found, but much early and small loss is missed.
- **Going to the detail part after any single miss.** Nearly every patient misses one spot, so almost no time is saved.
- **Three misses everywhere, or a third look in the centre.** Fewer false alarms, paid for with early and central loss.
- **Pace set by the patient's speed, the four-point anchor, and more blind-spot checks.** No useful gain.
- **Leaving the extra points out of clusters.** Tired patients lose the central gain and false referral hardly falls.

## How to study a change

- **Write down the change and the rule for accepting it before the first run.** Report failures too.
- **Choose on one half of the eyes and confirm on the other.** Three misses looked cheap on 18 eyes and was not on 1,209.
- **Look at RED, AMBER, GREEN and RETEST together.** Moving RED to AMBER, or either to RETEST, is not fewer errors.
- **Look at small defects too when a RED rule changes.** Moderate and worse loss hid the price of protocol 1.9.0; the regression tests found it.
- **Find the cause before choosing the cure.** Changing one rule at a time on the same tests showed that lesson 8 was wrong at first.
- **Always include a tired patient.** Cooperative patients hid the price of the extra points.
- **Keep the answers when a test has two parts.** Our first two-part test started afresh, which made it look better than it was.
- **Invented fields flatter the test.** Use real ones.

## What only patients can tell us

True sensitivity and specificity; how often patients tire, guess or misunderstand; normal values on our screens; whether rest helps;
and whether a repeat gives the same answer. See the [validation plan](../docs/validation-plan.md).
