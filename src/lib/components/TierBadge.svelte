<script lang="ts">
	/** Colour-coded triage tier with its action sentence, shown on patient lists and reports. */
	import { TIER_ACTION } from '$lib/psychophysics/classification';
	import type { Tier } from '$lib/psychophysics/types';

	let { tier, testid }: { tier: Tier; testid?: string } = $props();
</script>

<div class="tier-badge tier-{tier}" data-testid={testid}>
	<span class="tier-name">{tier}</span>
	<span class="tier-action">{TIER_ACTION[tier]}</span>
</div>
