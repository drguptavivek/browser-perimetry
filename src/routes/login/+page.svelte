<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { login, currentUser } from '#lib/offline/auth.js';
	import { syncState } from '#lib/offline/sync.js';
	import { t as tt } from '#lib/i18n/index.js';
	import BigButton from '#lib/components/BigButton.svelte';

	let username = $state('');
	let password = $state('');
	let submitting = $state(false);
	let error = $state<string | null>(null);
	let checkingSession = $state(true);

	onMount(async () => {
		try {
			if ($syncState.authRequired) return;
			const existing = await currentUser();
			if (existing) {
				await goto('/');
				return;
			}
		} catch (err) {
			console.error('Session check failed:', err);
		} finally {
			checkingSession = false;
		}
	});

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (!username || !password) return;
		submitting = true;
		error = null;
		try {
			await login(username, password);
			syncState.update((state) => ({ ...state, authRequired: false, lastError: null }));
			await goto('/');
		} catch (err) {
			console.error('Login failed:', err);
			error = tt('op.login.error');
		} finally {
			submitting = false;
		}
	}
</script>

<svelte:head>
	<title>{tt('op.login.title')} — {tt('op.appName')}</title>
</svelte:head>

{#if !checkingSession}
	<div class="login-screen">
		<div class="card login-card">
			<h1>{tt('op.appName')}</h1>

			<a class="button-link" href="/api/auth/oidc/start" data-testid="login-sso">
				{tt('op.login.sso')}
			</a>

			<div class="login-divider">{tt('op.login.or')}</div>

			<form class="stack" onsubmit={handleSubmit}>
				<div class="field">
					<label for="login-username">{tt('op.login.username')}</label>
					<input
						id="login-username"
						type="text"
						autocomplete="username"
						data-testid="login-username"
						bind:value={username}
						required
					/>
				</div>
				<div class="field">
					<label for="login-password">{tt('op.login.password')}</label>
					<input
						id="login-password"
						type="password"
						autocomplete="current-password"
						data-testid="login-password"
						bind:value={password}
						required
					/>
				</div>

				{#if !$syncState.online}
					<p class="message-banner warn">{tt('op.login.offline')}</p>
				{/if}

				{#if error}
					<p class="message-banner error">{error}</p>
				{/if}

				<BigButton
					label={tt('op.login.submit')}
					type="submit"
					testid="login-submit"
					disabled={submitting}
				/>
			</form>
		</div>
	</div>
{/if}

<style>
	.login-screen {
		min-height: 100vh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: var(--space-4);
	}

	.login-card {
		width: 100%;
		max-width: 420px;
	}

	.button-link {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: var(--target);
		border-radius: var(--radius);
		background: var(--color-primary);
		color: var(--color-primary-text);
		text-decoration: none;
		font-weight: 600;
	}

	.login-divider {
		text-align: center;
		color: var(--color-text-muted);
		margin: var(--space-3) 0;
	}
</style>
