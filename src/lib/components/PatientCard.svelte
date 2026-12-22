<script lang="ts">
	/** Compact patient summary used in search results and lists. Renders as a link when `href` is given. */
	import { t as tt } from '#lib/i18n/index.js';
	import type { PatientRecord } from '#lib/domain.js';

	let {
		patient,
		href,
		testid
	}: {
		patient: PatientRecord;
		href?: string;
		testid?: string;
	} = $props();
</script>

{#snippet body()}
	<div class="patient-card-uhid">{patient.uhid}</div>
	<div class="patient-card-name">{patient.name}</div>
	<div class="patient-card-meta muted">{tt('op.patient.ageYears', { age: patient.age })} &middot; {tt(`op.patient.sex_${patient.sex}`)}</div>
{/snippet}

{#if href}
	<a class="card patient-card" {href} data-testid={testid}>
		{@render body()}
	</a>
{:else}
	<div class="card patient-card" data-testid={testid}>
		{@render body()}
	</div>
{/if}

<style>
	.patient-card {
		display: block;
		text-decoration: none;
		color: inherit;
		margin-bottom: var(--space-2);
	}

	.patient-card-uhid {
		font-weight: 700;
		font-size: 1.1rem;
	}

	.patient-card-name {
		font-size: 1.05rem;
	}
</style>
