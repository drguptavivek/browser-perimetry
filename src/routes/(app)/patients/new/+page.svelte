<script lang="ts">
	/**
	 * Register (or re-confirm) a patient on one screen. UHID lookup on blur/Enter prefills an
	 * existing record so re-scanning a returning patient's card updates the same row instead of
	 * creating a duplicate. The test-date field is a same-screen sanity check that the device
	 * clock/date is correct before testing starts; `PatientRecord` has no date field of its own,
	 * so it is not persisted here — the test session records its own `testDate` when it starts.
	 */
	import { ulid } from 'ulid';
	import { goto } from '$app/navigation';
	import { findPatientByUhid, savePatient } from '#lib/offline/store.js';
	import { getUserContext } from '#lib/components/context.js';
	import { t as tt } from '#lib/i18n/index.js';
	import BigButton from '#lib/components/BigButton.svelte';
	import type { PatientRecord, Sex } from '#lib/domain.js';

	const { user } = getUserContext();

	function todayLocalIso(): string {
		const d = new Date();
		const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
		return local.toISOString().slice(0, 10);
	}

	let uhid = $state('');
	let name = $state('');
	let age = $state<number | null>(null);
	let sex = $state<Sex | ''>('');
	let testDate = $state(todayLocalIso());

	let existingId = $state<string | null>(null);
	let existingCreatedAt = $state<string | null>(null);
	let prefilled = $state(false);

	let saving = $state(false);
	let error = $state<string | null>(null);

	async function lookupUhid() {
		const value = uhid.trim();
		if (!value) return;
		try {
			const found = await findPatientByUhid(value);
			if (found) {
				existingId = found.id;
				existingCreatedAt = found.createdAt;
				name = found.name;
				age = found.age;
				sex = found.sex;
				prefilled = true;
			} else {
				existingId = null;
				existingCreatedAt = null;
				prefilled = false;
			}
		} catch (err) {
			console.error('findPatientByUhid() failed:', err);
		}
	}

	function handleUhidKeydown(event: KeyboardEvent) {
		// Barcode scanners act as a keyboard wedge and send Enter after the UHID; look the
		// record up immediately instead of letting Enter fall through to anything else.
		if (event.key === 'Enter') {
			event.preventDefault();
			lookupUhid();
		}
	}

	function validate(): string | null {
		if (!uhid.trim()) return tt('op.patient.errUhid');
		if (!name.trim()) return tt('op.patient.errName');
		if (age === null || !Number.isInteger(age) || age < 0 || age > 120) {
			return tt('op.patient.errAge');
		}
		if (!sex) return tt('op.patient.errSex');
		return null;
	}

	async function handleSave() {
		const validationError = validate();
		if (validationError) {
			error = validationError;
			return;
		}
		error = null;
		saving = true;
		try {
			const now = new Date().toISOString();
			const record: PatientRecord = {
				id: existingId ?? ulid(),
				siteId: user?.siteId ?? '',
				uhid: uhid.trim(),
				name: name.trim(),
				age: age as number,
				sex: sex as Sex,
				createdAt: existingCreatedAt ?? now,
				updatedAt: now
			};
			await savePatient(record);
			await goto(`/patients/${record.id}`);
		} catch (err) {
			console.error('savePatient() failed:', err);
			error = tt('op.patient.saveError');
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head>
	<title>{tt('op.patient.newTitle')} — {tt('op.appName')}</title>
</svelte:head>

<div class="card">
	<h1>{tt('op.patient.newTitle')}</h1>

	{#if prefilled}
		<p class="message-banner">{tt('op.patient.existingFound')}</p>
	{/if}

	<div class="form-grid">
		<div class="field">
			<label for="patient-uhid">{tt('op.patient.uhid')}</label>
			<input
				id="patient-uhid"
				type="text"
				data-testid="patient-uhid"
				bind:value={uhid}
				onblur={lookupUhid}
				onkeydown={handleUhidKeydown}
				required
			/>
		</div>

		<div class="field">
			<label for="patient-name">{tt('op.patient.name')}</label>
			<input id="patient-name" type="text" data-testid="patient-name" bind:value={name} required />
		</div>

		<div class="field">
			<label for="patient-age">{tt('op.patient.age')}</label>
			<input
				id="patient-age"
				type="number"
				data-testid="patient-age"
				min="0"
				max="120"
				step="1"
				bind:value={age}
				required
			/>
		</div>

		<div class="field">
			<label for="patient-sex">{tt('op.patient.sex')}</label>
			<select id="patient-sex" data-testid="patient-sex" bind:value={sex} required>
				<option value="" disabled>{tt('op.patient.sex')}</option>
				<option value="male">{tt('op.patient.sex_male')}</option>
				<option value="female">{tt('op.patient.sex_female')}</option>
				<option value="other">{tt('op.patient.sex_other')}</option>
			</select>
		</div>

		<div class="field">
			<label for="patient-date">{tt('op.patient.date')}</label>
			<input id="patient-date" type="date" data-testid="patient-date" bind:value={testDate} required />
		</div>
	</div>

	{#if error}
		<p class="message-banner error">{error}</p>
	{/if}

	<div class="row">
		<BigButton label={tt('op.patient.save')} onclick={handleSave} testid="patient-save" disabled={saving} />
	</div>
</div>
