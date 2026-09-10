<script lang="ts">
	import { page } from '$app/state';
</script>

<main style="padding:2rem;font-family:system-ui">
	<h1>{page.status}</h1>
	<p>{page.error?.message ?? 'Something went wrong.'}</p>
	<a href="/">Back to home</a>
</main>
