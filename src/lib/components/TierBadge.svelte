<script lang="ts">
	/** Colour-coded triage tier with its action sentence, shown on patient lists and reports. */
	import { t } from '#lib/i18n/index.js';
	import type { Tier } from '#lib/psychophysics/types.js';

	let { tier, testid }: { tier: Tier; testid?: string } = $props();
</script>

<div class="tier-badge tier-{tier}" data-testid={testid}>
	<span class="tier-name">{tier}</span>
	<span class="tier-action">{t(`clinical.action.${tier}`)}</span>
</div>
