/**
 * Persona x field matrix. Runs every field phenotype against every observer persona, asserts the
 * outcomes the protocol is expected to deliver, and (with WRITE_SIM_REPORT=1) writes docs/simulation-report.md.
 */
import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { simulateBatch, type BatchSummary } from './harness';
import { PERSONAS, type PersonaName } from './personas';
import { FIELDS, FIELD_FAMILIES, randomNoiseField, type FieldName, type SyntheticField } from '../fixtures/fields';
import { createRng } from '../rng';
import { configVersion, DEFAULT_CONFIG } from '../config';

const RUNS = Number(process.env.SIM_RUNS ?? 150);
const PERSONA_NAMES = Object.keys(PERSONAS) as PersonaName[];
const fieldOf = (name: FieldName): SyntheticField => (name === 'random_noise' ? randomNoiseField(createRng(7)) : FIELDS[name]);
const FIELD_NAMES = Object.values(FIELD_FAMILIES).flat() as FieldName[];

interface Cell extends BatchSummary {
	field: FieldName;
	persona: PersonaName;
	age: number;
}

const cells: Cell[] = [];
function cell(field: FieldName, persona: PersonaName, age = 45): Cell {
	const found = cells.find((c) => c.field === field && c.persona === persona && c.age === age);
	if (found) return found;
	const c = { ...simulateBatch({ field: fieldOf(field), persona, ageYears: age }, RUNS, 31 * FIELD_NAMES.indexOf(field) + 1000 * PERSONA_NAMES.indexOf(persona)), field, persona, age };
	cells.push(c);
	return c;
}
const pct = (c: BatchSummary, t: string) => c.tierCounts[t] / c.runs;
const detected = (c: BatchSummary) => (c.tierCounts.RED + c.tierCounts.AMBER) / c.runs;

describe('persona x field matrix', () => {
	it('healthy eyes stay out of RED for every cooperative persona (specificity)', () => {
		for (const persona of ['ideal', 'typical', 'anxious', 'unsteady_fixation', 'saccadic', 'slow'] as PersonaName[]) {
			const c = cell('normal', persona);
			expect(pct(c, 'RED'), `${persona} RED`).toBeLessThanOrEqual(0.03);
		}
		// Lapse-heavy personas: RED is capped by the false-negative rule but not eliminated (docs/simulation-report.md).
		for (const persona of ['fatigued', 'inattentive'] as PersonaName[]) {
			const c = cell('normal', persona);
			expect(pct(c, 'RED'), `${persona} RED`).toBeLessThanOrEqual(0.25);
		}
		expect(pct(cell('normal', 'ideal'), 'GREEN')).toBeGreaterThan(0.85);
		expect(pct(cell('normal', 'typical'), 'GREEN')).toBeGreaterThan(0.6);
	});

	it('random noise without true defects rarely reaches RED', () => {
		expect(pct(cell('random_noise', 'typical'), 'RED')).toBeLessThan(0.05);
	});

	it('non-responders and random pressers never reach RED and never GREEN', () => {
		for (const field of ['normal', 'arcuate', 'hemianopia'] as FieldName[]) {
			for (const persona of ['non_responder', 'random_presser'] as PersonaName[]) {
				const c = cell(field, persona);
				expect(pct(c, 'RED') + pct(c, 'GREEN'), `${field}/${persona}`).toBeLessThanOrEqual(0.08);
			}
		}
	});

	it('consistent dense-loss responses are detected; noisy uncertain evidence is never cleared as normal', () => {
		const dense: FieldName[] = ['hemianopia', 'hemianopia_left', 'quadrantanopia_superior', 'hemianopia_macular_sparing', 'altitudinal_superior', 'tunnel', 'ring_scotoma', 'central_island'];
		const observer = { falsePositiveRate: 0, lapseRate: 0, fixationLossRate: 0, sigma: 0.001 };
		for (const field of dense) {
			const consistent = simulateBatch({ field: fieldOf(field), persona: 'ideal', observer }, RUNS);
			expect(consistent.tierCounts.RED, field).toBe(RUNS);
			for (const persona of ['ideal', 'typical', 'unsteady_fixation', 'fatigued', 'saccadic'] as PersonaName[]) {
				const c = cell(field, persona);
				expect(c.tierCounts.GREEN, field + '/' + persona).toBe(0);
			}
		}
		expect(simulateBatch({ field: FIELDS.normal, persona: 'ideal', observer }, RUNS).tierCounts.GREEN).toBe(RUNS);
		// Earlier blanket >=85% RED expectations credited mixed gross responses as misses. Protocol
		// 1.5.0 intentionally leaves these unresolved; all noisy rates remain in the generated report.
	});

	it('double arcuate: RED when the demonstration passes; otherwise RETEST with the refer-on-repeat instruction, never GREEN', () => {
		const c = cell('double_arcuate', 'typical');
		expect(pct(c, 'RED')).toBeGreaterThanOrEqual(0.6);
		expect(pct(c, 'GREEN')).toBe(0);
	});

	it('focal glaucomatous defects are detected (RED or AMBER) in most typical patients', () => {
		const focal: FieldName[] = ['arcuate', 'inferior_arcuate', 'nasal_step', 'paracentral_mvz', 'superonasal_central', 'inferonasal_central', 'concentric_peripheral', 'temporal_wedge', 'central_scotoma'];
		for (const field of focal) {
			// The demonstration gate (kept as written) costs up to ~12 % RETEST on arcuate-type fields.
			expect(detected(cell(field, 'ideal')), `${field}/ideal`).toBeGreaterThanOrEqual(0.85);
			// temporal_wedge is a 0.9-1.1 log loss on the 21 degree ring. Under protocol 1.6.0 (5 % background, C_max 19)
			// that ring is screened at the intended +0.6 log margin instead of at the old ceiling, and the typical
			// persona's lapse-inflated anchor (+0.3 log) puts those points at the edge of detection: ~72 % instead of
			// 94 % (decision log 2026-09-12). The other focal fixtures are unchanged.
			expect(detected(cell(field, 'typical')), `${field}/typical`).toBeGreaterThanOrEqual(field === 'temporal_wedge' ? 0.65 : 0.75);
		}
	});

	it('threshold-level patterns: single absolute point is AMBER, five scattered points AMBER/RED, two-point early step mostly passes', () => {
		expect(detected(cell('single_paracentral', 'ideal'))).toBeGreaterThanOrEqual(0.85);
		expect(pct(cell('single_paracentral', 'ideal'), 'RED')).toBeLessThan(0.15);
		// the central supplement resolves a ~4 deg paracentral scotoma as a cluster
		expect(pct(cell('small_paracentral_scotoma', 'ideal'), 'RED')).toBeGreaterThanOrEqual(0.85);
		expect(detected(cell('scattered_retinal', 'ideal'))).toBeGreaterThanOrEqual(0.8);
		expect(pct(cell('early_nasal_step', 'ideal'), 'RED')).toBeLessThan(0.1);
	});

	it('total loss is RETEST (indistinguishable from a non-responder), never GREEN', () => {
		const c = cell('total_loss', 'typical');
		expect(pct(c, 'GREEN')).toBe(0);
		expect(pct(c, 'RETEST')).toBeGreaterThan(0.95);
	});

	it('mean main-test duration: about 4.5 minutes for healthy eyes, under 5 for defects, cooperative personas', () => {
		// Healthy eyes: under 4 minutes. Fields with defects cost extra presentations (pass 2 and C_max); the
		// 15 % blanks + 12 % false-negative checks chosen for specificity and the 10 central supplement points
		// add ~50 s in total: allow 5 minutes there.
		for (const persona of ['ideal', 'typical', 'unsteady_fixation'] as PersonaName[]) {
			expect(cell('normal', persona).meanMainDurationMs, `normal/${persona}`).toBeLessThan(270_000);
			for (const field of ['arcuate', 'nasal_step'] as FieldName[]) {
				expect(cell(field, persona).meanMainDurationMs, `${field}/${persona}`).toBeLessThan(300_000);
			}
		}
		expect(cell('arcuate', 'fatigued').meanMainDurationMs).toBeLessThan(420_000); // slow, lapse-heavy: many repeats; 400 s in 1.6.0, 407 s in 1.7.0, where fewer runs stop at the demonstration
	});

	it('writes docs/simulation-report.md when WRITE_SIM_REPORT=1', () => {
		if (!process.env.WRITE_SIM_REPORT) return;
		for (const field of FIELD_NAMES) for (const persona of PERSONA_NAMES) cell(field, persona);
		for (const field of ['normal', 'arcuate', 'nasal_step'] as FieldName[]) for (const age of [30, 60, 72]) cell(field, 'typical', age);
		const lines: string[] = [];
		lines.push('# Simulation report', '', `Generated by \`npm run simulate:report\` on ${new Date().toISOString().slice(0, 10)}; config ${configVersion()}; ${RUNS} runs per cell; reference screen 23.8 inch FHD; age 45 unless stated; foveal contrast 0.15.`, '');
		lines.push('Each cell: RED / AMBER / GREEN / RETEST percentages, share of reliable tests, mean main-test duration (s). "Detected" = RED or AMBER.', '');
		lines.push('These are synthetic regression experiments with the custom central supplement, not the primary plain 24-2 protocol and not clinical sensitivity/specificity. The simulated truth uses the same hill model. All-run denominators below include FP-gated RETEST outcomes. Unit tests verify consistent-response detection and that dense loss is not cleared as normal; earlier blanket noisy-observer detection benchmarks are not retained because mixed gross responses must stay unresolved. Neither these checks nor conditional rates are clinical accuracy estimates.', '');
		lines.push('## Personas', '', '| Persona | Description |', '|---|---|');
		for (const p of PERSONA_NAMES) lines.push(`| ${p} | ${PERSONAS[p].description} |`);
		lines.push('', '## Fields', '', '| Field | Family | Expected | Description |', '|---|---|---|---|');
		for (const [fam, names] of Object.entries(FIELD_FAMILIES)) for (const n of names) lines.push(`| ${n} | ${fam} | ${fieldOf(n).expectedTiers.join('/')} | ${fieldOf(n).description} |`);
		lines.push('', '## Tier distribution (RED / AMBER / GREEN / RETEST %)', '', `| Field | ${PERSONA_NAMES.join(' | ')} |`, `|---|${PERSONA_NAMES.map(() => '---').join('|')}|`);
		const fmt = (c: Cell) => `${Math.round(pct(c, 'RED') * 100)}/${Math.round(pct(c, 'AMBER') * 100)}/${Math.round(pct(c, 'GREEN') * 100)}/${Math.round(pct(c, 'RETEST') * 100)}`;
		for (const f of FIELD_NAMES) lines.push(`| ${f} | ${PERSONA_NAMES.map((p) => fmt(cell(f, p))).join(' | ')} |`);
		lines.push('', '## FP-gated RETEST (% of all runs, included above)', '', `| Field | ${PERSONA_NAMES.join(' | ')} |`, `|---|${PERSONA_NAMES.map(() => '---').join('|')}|`);
		for (const f of FIELD_NAMES) lines.push(`| ${f} | ${PERSONA_NAMES.map((p) => Math.round(100 * cell(f, p).fpGateRetests / RUNS)).join(' | ')} |`);
		lines.push('', '## Detection (RED or AMBER, %) and reliability (reliable %, mean main-test s)', '', `| Field | ${PERSONA_NAMES.join(' | ')} |`, `|---|${PERSONA_NAMES.map(() => '---').join('|')}|`);
		const fmt2 = (c: Cell) => `${Math.round(detected(c) * 100)} (${Math.round(c.reliableFraction * 100)}, ${Math.round(c.meanMainDurationMs / 1000)}s)`;
		for (const f of FIELD_NAMES) lines.push(`| ${f} | ${PERSONA_NAMES.map((p) => fmt2(cell(f, p))).join(' | ')} |`);
		lines.push('', `## Age (typical persona; hill table ${DEFAULT_CONFIG.hillOfVision.version}: slope ${DEFAULT_CONFIG.hillOfVision.base_slope_log_per_deg} under 50, +${DEFAULT_CONFIG.hillOfVision.slope_increment_per_decade_above_breakpoint} per completed decade above 50)`, '', '| Field | age 30 | age 60 | age 72 |', '|---|---|---|---|');
		for (const f of ['normal', 'arcuate', 'nasal_step'] as FieldName[]) lines.push(`| ${f} | ${[30, 60, 72].map((a) => fmt(cell(f, 'typical', a))).join(' | ')} |`);
		lines.push('', '## Reading the matrix', '', '- Specificity: the `normal` and `random_noise` rows. RED there is a false alarm; RETEST is a repeat, not a referral.', '- Sensitivity: the defect rows. RETEST in a defect row is a missed opportunity unless the gross field check converted it to RED.', '- The `elderly_cataract` column and the age table show the effect of the placeholder hill-of-vision table: peripheral points sit at the device limit and healthy older eyes drift to AMBER/RED until normative data replace `hill_of_vision.json`.', '- `total_loss` cannot be separated from `non_responder`; both are RETEST with the same-day repeat / refer instruction.', '');
		writeFileSync('docs/simulation-report.md', lines.join('\n'));
	});
});
