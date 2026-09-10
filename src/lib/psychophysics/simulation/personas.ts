/**
 * Observer personas: response behaviours layered on top of a field. Each is a partial ObserverParams.
 * Values are plausible clinical caricatures for stress-testing the protocol, not measured distributions.
 */
import type { ObserverParams } from './observer';

export type PersonaName =
	| 'ideal'
	| 'typical'
	| 'anxious'
	| 'unsteady_fixation'
	| 'saccadic'
	| 'fatigued'
	| 'slow'
	| 'elderly_cataract'
	| 'inattentive'
	| 'non_responder'
	| 'random_presser';

export type PersonaParams = Partial<Omit<ObserverParams, 'logThresholdByPoint' | 'fovealLogThreshold' | 'blindSpot' | 'logThresholdAt'>>;

export const PERSONAS: Record<PersonaName, { params: PersonaParams; description: string }> = {
	ideal: {
		description: 'Attentive, steady, fast; the harness default.',
		params: { sigma: 0.12, falsePositiveRate: 0.02, lapseRate: 0.02, fixationLossRate: 0.05, latencyMeanMs: 380, latencySdMs: 90 }
	},
	typical: {
		description: 'Ordinary first-time patient: a few lapses, a few stray presses, mild fixation drift.',
		params: { sigma: 0.15, falsePositiveRate: 0.04, lapseRate: 0.04, fixationLossRate: 0.10, latencyMeanMs: 450, latencySdMs: 120, fixationJitterSdDeg: 0.5 }
	},
	anxious: {
		description: 'Trigger-happy: presses on blanks and between trials, very fast responses.',
		params: { sigma: 0.12, falsePositiveRate: 0.30, lapseRate: 0.01, fixationLossRate: 0.10, latencyMeanMs: 300, latencySdMs: 80, spuriousPressRate: 0.20 }
	},
	unsteady_fixation: {
		description: 'Cannot hold fixation: 1.5 deg jitter on every trial, blind-spot probes often seen.',
		params: { sigma: 0.15, falsePositiveRate: 0.03, lapseRate: 0.03, fixationLossRate: 0.30, latencyMeanMs: 450, latencySdMs: 120, fixationJitterSdDeg: 1.5 }
	},
	saccadic: {
		description: 'Searches for the spots: a 6 deg saccade on a quarter of trials.',
		params: { sigma: 0.15, falsePositiveRate: 0.03, lapseRate: 0.03, fixationLossRate: 0.35, latencyMeanMs: 420, latencySdMs: 120, fixationJitterSdDeg: 0.7, saccadeProbability: 0.25, saccadeAmplitudeDeg: 6 }
	},
	fatigued: {
		description: 'Lapses rise from 3 % to 25 % over 120 trials and responses slow from 420 to 750 ms.',
		params: {
			sigma: 0.15,
			falsePositiveRate: 0.03,
			lapseRate: 0.03,
			fixationLossRate: 0.10,
			latencyMeanMs: 420,
			latencySdMs: 120,
			lapseRateAt: (i) => 0.03 + 0.22 * Math.min(1, i / 120),
			latencyAt: (i) => ({ meanMs: 420 + 330 * Math.min(1, i / 120), sdMs: 120 + 60 * Math.min(1, i / 120) })
		}
	},
	slow: {
		description: 'Reaction times around 1.1 s: many responses fall outside the 1.5 s window.',
		params: { sigma: 0.15, falsePositiveRate: 0.03, lapseRate: 0.03, fixationLossRate: 0.10, latencyMeanMs: 1100, latencySdMs: 300 }
	},
	elderly_cataract: {
		description: 'Shallow psychometric function, slower, slightly more lapses; pair with generalised depression.',
		params: { sigma: 0.22, falsePositiveRate: 0.05, lapseRate: 0.06, fixationLossRate: 0.12, latencyMeanMs: 600, latencySdMs: 160, fixationJitterSdDeg: 0.6 }
	},
	inattentive: {
		description: 'Misses a fifth of clearly visible spots throughout.',
		params: { sigma: 0.15, falsePositiveRate: 0.03, lapseRate: 0.20, fixationLossRate: 0.10, latencyMeanMs: 500, latencySdMs: 150 }
	},
	non_responder: {
		description: 'Never presses (did not understand, or cannot operate the button).',
		params: { sigma: 0.12, falsePositiveRate: 0, lapseRate: 1, fixationLossRate: 0, latencyMeanMs: 400, latencySdMs: 100 }
	},
	random_presser: {
		description: 'Presses at random regardless of what is shown.',
		params: { sigma: 0.12, falsePositiveRate: 0.6, lapseRate: 0.4, fixationLossRate: 0.6, latencyMeanMs: 600, latencySdMs: 300, spuriousPressRate: 0.4 }
	}
};
