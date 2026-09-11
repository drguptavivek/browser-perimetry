import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { configVersion, DEFAULT_CONFIG } from '../config';
import { FIELDS } from '../fixtures/fields';
import { simulateBatch } from './harness';
it('exports the provisional policy comparison when requested', () => {
 if (!process.env.COMPARE_PRIORS) return;
 const rows: unknown[] = [];
 for (const [field, persona] of [['normal', 'fatigued'], ['normal', 'random_presser'], ['nasal_step', 'typical']] as const) {
  for (const [fn, fp] of [[true, false], [false, false], [true, true]]) {
   const cfg = structuredClone(DEFAULT_CONFIG);
   cfg.protocol.tier.fn_failure_requires_absolute_cluster_for_red = fn;
   cfg.protocol.tier.fp_failure_requires_retest = fp;
   rows.push({field, persona, fn, fp, counts: simulateBatch({ field: FIELDS[field], persona, ageYears: 45, fovealContrast: 0.15, cfg },150,0).tierCounts});
  }
 }
 writeFileSync('docs/prior-comparison.json', JSON.stringify({ configVersion: configVersion(DEFAULT_CONFIG), runsPerCase: 150, seeds: [0, 149], ageYears: 45, fovealContrast: 0.15, grid: '24-2-custom-central', note: 'Synthetic shared-hill regression comparisons; not clinical accuracy estimates.', rows }, null, 2)+'\n');
});
