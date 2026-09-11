/**
 * Drizzle schema (SQLite). Kept Postgres-portable: text ULID ids, ISO-8601 UTC text timestamps, booleans via
 * integer({ mode: 'boolean' }), JSON as text parsed in code, no AUTOINCREMENT, no engine functions.
 * src/lib/db/schema.pg.ts mirrors this file for Postgres; a test asserts the two stay in sync.
 */
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const site = sqliteTable('site', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	code: text('code').notNull().unique()
});

export const user = sqliteTable(
	'user',
	{
		id: text('id').primaryKey(),
		username: text('username').notNull(),
		passwordHash: text('password_hash'),
		oidcSubject: text('oidc_subject'),
		role: text('role').notNull(),
		siteId: text('site_id').notNull().references(() => site.id),
		active: integer('active', { mode: 'boolean' }).notNull().default(true),
		createdAt: text('created_at').notNull()
	},
	(t) => [uniqueIndex('user_username_idx').on(t.username), index('user_oidc_idx').on(t.oidcSubject)]
);

export const authSession = sqliteTable(
	'auth_session',
	{
		id: text('id').primaryKey(),
		userId: text('user_id').notNull().references(() => user.id),
		createdAt: text('created_at').notNull(),
		expiresAt: text('expires_at').notNull()
	},
	(t) => [index('auth_session_user_idx').on(t.userId)]
);

export const device = sqliteTable('device', {
	id: text('id').primaryKey(),
	siteId: text('site_id').notNull().references(() => site.id),
	label: text('label').notNull(),
	diagonalIn: real('diagonal_in').notNull(),
	cssWidth: integer('css_width').notNull(),
	cssHeight: integer('css_height').notNull(),
	dpr: real('dpr').notNull(),
	platform: text('platform').notNull(),
	userAgent: text('user_agent').notNull(),
	measuredRefreshHz: real('measured_refresh_hz'),
	createdAt: text('created_at').notNull(),
	lastSeen: text('last_seen').notNull()
});

export const patient = sqliteTable(
	'patient',
	{
		id: text('id').primaryKey(),
		siteId: text('site_id').notNull().references(() => site.id),
		uhid: text('uhid').notNull(),
		name: text('name').notNull(),
		age: integer('age').notNull(),
		sex: text('sex').notNull(),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(t) => [uniqueIndex('patient_site_uhid_idx').on(t.siteId, t.uhid), index('patient_name_idx').on(t.name)]
);

export const sessionCheck = sqliteTable('session_check', {
	id: text('id').primaryKey(),
	deviceId: text('device_id').notNull().references(() => device.id),
	displayId: text('display_id'),
	technicianId: text('technician_id').notNull().references(() => user.id),
	gamma1: real('gamma_1').notNull(),
	gamma2: real('gamma_2').notNull(),
	gammaUsed: real('gamma_used').notNull(),
	gammaSource: text('gamma_source').$type<'measured' | 'reused'>().notNull().default('measured'),
	darkStepsOk: integer('dark_steps_ok', { mode: 'boolean' }).notNull(),
	angleOk: integer('angle_ok', { mode: 'boolean' }).notNull(),
	ambientOk: integer('ambient_ok', { mode: 'boolean' }).notNull(),
	timestamp: text('timestamp').notNull()
});

export const test = sqliteTable(
	'test',
	{
		id: text('id').primaryKey(),
		patientId: text('patient_id').notNull().references(() => patient.id),
		testDate: text('test_date').notNull(),
		technicianId: text('technician_id').notNull().references(() => user.id),
		deviceId: text('device_id').notNull().references(() => device.id),
		sessionCheckId: text('session_check_id').notNull().references(() => sessionCheck.id),
		eye: text('eye').notNull(),
		nearCorrection: integer('near_correction', { mode: 'boolean' }).notNull(),
		fixationTarget: text('fixation_target').notNull(),
		gridVariant: text('grid_variant').notNull(),
		omittedPoints: text('omitted_points').notNull(), // JSON string[]
		displayGeometry: text('display_geometry'), // JSON immutable delivered geometry
		repeatOfTestId: text('repeat_of_test_id').unique(),
		viewingDistanceMm: integer('viewing_distance_mm').notNull(),
		backgroundFraction: real('background_fraction').notNull(),
		cMaxDevice: real('c_max_device').notNull(),
		cF: real('c_f').notNull(),
		anchorStatus: text('anchor_status').notNull(),
		anchorPresentations: integer('anchor_presentations').notNull(),
		blindSpotXy: text('blind_spot_xy').notNull(), // JSON {x,y}
		blindSpotStatus: text('blind_spot_status').notNull(),
		reliable: integer('reliable', { mode: 'boolean' }).notNull(),
		flCount: integer('fl_count').notNull(),
		flTotal: integer('fl_total').notNull(),
		fpCount: integer('fp_count').notNull(),
		fpTotal: integer('fp_total').notNull(),
		fnCount: integer('fn_count').notNull(),
		fnTotal: integer('fn_total').notNull(),
		pauses: integer('pauses').notNull(),
		abortReason: text('abort_reason'),
		grossField: text('gross_field'),
		rangeLimited: integer('range_limited', { mode: 'boolean' }).notNull(),
		fullscreenStatus: text('fullscreen_status').notNull(),
		tier: text('tier').notNull(),
		priority: integer('priority', { mode: 'boolean' }).notNull().default(false),
		durationS: real('duration_s').notNull(),
		appVersion: text('app_version').notNull(),
		configVersion: text('config_version').notNull(),
		syncStatus: text('sync_status').notNull(),
		startedAt: text('started_at').notNull(),
		completedAt: text('completed_at')
	},
	(t) => [index('test_patient_idx').on(t.patientId), index('test_device_idx').on(t.deviceId), index('test_date_idx').on(t.testDate)]
);

export const presentation = sqliteTable(
	'presentation',
	{
		testId: text('test_id').notNull().references(() => test.id),
		seq: integer('seq').notNull(),
		kind: text('kind').notNull(),
		pointId: text('point_id'),
		xDeg: real('x_deg').notNull(),
		yDeg: real('y_deg').notNull(),
		xPx: real('x_px'),
		yPx: real('y_px'),
		contrast: real('contrast'),
		stimulusDiameterDeg: real('stimulus_diameter_deg').notNull().default(0.43),
		windowMs: real('window_ms').notNull().default(1500),
		rgbRendered: text('rgb_rendered'), // JSON [r,g,b]
		onsetMs: real('onset_ms').notNull(),
		offsetMs: real('offset_ms').notNull(),
		framesShown: integer('frames_shown').notNull(),
		frameIntervalMsMean: real('frame_interval_ms_mean').notNull(),
		frameIntervalMsMax: real('frame_interval_ms_max').notNull(),
		responseMs: real('response_ms'),
		responseSource: text('response_source'),
		isiMs: real('isi_ms').notNull(),
		passNumber: integer('pass_number').notNull(),
		classificationPass: text('classification_pass')
	},
	(t) => [primaryKey({ columns: [t.testId, t.seq] })]
);

export const pointResult = sqliteTable(
	'point_result',
	{
		testId: text('test_id').notNull().references(() => test.id),
		pointId: text('point_id').notNull(),
		classification: text('classification').notNull(),
		confidence: text('confidence').notNull(),
		presentationsCount: integer('presentations_count').notNull()
	},
	(t) => [primaryKey({ columns: [t.testId, t.pointId] })]
);

export const spuriousResponse = sqliteTable(
	'spurious_response',
	{
		id: text('id').primaryKey(),
		testId: text('test_id').notNull().references(() => test.id),
		timestampMs: real('timestamp_ms').notNull(),
		responseSource: text('response_source').notNull()
	},
	(t) => [index('spurious_test_idx').on(t.testId)]
);

export const syncLog = sqliteTable(
	'sync_log',
	{
		id: text('id').primaryKey(),
		deviceId: text('device_id').notNull(),
		entity: text('entity').notNull(),
		entityId: text('entity_id').notNull(),
		pushedAt: text('pushed_at').notNull(),
		serverReceivedAt: text('server_received_at').notNull(),
		conflict: integer('conflict', { mode: 'boolean' }).notNull()
	},
	(t) => [index('sync_log_entity_idx').on(t.entity, t.entityId)]
);

/** Reprocessed results are stored alongside, never over, the original. */
export const reprocessedResult = sqliteTable(
	'reprocessed_result',
	{
		id: text('id').primaryKey(),
		testId: text('test_id').notNull().references(() => test.id),
		configVersion: text('config_version').notNull(),
		tier: text('tier').notNull(),
		reliable: integer('reliable', { mode: 'boolean' }).notNull(),
		pointResults: text('point_results').notNull(), // JSON PointResultRow[]
		createdAt: text('created_at').notNull()
	},
	(t) => [index('reprocessed_test_idx').on(t.testId)]
);

/** Versioned site-learning tables (protocol section 8); applied only after supervisor approval. */
export const siteConfig = sqliteTable(
	'site_config',
	{
		id: text('id').primaryKey(),
		siteId: text('site_id').notNull().references(() => site.id),
		version: text('version').notNull(),
		kind: text('kind').notNull(), // 'hill_of_vision'
		payload: text('payload').notNull(), // JSON
		status: text('status').notNull(), // 'proposed' | 'approved' | 'retired'
		createdAt: text('created_at').notNull(),
		approvedBy: text('approved_by'),
		approvedAt: text('approved_at')
	},
	(t) => [index('site_config_site_idx').on(t.siteId)]
);
