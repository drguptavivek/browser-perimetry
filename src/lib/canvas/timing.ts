/**
 * Display refresh measurement. The runner and presenter don't need to know the panel's refresh rate to
 * work correctly (they measure onset/offset from actual frame timestamps either way), but the device
 * check records it for telemetry and to help diagnose frame-timing complaints later.
 */
export interface RefreshMeasurement {
	hz: number;
	medianIntervalMs: number;
	samples: number;
}

/**
 * Samples `frames` consecutive requestAnimationFrame intervals and returns the median-derived Hz.
 * The median (rather than the mean) is robust to the occasional dropped or delayed frame that a
 * fresh page tends to produce while it settles.
 */
export function measureRefreshHz(frames = 60): Promise<RefreshMeasurement> {
	return new Promise((resolve) => {
		const intervals: number[] = [];
		let last: number | null = null;

		function tick(now: number): void {
			if (last !== null) intervals.push(now - last);
			last = now;
			if (intervals.length >= frames) {
				intervals.sort((a, b) => a - b);
				const mid = Math.floor(intervals.length / 2);
				const medianIntervalMs =
					intervals.length % 2 === 0 ? (intervals[mid - 1] + intervals[mid]) / 2 : intervals[mid];
				resolve({ hz: 1000 / medianIntervalMs, medianIntervalMs, samples: intervals.length });
				return;
			}
			requestAnimationFrame(tick);
		}

		requestAnimationFrame(tick);
	});
}
