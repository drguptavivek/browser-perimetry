<script lang="ts">
	/**
	 * Admin-only user management: list local + OIDC users, create a local account, toggle active,
	 * reset a local password. Talks to `GET/POST/PATCH /api/users` per docs/ARCHITECTURE.md; the
	 * exact request/response shape is server-owned and not yet implemented, so this UI uses the
	 * most direct reading of the doc (`POST` with the new user's fields, `PATCH` with `{ id, ... }`)
	 * and reports failures rather than guessing silently.
	 */
	import { getUserContext } from '#lib/components/context.js';
	import { t as tt } from '#lib/i18n/index.js';
	import { showToast } from '#lib/components/toastStore.svelte.js';
	import BigButton from '#lib/components/BigButton.svelte';
	import type { Role, UserRecord } from '#lib/domain.js';

	const { user } = getUserContext();
	const authorized = user?.role === 'admin';

	let users = $state<UserRecord[]>([]);
	let loading = $state(false);
	let loadError = $state<string | null>(null);

	let newUsername = $state('');
	let newPassword = $state('');
	let newRole = $state<Role>('technician');
	let newSiteId = $state('');
	let creating = $state(false);
	let createError = $state<string | null>(null);

	let resetDrafts = $state<Record<string, string>>({});

	async function load() {
		loading = true;
		loadError = null;
		try {
			const res = await fetch('/api/users', { credentials: 'include' });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			users = (await res.json()) as UserRecord[];
		} catch (err) {
			console.error('Failed to load users:', err);
			loadError = tt('op.users.loadError');
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (authorized) load();
	});

	async function handleCreate() {
		if (!newUsername.trim() || !newPassword) {
			createError = tt('op.users.required');
			return;
		}
		creating = true;
		createError = null;
		try {
			const res = await fetch('/api/users', {
				method: 'POST',
				credentials: 'include',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ username: newUsername.trim(), password: newPassword, role: newRole, siteId: newSiteId })
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			newUsername = '';
			newPassword = '';
			newSiteId = '';
			await load();
		} catch (err) {
			console.error('Failed to create user:', err);
			createError = tt('op.users.saveError');
		} finally {
			creating = false;
		}
	}

	async function toggleActive(u: UserRecord) {
		try {
			const res = await fetch('/api/users', {
				method: 'PATCH',
				credentials: 'include',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ id: u.id, active: !u.active })
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			await load();
		} catch (err) {
			console.error('Failed to toggle active:', err);
			showToast(tt('op.users.saveError'), 'error');
		}
	}

	async function resetPassword(u: UserRecord) {
		const password = resetDrafts[u.id];
		if (!password) return;
		try {
			const res = await fetch('/api/users', {
				method: 'PATCH',
				credentials: 'include',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ id: u.id, password })
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			resetDrafts = { ...resetDrafts, [u.id]: '' };
			showToast(tt('op.users.passwordReset'), 'success');
		} catch (err) {
			console.error('Failed to reset password:', err);
			showToast(tt('op.users.saveError'), 'error');
		}
	}
</script>

<svelte:head>
	<title>{tt('op.users.title')} — {tt('op.appName')}</title>
</svelte:head>

<div class="stack">
	<h1>{tt('op.users.title')}</h1>

	{#if !authorized}
		<p class="message-banner error">{tt('op.dashboard.forbidden')}</p>
	{:else}
		<section class="card">
			<h2>{tt('op.users.create')}</h2>
			<div class="form-grid">
				<div class="field">
					<label for="user-username">{tt('op.login.username')}</label>
					<input id="user-username" type="text" bind:value={newUsername} />
				</div>
				<div class="field">
					<label for="user-password">{tt('op.login.password')}</label>
					<input id="user-password" type="password" bind:value={newPassword} />
				</div>
				<div class="field">
					<label for="user-role">{tt('op.users.role')}</label>
					<select id="user-role" bind:value={newRole}>
						<option value="technician">{tt('op.users.role_technician')}</option>
						<option value="supervisor">{tt('op.users.role_supervisor')}</option>
						<option value="admin">{tt('op.users.role_admin')}</option>
					</select>
				</div>
				<div class="field">
					<label for="user-site">{tt('op.dashboard.site')}</label>
					<input id="user-site" type="text" bind:value={newSiteId} />
				</div>
			</div>
			{#if createError}
				<p class="message-banner error">{createError}</p>
			{/if}
			<BigButton label={tt('op.users.save')} onclick={handleCreate} testid="user-create-save" disabled={creating} />
		</section>

		<section class="card">
			{#if loading}
				<p>{tt('common.loading')}</p>
			{:else if loadError}
				<p class="message-banner error">{loadError}</p>
			{:else}
				<table>
					<thead>
						<tr>
							<th>{tt('op.login.username')}</th>
							<th>{tt('op.users.role')}</th>
							<th>{tt('op.dashboard.site')}</th>
							<th>{tt('op.users.active')}</th>
							<th>{tt('op.users.resetPassword')}</th>
						</tr>
					</thead>
					<tbody>
						{#each users as u (u.id)}
							<tr>
								<td>{u.username}</td>
								<td>{tt(`op.users.role_${u.role}`)}</td>
								<td>{u.siteId}</td>
								<td>
									<button class="secondary" onclick={() => toggleActive(u)}>
										{u.active ? tt('op.users.active') : tt('op.users.inactive')}
									</button>
								</td>
								<td class="row">
									<input
										type="password"
										placeholder={tt('op.login.password')}
										value={resetDrafts[u.id] ?? ''}
										oninput={(e) => (resetDrafts = { ...resetDrafts, [u.id]: (e.currentTarget as HTMLInputElement).value })}
									/>
									<button class="secondary" onclick={() => resetPassword(u)}>{tt('op.users.resetPassword')}</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>
	{/if}
</div>
