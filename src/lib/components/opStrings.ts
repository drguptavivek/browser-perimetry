/**
 * English fallback strings for the operator (technician/supervisor/admin) UI.
 *
 * The real translations live in `$lib/i18n` (owned by another agent) under `op.*` keys. Until a
 * key is translated there, `tt()` falls back to the English text below so the UI never shows a
 * raw dotted key. Keep operator-facing copy short — screens are read at arm's length on a tablet.
 */
import { t } from '$lib/i18n';

export const OP: Record<string, string> = {
	'op.appName': 'Perimetry Screening',
	'op.header.loading': 'Loading…',
	'op.header.logout': 'Log out',

	'op.sync.now': 'Sync now',
	'op.sync.online': 'Online',
	'op.sync.offline': 'Offline',
	'op.sync.syncing': 'Syncing…',
	'op.sync.lastSync': 'Last sync: {time}',
	'op.sync.never': 'Never synced',
	'op.sync.error': 'Sync error: {message}',
	'op.sync.conflicts': 'Sync conflicts',
	'op.sync.conflictsHint': 'These records need attention before they can be uploaded.',
	'op.sync.retry': 'Retry',
	'op.locale.label': 'Language',

	'op.login.title': 'Sign in',
	'op.login.sso': 'Sign in with SSO',
	'op.login.or': 'or',
	'op.login.username': 'Username',
	'op.login.password': 'Password',
	'op.login.submit': 'Sign in',
	'op.login.offline': 'Offline login (using cached credentials)',
	'op.login.error': 'Sign-in failed. Check the username and password.',

	'op.home.searchLabel': 'Search UHID or name',
	'op.home.searchPlaceholder': 'Scan or type UHID, or type a name',
	'op.home.searchButton': 'Search',
	'op.home.register': 'Register new patient',
	'op.home.registerBlocked': '>20 unsynced tests — sync before starting a new patient',
	'op.home.deviceCheck': 'Device check',
	'op.home.deviceCheckNotDone': 'Not done this session',
	'op.home.noResults': 'No matching patients',
	'op.home.searchError': 'Could not search patients. Check the connection and try again.',
	'op.home.resultsTitle': 'Results',

	'op.patient.newTitle': 'Register patient',
	'op.patient.uhid': 'UHID',
	'op.patient.name': 'Name',
	'op.patient.age': 'Age',
	'op.patient.sex': 'Sex',
	'op.patient.sexMale': 'Male',
	'op.patient.sexFemale': 'Female',
	'op.patient.sexOther': 'Other',
	'op.patient.date': 'Test date',
	'op.patient.save': 'Save',
	'op.patient.existingFound': 'Existing patient found — confirm or correct details',
	'op.patient.saveError': 'Could not save patient',
	'op.patient.details': 'Patient details',
	'op.patient.tests': 'Tests',
	'op.patient.testsEmpty': 'No tests recorded yet',
	'op.patient.eyeOD': 'Right eye (OD)',
	'op.patient.eyeOS': 'Left eye (OS)',
	'op.patient.startTestOD': 'Start test — OD',
	'op.patient.startTestOS': 'Start test — OS',
	'op.patient.openReport': 'Open report',
	'op.patient.compare': 'Compare selected',
	'op.patient.compareHint': 'Select two tests of the same eye to compare',
	'op.patient.reliableYes': 'Reliable',
	'op.patient.reliableNo': 'Unreliable',
	'op.patient.syncPending': 'Pending sync',
	'op.patient.syncSynced': 'Synced',
	'op.patient.syncConflict': 'Conflict',
	'op.patient.notFound': 'Patient not found',

	'op.report.title': 'Screening report',
	'op.report.reliability': 'Reliability',
	'op.report.fullscreen': 'Fullscreen',
	'op.report.meta': 'Test metadata',
	'op.report.print': 'Print',
	'op.report.downloadPdf': 'Download PDF',
	'op.report.pdfOfflineHint': 'Available online only',
	'op.report.disclaimer': 'Screening tool for triage — not a diagnostic perimeter.',
	'op.report.notFound': 'Test not found',
	'op.report.loading': 'Loading report…',
	'op.report.mapModeToggleNumbers': 'Show dB values',
	'op.report.mapModeToggleSymbols': 'Show symbols',

	'op.compare.title': 'Compare tests',
	'op.compare.pick': 'Choose two tests to compare',
	'op.compare.eyeMismatch': 'Selected tests are not the same eye — cannot compare',
	'op.compare.before': 'Earlier',
	'op.compare.after': 'Later',
	'op.compare.summary': 'Change summary',
	'op.compare.improved': 'Improved',
	'op.compare.same': 'Same',
	'op.compare.worse': 'Worse',
	'op.compare.newAbsolute': 'New absolute',
	'op.compare.tierChange': 'Tier change',
	'op.compare.loading': 'Loading comparison…',

	'op.dashboard.title': 'Dashboard',
	'op.dashboard.forbidden': 'Supervisor or admin access required',
	'op.dashboard.offlineOnly': 'The dashboard requires an online connection',
	'op.dashboard.site': 'Site',
	'op.dashboard.allSites': 'All sites',
	'op.dashboard.from': 'From',
	'op.dashboard.to': 'To',
	'op.dashboard.apply': 'Apply filters',
	'op.dashboard.volumes': 'Volumes per site per day',
	'op.dashboard.tierDistribution': 'Tier distribution',
	'op.dashboard.reliabilityRate': 'Reliability rate',
	'op.dashboard.deviceFailureRate': 'Device-check failure rate',
	'op.dashboard.meanCf': 'Mean C_f per device',
	'op.dashboard.frameTiming': 'Frame-timing quality per device',
	'op.dashboard.outlier': 'Outlier',
	'op.dashboard.usersLink': 'Users',
	'op.dashboard.exportsLink': 'Exports',
	'op.dashboard.siteConfigLink': 'Site configuration',
	'op.dashboard.loading': 'Loading dashboard…',
	'op.dashboard.loadError': 'Could not load dashboard data',

	'op.users.title': 'Users',
	'op.users.create': 'Create user',
	'op.users.username': 'Username',
	'op.users.password': 'Password',
	'op.users.role': 'Role',
	'op.users.site': 'Site',
	'op.users.active': 'Active',
	'op.users.inactive': 'Inactive',
	'op.users.resetPassword': 'Reset password',
	'op.users.toggleActive': 'Toggle active',
	'op.users.save': 'Create',
	'op.users.saveError': 'Could not save user',

	'op.exports.title': 'Exports',
	'op.exports.entity': 'Entity',
	'op.exports.site': 'Site',
	'op.exports.from': 'From',
	'op.exports.to': 'To',
	'op.exports.csv': 'Download CSV',
	'op.exports.parquet': 'Download Parquet',

	'op.siteConfig.title': 'Site hill-of-vision tables',
	'op.siteConfig.proposed': 'Proposed',
	'op.siteConfig.approved': 'Approved',
	'op.siteConfig.approve': 'Approve',
	'op.siteConfig.empty': 'No tables submitted yet',

	'op.common.loading': 'Loading…',
	'op.common.cancel': 'Cancel',
	'op.common.close': 'Close',
	'op.common.back': 'Back',
	'op.common.retry': 'Retry'
};

function applyParams(text: string, params?: Record<string, string | number>): string {
	if (!params) return text;
	return text.replace(/\{(\w+)\}/g, (match, key) => (key in params ? String(params[key]) : match));
}

/**
 * Translate an `op.*` key: prefers `$lib/i18n`'s `t()`, falling back to the English copy in `OP`
 * when the translated JSON has no entry yet (i18n's `t()` returns the key itself in that case).
 */
export function tt(key: string, params?: Record<string, string | number>): string {
	const translated = t(key, params);
	if (translated && translated !== key) return translated;
	const fallback = OP[key];
	return fallback ? applyParams(fallback, params) : key;
}
