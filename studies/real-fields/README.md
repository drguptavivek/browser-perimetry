# Study: real Humphrey fields through every version of the test (2026-12-23)

Each eye's true field is the median of its repeated Humphrey 24-2 tests. A simulated patient with that field takes our
test many times. Results and lessons are in the [tracker](../README.md).

## Repeat it

From the repository root, after `npm install`, with network access on the first run:

```bash
npx tsx studies/real-fields/run.ts
```

It runs four simulations at a time at low priority, an estimated 15 to 20 minutes (`CORES=16` is faster but loads the whole computer), and rewrites `results/`. With no change to the code, `git diff` then shows
nothing: all random seeds are fixed. `--quick` prints a rough version without the uncertainty study and writes nothing. `tsx` arrives with `drizzle-kit`.

The run does not depend on the current code in `src/`. It takes each engine version from Git history, so a full clone is
needed.

## Files

| File | Purpose |
|---|---|
| `run.ts` | Runs everything in order |
| `data.ts` | Downloads the data at fixed commits, checks SHA-256, converts it. The readers never run code from the files |
| `fields.ts` | True field, mean deviation and regional values for each eye |
| `patient.ts` | The simulated patient |
| `describe.ts` | Real data against our assumptions: `results/data.md` |
| `versions.ts`, `history.ts` | Every past version on the same eyes: `results/protocol-*.md` |
| `engine.patch`, `simulate.ts` | Candidate changes to 1.6.0, all off by default: `results/simulation.md` |
| `scenario.ts` | Assumptions and rules with their limits; eyes with built defects |
| `uncertainty.ts` | Varies them: `results/assumptions.md`, `limits.md`, `trade-offs.md`, `proposals.md` |
| `points.ts` | Other numbers of points and a two-stage test: `results/points.md` |
| `tired.ts` | Causes and cures of false referral in tired patients; quick part, then detail: `results/tired.md` |
| `checks.ts` | Proves the patched engine with all changes off equals the original in 4,800 runs |

## Data, not included here

| Data | Used for | Source | Terms |
|---|---|---|---|
| 91 normal eyes, 263 tests (SUNY) | Normal eyes | [`vfctrSunyiu24d2.pkl`](https://github.com/mohaEs/PyVisualField/blob/3445476bfacb65a8af1155491ecfa69cbad56b70/src/PyVisualFields/pkl_files/vfctrSunyiu24d2.pkl) in PyVisualFields | Code BSD-3; terms of the data itself not verified |
| 30 glaucoma eyes, 12 tests each | Eyes with loss | [`vfpwgRetest24d2.pkl`](https://github.com/mohaEs/PyVisualField/blob/3445476bfacb65a8af1155491ecfa69cbad56b70/src/PyVisualFields/pkl_files/vfpwgRetest24d2.pkl), same project | As above |
| 30,620 response times, 12 people (McKendrick 2014) | Response window | [`RtDbUnits.RData`](https://github.com/turpinandrew/OPI/blob/dd9dbf97914d23c387bb2889b6e57e03bc30b115/pkg/OPI/data/RtDbUnits.RData) in OPI | Apache-2.0 |
| 1,998 clinic eyes, three tests each ([UWHVF dataset](https://github.com/uw-biomedical-ml/uwhvf), Montesano 2022) | Early, moderate and advanced loss | [`VF_Data.csv`](https://github.com/uw-biomedical-ml/uwhvf/blob/0c07384b1345aca702f503a959d8815ff0bfa17a/CSV/VF_Data.csv) in UWHVF, 34 MB | BSD-3 |
| 98 healthy eyes tested twice, size V (Marín-Franch 2018) | Whether the fovea predicts the field | Second supplementary file of [doi:10.1016/j.dib.2018.09.079](https://doi.org/10.1016/j.dib.2018.09.079) | CC BY 4.0 |

Save the last file by hand as `Lit/1-s2.0-S2352340918311570-mmc2.xlsx`. Without it, only that section of `data.md` is
missing. Checksums are in `data.ts`; the run stops if a download differs.

Full references are in [`docs/scientific-basis.md`](../../docs/scientific-basis.md).

## Simulated patient

- **Contrast:** log10 C = 2.503 - (dB - shift) / 10, from a Humphrey maximum of 3183 on 10 cd/m². Shift is 0 dB
  ("direct") or 4.7 dB ("aligned", which makes our assumed normal fovea equal the published 38 dB).
- **Variability:** SD = min(6, exp(-0.081 dB + 3.27)) dB (Henson 2000, combined coefficients as used by the OPI).
- **Behaviour:** the repository's "typical" and "fatigued" personas. These rates are assumptions.
- **Fovea:** the 24-2 data have none, so it is set 4 dB above the four central points with an SD of 0.85 dB between eyes.
  Runs with 2 and 6 dB show how much this matters.
- **Runs:** 40 for each normal eye and 120 for each glaucoma eye, in each condition.
- **Regional values** are never tested on the eyes that produced them: the normal eyes are split in two halves.
- **Intervals** in `simulation.md` are 95 %, from resampling eyes. They leave out uncertainty in the assumptions.

## Uncertainty study

- **Assumptions** move in whole steps between a lower and an upper limit, one at a time and all together. `assumptions.md` gives
  each limit and its basis; "Invented" means that no source was found.
- **Patients.** Attentive: close to the median of practised normal subjects. Cooperative: every behaviour between attentive and
  the middle value. Difficult: every behaviour between the middle value and the upper limit, at once. This last one is a stress
  test, not a typical patient. `proposals.md` also gives one difficulty at a time.
- **Clinic eyes.** The latest three tests within three years, median at each point; one eye per patient, chosen by patient number;
  age 18 or more. Mean deviation is calculated from our 91 normal eyes. The data do not give the diagnosis or test reliability.
- **Built fields.** Focal defects and named patterns are drawn on normal eyes. They are reported apart from measured eyes.
- **Presses.** Late and extra presses run on across spots. Hunting starts after three spots without a press. The rate at which a
  patient guesses, tires or presses early does not improve with pace, rest or teaching.
- **Rules** are compared on the same patients with the same seeds. The proposals were listed before they were run, except one
  that is marked.

## Limits

- Small samples in `simulation.md` and `protocol-*.md`: 91 normal and 30 glaucoma eyes, only 4 of them at -6 dB or worse. The normal eyes were recruited as
  healthy; vision-centre patients are not.
- "Glaucoma: GREEN" is not always a miss: 12 of the 30 eyes have a mean deviation better than -2 dB. Use the "MD -2 or
  worse" columns for clear loss.
- Plain 24-2 only. Screen faults, viewing distance and cataract are not simulated.
- Past versions ran on the full grid, without their own screen-fitting. Their contrast range is as released.
- `protocol-1.6.0.md` and the "current" row of `simulation.md` differ by up to 0.3 points in the "MD -2 or worse"
  columns, because those eyes were run there with different random seeds.
