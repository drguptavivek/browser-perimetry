/**
 * GENERATED from schema.ts by scripts/gen-pg-schema.mjs — do not edit by hand.
 * Postgres mirror of the SQLite schema: identical table and column names; only column types differ.
 */
import { boolean, doublePrecision, index, integer, pgTable, primaryKey, text, uniqueIndex } from 'drizzle-orm/pg-core';

export const site = pgTable('site', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	code: text('code').notNull().unique()
});

export const user = pgTable(
	'user',
	{
		id: text('id').primaryKey(),
		username: text('username').notNull(),
		passwordHash: text('password_hash'),
		oidcSubject: text('oidc_subject'),
		role: text('role').notNull(),
		siteId: text('site_id').notNull().references(() => site.id),
		active: boolean('active').notNull().default(true),
		createdAt: text('created_at').notNull()
	},
	(t) => [uniqueIndex('user_username_idx').on(t.username), index('user_oidc_idx').on(t.oidcSubject)]
);

export const authSession = pgTable(
	'auth_session',
	{
		id: text('id').primaryKey(),
		userId: text('user_id').notNull().references(() => user.id),
		createdAt: text('created_at').notNull(),
		expiresAt: text('expires_at').notNull()
	},
	(t) => [index('auth_session_user_idx').on(t.userId)]
);

export const device = pgTable('device', {
	id: text('id').primaryKey(),
	siteId: text('site_id').notNull().references(() => site.id),
	label: text('label').notNull(),
	diagonalIn: doublePrecision('diagonal_in').notNull(),
	cssWidth: integer('css_width').notNull(),
	cssHeight: integer('css_height').notNull(),
	dpr: doublePrecision('dpr').notNull(),
	platform: text('platform').notNull(),
	userAgent: text('user_agent').notNull(),
	measuredRefreshHz: doublePrecision('measured_refresh_hz'),
	createdAt: text('created_at').notNull(),
	lastSeen: text('last_seen').notNull()
});

export const patient = pgTable(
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

export const sessionCheck = pgTable('session_check', {
	id: text('id').primaryKey(),
	deviceId: text('device_id').notNull().references(() => device.id),
	displayId: text('display_id'),
	technicianId: text('technician_id').notNull().references(() => user.id),
	gamma1: doublePrecision('gamma_1').notNull(),
	gamma2: doublePrecision('gamma_2').notNull(),
	gammaUsed: doublePrecision('gamma_used').notNull(),
	gammaSource: text('gamma_source').$type<'measured' | 'reused'>().notNull().default('measured'),
	darkStepsOk: boolean('dark_steps_ok').notNull(),
	angleOk: boolean('angle_ok').notNull(),
	ambientOk: boolean('ambient_ok').notNull(),
	timestamp: text('timestamp').notNull()
});

export const test = pgTable(
	'test',
	{
		id: text('id').primaryKey(),
		patientId: text('patient_id').notNull().references(() => patient.id),
		testDate: text('test_date').notNull(),
		technicianId: text('technician_id').notNull().references(() => user.id),
		deviceId: text('device_id').notNull().references(() => device.id),
		sessionCheckId: text('session_check_id').notNull().references(() => sessionCheck.id),
		eye: text('eye').notNull(),
		nearCorrection: boolean('near_correction').notNull(),
		fixationTarget: text('fixation_target').notNull(),
		gridVariant: text('grid_variant').notNull(),
		omittedPoints: text('omitted_points').notNull(), // JSON string[]
		displayGeometry: text('display_geometry'), // JSON immutable delivered geometry
		repeatOfTestId: text('repeat_of_test_id').unique(),
		viewingDistanceMm: integer('viewing_distance_mm').notNull(),
		backgroundFraction: doublePrecision('background_fraction').notNull(),
		cMaxDevice: doublePrecision('c_max_device').notNull(),
		cF: doublePrecision('c_f').notNull(),
		anchorStatus: text('anchor_status').notNull(),
		anchorPresentations: integer('anchor_presentations').notNull(),
		blindSpotXy: text('blind_spot_xy').notNull(), // JSON {x,y}
		blindSpotStatus: text('blind_spot_status').notNull(),
		reliable: boolean('reliable').notNull(),
		flCount: integer('fl_count').notNull(),
		flTotal: integer('fl_total').notNull(),
		fpCount: integer('fp_count').notNull(),
		fpTotal: integer('fp_total').notNull(),
		fnCount: integer('fn_count').notNull(),
		fnTotal: integer('fn_total').notNull(),
		pauses: integer('pauses').notNull(),
		abortReason: text('abort_reason'),
		grossField: text('gross_field'),
		rangeLimited: boolean('range_limited').notNull(),
		fullscreenStatus: text('fullscreen_status').notNull(),
		tier: text('tier').notNull(),
		priority: boolean('priority').notNull().default(false),
		durationS: doublePrecision('duration_s').notNull(),
		appVersion: text('app_version').notNull(),
		configVersion: text('config_version').notNull(),
		syncStatus: text('sync_status').notNull(),
		startedAt: text('started_at').notNull(),
		completedAt: text('completed_at')
	},
	(t) => [index('test_patient_idx').on(t.patientId), index('test_device_idx').on(t.deviceId), index('test_date_idx').on(t.testDate)]
);

export const presentation = pgTable(
	'presentation',
	{
		testId: text('test_id').notNull().references(() => test.id),
		seq: integer('seq').notNull(),
		kind: text('kind').notNull(),
		pointId: text('point_id'),
		xDeg: doublePrecision('x_deg').notNull(),
		yDeg: doublePrecision('y_deg').notNull(),
		xPx: doublePrecision('x_px'),
		yPx: doublePrecision('y_px'),
		contrast: doublePrecision('contrast'),
		stimulusDiameterDeg: doublePrecision('stimulus_diameter_deg').notNull().default(0.43),
		windowMs: doublePrecision('window_ms').notNull().default(1500),
		rgbRendered: text('rgb_rendered'), // JSON [r,g,b]
		onsetMs: doublePrecision('onset_ms').notNull(),
		offsetMs: doublePrecision('offset_ms').notNull(),
		framesShown: integer('frames_shown').notNull(),
		frameIntervalMsMean: doublePrecision('frame_interval_ms_mean').notNull(),
		frameIntervalMsMax: doublePrecision('frame_interval_ms_max').notNull(),
		responseMs: doublePrecision('response_ms'),
		responseSource: text('response_source'),
		isiMs: doublePrecision('isi_ms').notNull(),
		passNumber: integer('pass_number').notNull(),
		classificationPass: text('classification_pass')
	},
	(t) => [primaryKey({ columns: [t.testId, t.seq] })]
);

export const pointResult = pgTable(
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

export const spuriousResponse = pgTable(
	'spurious_response',
	{
		id: text('id').primaryKey(),
		testId: text('test_id').notNull().references(() => test.id),
		timestampMs: doublePrecision('timestamp_ms').notNull(),
		responseSource: text('response_source').notNull()
	},
	(t) => [index('spurious_test_idx').on(t.testId)]
);

export const syncLog = pgTable(
	'sync_log',
	{
		id: text('id').primaryKey(),
		deviceId: text('device_id').notNull(),
		entity: text('entity').notNull(),
		entityId: text('entity_id').notNull(),
		pushedAt: text('pushed_at').notNull(),
		serverReceivedAt: text('server_received_at').notNull(),
		conflict: boolean('conflict').notNull()
	},
	(t) => [index('sync_log_entity_idx').on(t.entity, t.entityId)]
);

/** Reprocessed results are stored alongside, never over, the original. */
export const reprocessedResult = pgTable(
	'reprocessed_result',
	{
		id: text('id').primaryKey(),
		testId: text('test_id').notNull().references(() => test.id),
		configVersion: text('config_version').notNull(),
		tier: text('tier').notNull(),
		reliable: boolean('reliable').notNull(),
		pointResults: text('point_results').notNull(), // JSON PointResultRow[]
		createdAt: text('created_at').notNull()
	},
	(t) => [index('reprocessed_test_idx').on(t.testId)]
);

/** Versioned site-learning tables (protocol section 8); applied only after supervisor approval. */
export const siteConfig = pgTable(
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
