<script lang="ts">
	/**
	 * Optional on-screen numeric keypad for touch entry of UHID / age, alongside the physical
	 * keyboard and barcode-scanner wedge input the text inputs already accept. `onKey` receives
	 * a digit, `'backspace'`, or `'enter'`.
	 */
	let {
		onKey,
		testid
	}: {
		onKey: (key: string) => void;
		testid?: string;
	} = $props();

	const rows: { key: string; label: string; ariaLabel?: string }[][] = [
		[
			{ key: '1', label: '1' },
			{ key: '2', label: '2' },
			{ key: '3', label: '3' }
		],
		[
			{ key: '4', label: '4' },
			{ key: '5', label: '5' },
			{ key: '6', label: '6' }
		],
		[
			{ key: '7', label: '7' },
			{ key: '8', label: '8' },
			{ key: '9', label: '9' }
		],
		[
			{ key: 'backspace', label: '⌫', ariaLabel: 'Backspace' },
			{ key: '0', label: '0' },
			{ key: 'enter', label: '⏎', ariaLabel: 'Enter' }
		]
	];
</script>

<div class="keypad" data-testid={testid}>
	{#each rows as row, i (i)}
		{#each row as k (k.key)}
			<button type="button" class="secondary" aria-label={k.ariaLabel} onclick={() => onKey(k.key)}>
				{k.label}
			</button>
		{/each}
	{/each}
</div>
