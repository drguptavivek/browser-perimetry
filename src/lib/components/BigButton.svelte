<script lang="ts">
	/**
	 * Standard large touch-target button used across the operator UI. Wraps a native `<button>`
	 * so it stays keyboard-operable for free; callers only need to supply the label and handler.
	 */
	export type BigButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

	let {
		label,
		onclick,
		variant = 'primary',
		testid,
		disabled = false,
		type = 'button'
	}: {
		label: string;
		onclick?: (event: MouseEvent) => void;
		variant?: BigButtonVariant;
		testid?: string;
		disabled?: boolean;
		type?: 'button' | 'submit';
	} = $props();
</script>

<button
	{type}
	class={variant === 'primary' ? undefined : variant}
	data-testid={testid}
	{disabled}
	{onclick}
>
	{label}
</button>
