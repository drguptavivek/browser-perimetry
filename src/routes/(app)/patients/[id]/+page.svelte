<script lang="ts">
	/**
	 * Patient record: details, tests grouped per eye (date, tier, reliability, sync status), open
	 * report, compare two tests of the same eye, and start a new test for either eye.
	 */
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { getPatient, listTestsForPatient } from '#lib/offline/store.js';
	import { t as tt } from '#lib/i18n/index.js';
	import BigButton from '#lib/components/BigButton.svelte';
	import TierBadge from '#lib/components/TierBadge.svelte';
	import type { PatientRecord, SyncStatus, TestRecord } from '#lib/domain.js';
	import type { Eye } from '#lib/psychophysics/types.js';

	let patient = $state<PatientRecord | undefined>(undefined);
	let tests = $state<TestRecord[]>([]);
	let loading = $state(true);
	let selected = $state<Set<string>>(new Set());

	async function load(id: string) {
		loading = true;
		selected = new Set();
		try {
			patient = await getPatient(id);
			tests = await listTestsForPatient(id);
		} catch (err) {
			console.error('Failed to load patient:', err);
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		const id = page.params.id;
		if (!id) return;
		load(id);
	});

	const testsByEye = $derived.by(() => {
		const groups: Record<Eye, TestRecord[]> = { OD: [], OS: [] };
		for (const t of tests) groups[t.eye].push(t);
		groups.OD.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
		groups.OS.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
		return groups;
	});

	function toggleSelect(testId: string) {
		const next = new Set(selected);
		if (next.has(testId)) {
			next.delete(testId);
		} else {
			if (next.size >= 2) next.delete(next.values().next().value as string);
			next.add(testId);
		}
		selected = next;
	}

	const selectedTests = $derived(tests.filter((t) => selected.has(t.id)));
	const canCompare = $derived(selectedTests.length === 2 && selectedTests[0].eye === selectedTests[1].eye);

	function handleCompare() {
		if (!canCompare) return;
		const [a, b] = selectedTests;
		goto(`/reports/compare?a=${a.id}&b=${b.id}`);
	}

	function startTest(eye: Eye) {
		goto(`/test/${page.params.id}?step=eye&eye=${eye}`);
	}

	const EYES: Eye[] = ['OD', 'OS'];

	function syncLabel(status: SyncStatus): string {
		if (status === 'synced') return tt('op.patient.syncSynced');
		if (status === 'conflict') return tt('op.patient.syncConflict');
		return tt('op.patient.syncPending');
	}
</script>

<svelte:head>
	<title>{patient ? patient.name : tt('op.patient.details')} — {tt('op.appName')}</title>
</svelte:head>

{#if loading}
	<p>{tt('common.loading')}</p>
{:else if !patient}
	<p class="message-banner error">{tt('op.patient.notFound')}</p>
{:else}
	<div class="stack">
		<section class="card">
			<h1>{patient.name}</h1>
			<p class="muted">
				{tt('op.patient.uhid')}: {patient.uhid} &middot; {tt('op.patient.ageYears', { age: patient.age })} &middot; {tt(`op.patient.sex_${patient.sex}`)}
			</p>
			<div class="row">
				<BigButton label={tt('op.patient.startTestOD')} onclick={() => startTest('OD')} testid="start-test-OD" />
				<BigButton label={tt('op.patient.startTestOS')} onclick={() => startTest('OS')} testid="start-test-OS" />
			</div>
		</section>

		{#each EYES as eye (eye)}
			<section class="card">
				<h2>{eye === 'OD' ? tt('operator.eye.eye_od') : tt('operator.eye.eye_os')}</h2>
				{#if testsByEye[eye].length === 0}
					<p class="muted">{tt('op.patient.testsEmpty')}</p>
				{:else}
					<table>
						<thead>
							<tr>
								<th></th>
								<th>{tt('op.patient.colDate')}</th>
								<th>{tt('op.patient.colTier')}</th>
								<th>{tt('op.patient.colReliable')}</th>
								<th>{tt('op.patient.colSync')}</th>
								<th></th>
							</tr>
						</thead>
						<tbody>
							{#each testsByEye[eye] as t (t.id)}
								<tr>
									<td>
										<input
											type="checkbox"
											aria-label={tt('op.patient.selectForCompare', { date: t.testDate })}
											checked={selected.has(t.id)}
											onchange={() => toggleSelect(t.id)}
										/>
									</td>
									<td>{t.testDate}</td>
									<td><TierBadge tier={t.tier} /></td>
									<td>{t.reliable ? tt('op.patient.reliableYes') : tt('op.patient.reliableNo')}</td>
									<td>{syncLabel(t.syncStatus)}</td>
									<td>
										<a href="/reports/{t.id}" data-testid="open-report-{t.id}">
											{tt('op.patient.openReport')}
										</a>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</section>
		{/each}

		<section class="card">
			<p class="muted">{tt('op.patient.compareHint')}</p>
			<BigButton
				label={tt('op.patient.compare')}
				onclick={handleCompare}
				testid="patient-compare"
				disabled={!canCompare}
			/>
		</section>
	</div>
{/if}
