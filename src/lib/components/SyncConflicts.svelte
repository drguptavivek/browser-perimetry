<script lang="ts">
	import { onMount } from 'svelte';
	import { t as tt } from '#lib/i18n/index.js';
	import { listSyncConflicts, retrySyncConflict, syncNow, syncState, type SyncConflict } from '#lib/offline/sync.js';

	/** Fixed sentences written by `sync.ts` and the server; anything else is technical detail and is shown as stored. */
	const KNOWN_MESSAGES: Record<string, string> = {
		'Your account is no longer authorised. Sign in again.': 'op.sync.msgAccount',
		'Sync authorisation expired. Sign in again.': 'op.sync.msgExpired',
		'Some records still require sync recovery.': 'op.sync.msgRecovery',
		'Server rejected this record': 'op.sync.msgRejected',
		'Previous sync conflict': 'op.sync.msgPrevious',
		'Record could not be accepted. Review its linked records before retrying.': 'op.sync.msgLinked',
		'Server could not save this record. A retry is scheduled.': 'op.sync.msgServerRetry',
		'A linked record must sync before this test can be saved.': 'op.sync.msgDependency'
	};
	const syncMessage = (message: string): string => (KNOWN_MESSAGES[message] ? tt(KNOWN_MESSAGES[message]) : message);

	let conflicts = $state<SyncConflict[]>([]);
	let retrying = $state<string | null>(null);
	let loadError = $state<string | null>(null);
	let loadRevision = 0;

	async function load(): Promise<void> {
		const revision = ++loadRevision;
		try {
			const rows = await listSyncConflicts();
			if (revision !== loadRevision) return;
			conflicts = rows;
			loadError = null;
		} catch {
			if (revision === loadRevision) loadError = tt('op.sync.readError');
		}
	}

	onMount(() => {
		void load();
	});

	$effect(() => {
		$syncState.lastSyncAt;
		$syncState.lastError;
		$syncState.syncing;
		void load();
	});

	async function retry(conflict: SyncConflict): Promise<void> {
		const id = `${conflict.entity}:${conflict.entityId}`;
		retrying = id;
		try {
			await retrySyncConflict(conflict.entity, conflict.entityId);
			await syncNow();
			await load();
		} catch {
			loadError = tt('op.sync.retryError');
		} finally {
			retrying = null;
		}
	}
</script>

 {#if $syncState.lastError || loadError}
	<p class="sync-error message-banner error" data-testid="sync-error" aria-live="assertive">
		{tt('op.sync.error', { message: loadError ?? syncMessage($syncState.lastError ?? '') })}
	</p>
{/if}

{#if conflicts.length > 0}
	<section class="sync-conflicts" data-testid="sync-conflict-list" aria-live="polite">
		<h2>{tt('operator.sync.conflicts')}</h2>
		<p class="muted">{tt('operator.sync.conflictsHint')}</p>
		<ul>
			{#each conflicts as conflict (`${conflict.entity}:${conflict.entityId}`)}
				<li data-testid="sync-conflict">
					<div>
						<strong>{tt(`op.sync.entity_${conflict.entity}`)}</strong>
						<span>{conflict.entityId}</span>
						{#if conflict.message}<p>{syncMessage(conflict.message)}</p>{/if}
					</div>
					<button
						class="secondary"
						data-testid="sync-conflict-retry"
						disabled={retrying === `${conflict.entity}:${conflict.entityId}` || $syncState.syncing}
						onclick={() => retry(conflict)}
					>
						{retrying === `${conflict.entity}:${conflict.entityId}` ? tt('op.sync.syncing') : tt('operator.sync.retry')}
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.sync-conflicts { margin-top: var(--space-4); border: 1px solid var(--color-danger); padding: var(--space-3); }
	.sync-conflicts h2 { margin: 0 0 var(--space-2); }
	.sync-conflicts ul { display: grid; gap: var(--space-2); list-style: none; padding: 0; margin: 0; }
	.sync-conflicts li { display: flex; gap: var(--space-3); justify-content: space-between; align-items: center; border-top: 1px solid var(--color-border); padding-top: var(--space-2); }
	.sync-conflicts li > div { min-width: 0; }
	.sync-conflicts strong, .sync-conflicts span { margin-right: var(--space-2); }
	.sync-conflicts span { overflow-wrap: anywhere; }
	.sync-conflicts p { margin: var(--space-1) 0 0; }
	@media (max-width: 600px) { .sync-conflicts li { align-items: stretch; flex-direction: column; } .sync-conflicts button { width: 100%; } }
</style>
