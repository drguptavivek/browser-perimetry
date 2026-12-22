<script lang="ts">
	import { page } from '$app/state';
	import { t } from '#lib/i18n/index.js';
</script>

<main style="padding:2rem;font-family:system-ui">
	<h1>{page.status}</h1>
	<p>{page.error?.message ?? t('op.error.generic')}</p>
	<a href="/">{t('op.error.home')}</a>
</main>
