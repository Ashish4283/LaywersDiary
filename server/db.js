/**
 * Database: one MariaDB schema of its own (lawyers_diary), separate from every
 * other site on the server. Dates are DATE columns holding IST calendar dates and
 * come back as plain strings (dateStrings), so nothing is shifted by time zones.
 */
import mysql from 'mysql2/promise';
import { AsyncLocalStorage } from 'node:async_hooks';

const conn = (database, connectionLimit) => mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database,
  waitForConnections: true,
  connectionLimit,
  dateStrings: true,
  charset: 'utf8mb4',
});

/*
 * Production (PLATFORM=on): every subscribing chamber has a database of its own (ld_t_<id>), so one chamber's
 * data can never be read with another's, and deleting a chamber is dropping its database. Each request runs
 * inside the chamber's context (AsyncLocalStorage); `pool` below sends every query to that chamber's database.
 * Fail-closed: in production a query with no chamber context throws instead of falling back to any database.
 * Demo and single-chamber installs (PLATFORM off) keep one database, as before.
 */
export const PLATFORM = process.env.PLATFORM === 'on';
export const tenantCtx = new AsyncLocalStorage();
const single = PLATFORM ? null : conn(process.env.DB_NAME || 'lawyers_diary', 8);
const tenantPools = new Map();
export const tenantDb = (id) => `${process.env.TENANT_DB_PREFIX || 'ld_t_'}${Number(id)}`;
export function tenantPool(id) {
  if (!tenantPools.has(id)) tenantPools.set(id, conn(tenantDb(id), 3));
  return tenantPools.get(id);
}
export async function closeTenantPool(id) {
  const p = tenantPools.get(id);
  tenantPools.delete(id);
  if (p) await p.end().catch(() => {});
}
/** Run fn with this chamber's database as `pool`. */
export const inTenant = (id, fn) => tenantCtx.run({ tenant: Number(id), pool: tenantPool(Number(id)) }, fn);
export const currentTenant = () => (tenantCtx.getStore() || {}).tenant || null;
function current() {
  const s = tenantCtx.getStore();
  if (s && s.pool) return s.pool;
  if (single) return single;
  throw new Error('no chamber context for a database query');
}
export const pool = {
  query: (...a) => current().query(...a),
  getConnection: () => current().getConnection(),
};

const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';

const TABLES = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    role ENUM('senior','partner','junior','clerk','client','detective') NOT NULL,
    name VARCHAR(120) NOT NULL,
    title VARCHAR(120) DEFAULT NULL,
    email VARCHAR(190) DEFAULT NULL,
    phone VARCHAR(20) DEFAULT NULL,
    password_hash VARCHAR(200) DEFAULT NULL,
    color CHAR(7) DEFAULT NULL,
    lang ENUM('en','hi') NOT NULL DEFAULT 'en',
    prefs TEXT DEFAULT NULL,
    active TINYINT NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_email (email), UNIQUE KEY uq_phone (phone)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS cases (
    id INT AUTO_INCREMENT PRIMARY KEY,
    case_no VARCHAR(60) NOT NULL,
    cnr VARCHAR(20) DEFAULT NULL,
    case_type VARCHAR(100) NOT NULL,
    court VARCHAR(160) NOT NULL,
    court_hall VARCHAR(80) DEFAULT NULL,
    judge VARCHAR(120) DEFAULT NULL,
    petitioner VARCHAR(200) NOT NULL,
    respondent VARCHAR(200) NOT NULL,
    client_id INT DEFAULT NULL,
    client_side ENUM('petitioner','respondent') DEFAULT NULL,
    opposing_counsel VARCHAR(160) DEFAULT NULL,
    lawyer_id INT NOT NULL,
    stage VARCHAR(30) NOT NULL DEFAULT 'admission',
    status ENUM('active','disposed') NOT NULL DEFAULT 'active',
    filed_on DATE DEFAULT NULL,
    notes TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_lawyer (lawyer_id), INDEX ix_client (client_id)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS hearings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    case_id INT NOT NULL,
    hearing_date DATE NOT NULL,
    hearing_time CHAR(5) DEFAULT NULL,
    purpose VARCHAR(30) NOT NULL,
    court_hall VARCHAR(80) DEFAULT NULL,
    vc_link VARCHAR(500) DEFAULT NULL,
    status ENUM('scheduled','held','adjourned','cancelled') NOT NULL DEFAULT 'scheduled',
    outcome TEXT DEFAULT NULL,
    updated_by INT DEFAULT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX ix_date (hearing_date), INDEX ix_case (case_id)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS deadlines (
    id INT AUTO_INCREMENT PRIMARY KEY,
    case_id INT NOT NULL,
    title VARCHAR(160) NOT NULL,
    due_date DATE NOT NULL,
    done_at TIMESTAMP NULL DEFAULT NULL,
    created_by INT DEFAULT NULL,
    INDEX ix_due (due_date), INDEX ix_case (case_id)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS documents (
    id INT AUTO_INCREMENT PRIMARY KEY,
    case_id INT NOT NULL,
    hearing_id INT DEFAULT NULL,
    title VARCHAR(200) NOT NULL,
    file_name VARCHAR(200) NOT NULL,
    stored VARCHAR(120) NOT NULL,
    mime VARCHAR(100) NOT NULL,
    size INT NOT NULL,
    shared TINYINT NOT NULL DEFAULT 0,
    uploaded_by INT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_case (case_id)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    case_id INT NOT NULL,
    user_id INT NOT NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_case (case_id)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    kind VARCHAR(30) NOT NULL,
    title VARCHAR(250) NOT NULL,
    body TEXT DEFAULT NULL,
    link VARCHAR(200) DEFAULT NULL,
    channels TEXT DEFAULT NULL,
    dedupe VARCHAR(160) DEFAULT NULL,
    read_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_dedupe (user_id, dedupe), INDEX ix_user (user_id, created_at)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS push_subs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    endpoint_hash CHAR(64) NOT NULL,
    sub TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_endpoint (endpoint_hash), INDEX ix_user (user_id)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS consents (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    version VARCHAR(40) NOT NULL,
    purposes TEXT NOT NULL,
    ip VARCHAR(45) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_user (user_id)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS data_requests (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    kind VARCHAR(20) NOT NULL,
    note TEXT DEFAULT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'open',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS handovers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    case_id INT NOT NULL,
    from_id INT DEFAULT NULL,
    to_id INT NOT NULL,
    by_id INT DEFAULT NULL,
    note TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_case (case_id)
  ) ${T}`,
  // Days an advocate cannot be in their usual courts: outstation for one client's matter, leave, or other.
  `CREATE TABLE IF NOT EXISTS away (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    from_date DATE NOT NULL,
    to_date DATE NOT NULL,
    kind ENUM('outstation','leave','other') NOT NULL DEFAULT 'outstation',
    place VARCHAR(160) DEFAULT NULL,
    case_id INT DEFAULT NULL,
    note VARCHAR(500) DEFAULT NULL,
    created_by INT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_user_dates (user_id, from_date, to_date)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS audit (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT DEFAULT NULL,
    action VARCHAR(40) NOT NULL,
    target VARCHAR(160) DEFAULT NULL,
    case_id INT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_case (case_id), INDEX ix_when (created_at)
  ) ${T}`,
  // A draft application for a case: the template, the answers given and, once edited by hand, the text itself.
  `CREATE TABLE IF NOT EXISTS drafts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    case_id INT NOT NULL,
    template VARCHAR(40) NOT NULL,
    provision VARCHAR(30) DEFAULT NULL,
    lang ENUM('en','hi') NOT NULL DEFAULT 'en',
    title VARCHAR(250) NOT NULL,
    fields TEXT DEFAULT NULL,
    body MEDIUMTEXT DEFAULT NULL,
    created_by INT DEFAULT NULL,
    updated_by INT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX ix_case (case_id)
  ) ${T}`,
  // Spot photographs: one visit to a place (a house, a field, a boundary) photographed as evidence, for a case or on its own
  // (Detective; ref_no is a reference typed in, such as an FIR number). The photos are documents (source 'photo') of the case,
  // or without a case until the capture is linked to one; the set keeps where the place is, who was there and the steps done.
  // every AI use in the demo, to cap it per machine per day (kept across demo resets on purpose)
  `CREATE TABLE IF NOT EXISTS ai_usage (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    ip VARCHAR(64) NOT NULL,
    device CHAR(32) NOT NULL,
    kind VARCHAR(10) NOT NULL,
    day DATE NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_day (day, ip), INDEX ix_dev (day, device)
  ) ${T}`,
  // Accounts (billing): the chamber's catalogue, service matters (work without a case), account lines and invoices
  `CREATE TABLE IF NOT EXISTS bill_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    kind ENUM('fee','expense','service','platform') NOT NULL,
    name VARCHAR(160) NOT NULL,
    name_hi VARCHAR(160) DEFAULT NULL,
    rate BIGINT NOT NULL DEFAULT 0,
    unit VARCHAR(40) DEFAULT NULL,
    included TINYINT NOT NULL DEFAULT 0,
    sort INT NOT NULL DEFAULT 0,
    active TINYINT NOT NULL DEFAULT 1
  ) ${T}`,
  // a suggested charge (hearing h:, draft d:, spot report s:) that was billed or set aside, so it is not suggested again
  `CREATE TABLE IF NOT EXISTS bill_done (
    ref VARCHAR(40) NOT NULL,
    case_id INT NOT NULL,
    status ENUM('added','dismissed') NOT NULL,
    by_id INT DEFAULT NULL,
    at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (case_id, ref)
  ) ${T}`,
  // what the chamber pays others for work (a photographer, a process server, a typist): the chamber's own costs
  `CREATE TABLE IF NOT EXISTS payouts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    payee_id INT DEFAULT NULL,
    payee_name VARCHAR(120) NOT NULL,
    case_id INT DEFAULT NULL,
    description VARCHAR(300) NOT NULL,
    amount BIGINT NOT NULL,
    on_date DATE NOT NULL,
    method VARCHAR(10) DEFAULT NULL,
    reference VARCHAR(120) DEFAULT NULL,
    void TINYINT NOT NULL DEFAULT 0,
    void_reason VARCHAR(300) DEFAULT NULL,
    created_by INT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS matters (
    id INT AUTO_INCREMENT PRIMARY KEY,
    client_id INT NOT NULL,
    service VARCHAR(20) NOT NULL,
    title VARCHAR(200) NOT NULL,
    notes TEXT DEFAULT NULL,
    status ENUM('open','closed') NOT NULL DEFAULT 'open',
    created_by INT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_client (client_id)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS invoices (
    id INT AUTO_INCREMENT PRIMARY KEY,
    no VARCHAR(30) NOT NULL,
    client_id INT DEFAULT NULL,
    case_id INT DEFAULT NULL,
    matter_id INT DEFAULT NULL,
    issued_on DATE NOT NULL,
    total BIGINT NOT NULL,
    created_by INT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_no (no), INDEX ix_client (client_id)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS bill_lines (
    id INT AUTO_INCREMENT PRIMARY KEY,
    case_id INT DEFAULT NULL,
    matter_id INT DEFAULT NULL,
    kind ENUM('fee','expense','service','platform','credit','payment') NOT NULL,
    item_id INT DEFAULT NULL,
    description VARCHAR(300) NOT NULL,
    qty DECIMAL(10,2) NOT NULL DEFAULT 1,
    rate BIGINT NOT NULL,
    amount BIGINT NOT NULL,
    included TINYINT NOT NULL DEFAULT 0,
    on_date DATE NOT NULL,
    method VARCHAR(10) DEFAULT NULL,
    reference VARCHAR(120) DEFAULT NULL,
    receipt_no VARCHAR(30) DEFAULT NULL,
    invoice_id INT DEFAULT NULL,
    proof_stored VARCHAR(80) DEFAULT NULL,
    proof_mime VARCHAR(40) DEFAULT NULL,
    void TINYINT NOT NULL DEFAULT 0,
    void_reason VARCHAR(300) DEFAULT NULL,
    void_by INT DEFAULT NULL,
    void_at TIMESTAMP NULL DEFAULT NULL,
    created_by INT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_case (case_id), INDEX ix_matter (matter_id), UNIQUE KEY uq_receipt (receipt_no)
  ) ${T}`,
  // the chamber's acceptance of its agreements: who, when, from where, which version, and the fingerprint of the exact text
  `CREATE TABLE IF NOT EXISTS legal_acceptances (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    region VARCHAR(10) NOT NULL,
    doc VARCHAR(20) NOT NULL,
    version VARCHAR(40) NOT NULL,
    sha256 CHAR(64) NOT NULL,
    ip VARCHAR(64) DEFAULT NULL,
    user_agent VARCHAR(300) DEFAULT NULL,
    accepted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_doc (doc)
  ) ${T}`,
  // AI for drafting (Pro 3): each person's own provider and key; the key only ever sealed (see ai.js)
  `CREATE TABLE IF NOT EXISTS ai_settings (
    user_id INT PRIMARY KEY,
    provider VARCHAR(20) NOT NULL,
    base_url VARCHAR(300) DEFAULT NULL,
    model VARCHAR(120) DEFAULT NULL,
    key_sealed TEXT DEFAULT NULL,
    accepted_at TIMESTAMP NULL DEFAULT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS spot_sets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    case_id INT DEFAULT NULL,
    ref_no VARCHAR(80) DEFAULT NULL,
    title VARCHAR(200) NOT NULL,
    purpose TEXT DEFAULT NULL,
    address TEXT DEFAULT NULL,
    subject_lat DOUBLE DEFAULT NULL,
    subject_lng DOUBLE DEFAULT NULL,
    subject_acc DOUBLE DEFAULT NULL,
    subject_how VARCHAR(12) DEFAULT NULL,
    present TEXT DEFAULT NULL,
    checks TEXT DEFAULT NULL,
    report_id INT DEFAULT NULL,
    created_by INT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX ix_case (case_id)
  ) ${T}`,
  // Chamber-wide settings: name, address, city, plan.
  `CREATE TABLE IF NOT EXISTS settings (
    k VARCHAR(40) PRIMARY KEY,
    v TEXT DEFAULT NULL
  ) ${T}`,
  // certified copy applications (प्रमाणित प्रतिलिपि आवेदन): from a case, a capture, or on their own
  `CREATE TABLE IF NOT EXISTS copy_requests (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    case_id INT DEFAULT NULL,
    spot_id INT DEFAULT NULL,
    office_key VARCHAR(60) DEFAULT NULL,
    title VARCHAR(250) NOT NULL,
    data MEDIUMTEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX ix_user (user_id), INDEX ix_case (case_id)
  ) ${T}`,
  // offices a chamber adds to the built-in list (server/offices.js), shared by the whole chamber
  `CREATE TABLE IF NOT EXISTS copy_offices (
    id INT AUTO_INCREMENT PRIMARY KEY,
    created_by INT NOT NULL,
    data TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ${T}`,
  // a person's saved application templates: everything but the case number, date and parties
  `CREATE TABLE IF NOT EXISTS copy_templates (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    name VARCHAR(120) NOT NULL,
    office_key VARCHAR(60) DEFAULT NULL,
    data MEDIUMTEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_user (user_id)
  ) ${T}`,
  // each user's favourite offices, shown first
  `CREATE TABLE IF NOT EXISTS copy_favs (
    user_id INT NOT NULL,
    office_key VARCHAR(60) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, office_key)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS feedback (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    score TINYINT NOT NULL,
    comment TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ${T}`,
  // outsourced services beyond photos and copies: RTI, registry search, handwriting expert, registration... (server/services.js)
  // every email sent from the diary: who sent which files to whom, the exact text, and what happened
  `CREATE TABLE IF NOT EXISTS emails (
    id INT AUTO_INCREMENT PRIMARY KEY,
    case_id INT DEFAULT NULL,
    sent_by INT NOT NULL,
    from_addr VARCHAR(190) NOT NULL,
    reply_to VARCHAR(190) DEFAULT NULL,
    recipients TEXT NOT NULL,
    subject VARCHAR(250) NOT NULL,
    message TEXT,
    files TEXT NOT NULL,
    status VARCHAR(12) NOT NULL,
    error VARCHAR(300) DEFAULT NULL,
    message_id VARCHAR(250) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_case (case_id), INDEX ix_by (sent_by)
  ) ${T}`,
  `CREATE TABLE IF NOT EXISTS service_jobs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    kind VARCHAR(24) NOT NULL,
    title VARCHAR(200) NOT NULL,
    case_id INT DEFAULT NULL,
    details TEXT DEFAULT NULL,
    brief TEXT DEFAULT NULL,
    ref_no VARCHAR(80) DEFAULT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'open',
    due_date DATE DEFAULT NULL,
    assigned_to INT DEFAULT NULL,
    assigned_by INT DEFAULT NULL,
    result TEXT DEFAULT NULL,
    fee BIGINT DEFAULT NULL,
    costs BIGINT DEFAULT NULL,
    payee_id INT DEFAULT NULL,
    payee_name VARCHAR(120) DEFAULT NULL,
    created_by INT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    done_at TIMESTAMP NULL DEFAULT NULL,
    KEY k_case (case_id), KEY k_assigned (assigned_to)
  ) ${T}`,
];

// Columns added after the first release (MariaDB skips any that already exist).
const COLUMNS = [
  // accounts: an advocate the head of chamber allows to see and keep accounts (the head and the clerk always may)
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS billing TINYINT NOT NULL DEFAULT 0',
  // a price-list item suggested automatically for work done: hearing, draft, spot
  'ALTER TABLE bill_items ADD COLUMN IF NOT EXISTS auto VARCHAR(20) DEFAULT NULL',
  // people: drafting details (relation, relative, age, occupation, address; advocates: enrolment number)
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS profile TEXT DEFAULT NULL',
  // cases: what drafts need beyond the diary — the presiding officer, place, party labels and descriptions
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS judge_hi VARCHAR(160) DEFAULT NULL',
  // drafts: checked (LawSap's own checks, and optionally a second AI) and approved by an advocate, on the exact text
  "ALTER TABLE drafts ADD COLUMN IF NOT EXISTS status VARCHAR(10) NOT NULL DEFAULT 'draft'",
  'ALTER TABLE drafts ADD COLUMN IF NOT EXISTS check_json MEDIUMTEXT DEFAULT NULL',
  'ALTER TABLE drafts ADD COLUMN IF NOT EXISTS check_sha CHAR(64) DEFAULT NULL',
  'ALTER TABLE drafts ADD COLUMN IF NOT EXISTS checked_by INT DEFAULT NULL',
  'ALTER TABLE drafts ADD COLUMN IF NOT EXISTS checked_at TIMESTAMP NULL DEFAULT NULL',
  'ALTER TABLE drafts ADD COLUMN IF NOT EXISTS approved_by INT DEFAULT NULL',
  'ALTER TABLE drafts ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP NULL DEFAULT NULL',
  'ALTER TABLE drafts ADD COLUMN IF NOT EXISTS approved_sha CHAR(64) DEFAULT NULL',
  'ALTER TABLE drafts ADD COLUMN IF NOT EXISTS approved_text MEDIUMTEXT DEFAULT NULL',
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS court_place VARCHAR(120) DEFAULT NULL',
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS court_place_hi VARCHAR(120) DEFAULT NULL',
  'ALTER TABLE spot_sets ADD COLUMN IF NOT EXISTS ref_no VARCHAR(80) DEFAULT NULL AFTER case_id',
  // a capture can be assigned to someone to do: a detective (field investigator) or a member of the chamber
  'ALTER TABLE spot_sets ADD COLUMN IF NOT EXISTS assigned_to INT DEFAULT NULL',
  'ALTER TABLE spot_sets ADD COLUMN IF NOT EXISTS assigned_by INT DEFAULT NULL',
  'ALTER TABLE spot_sets ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMP NULL DEFAULT NULL',
  'ALTER TABLE spot_sets ADD COLUMN IF NOT EXISTS brief TEXT DEFAULT NULL',
  'ALTER TABLE spot_sets ADD COLUMN IF NOT EXISTS due_date DATE DEFAULT NULL',
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS property_hi TEXT DEFAULT NULL',
  // the day a case was marked disposed (the dashboard counts disposals by month; older ones fall back to the last hearing)
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS disposed_on DATE DEFAULT NULL',
  // how a disposed case ended for our client: won, lost, settled, withdrawn, other
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS result VARCHAR(12) DEFAULT NULL',
  // Outsource (photo jobs and certified copies): what the professional is paid, their costs, and who they are;
  // a payout or a client charge points back at its job as 'spot:<id>' or 'copy:<id>'
  'ALTER TABLE spot_sets ADD COLUMN IF NOT EXISTS fee BIGINT DEFAULT NULL',
  'ALTER TABLE spot_sets ADD COLUMN IF NOT EXISTS costs BIGINT DEFAULT NULL',
  'ALTER TABLE spot_sets ADD COLUMN IF NOT EXISTS payee_id INT DEFAULT NULL',
  'ALTER TABLE spot_sets ADD COLUMN IF NOT EXISTS payee_name VARCHAR(120) DEFAULT NULL',
  'ALTER TABLE copy_requests ADD COLUMN IF NOT EXISTS fee BIGINT DEFAULT NULL',
  'ALTER TABLE copy_requests ADD COLUMN IF NOT EXISTS costs BIGINT DEFAULT NULL',
  'ALTER TABLE copy_requests ADD COLUMN IF NOT EXISTS payee_id INT DEFAULT NULL',
  'ALTER TABLE copy_requests ADD COLUMN IF NOT EXISTS payee_name VARCHAR(120) DEFAULT NULL',
  'ALTER TABLE payouts ADD COLUMN IF NOT EXISTS job VARCHAR(20) DEFAULT NULL',
  'ALTER TABLE bill_lines ADD COLUMN IF NOT EXISTS job VARCHAR(20) DEFAULT NULL',
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS heading VARCHAR(300) DEFAULT NULL',
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS heading_hi VARCHAR(300) DEFAULT NULL',
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS pet_label VARCHAR(60) DEFAULT NULL',
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS resp_label VARCHAR(60) DEFAULT NULL',
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS pet_detail TEXT DEFAULT NULL',
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS resp_detail TEXT DEFAULT NULL',
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS property TEXT DEFAULT NULL',
  'ALTER TABLE cases ADD COLUMN IF NOT EXISTS relief VARCHAR(300) DEFAULT NULL',
  // documents (Pro 2): folder and running number in the case's index, date of the document, pages, how it came in
  // (upload / scan), fingerprint, capture details (JSON), recognised text, exhibit mark, processing status
  "ALTER TABLE documents ADD COLUMN IF NOT EXISTS folder VARCHAR(24) NOT NULL DEFAULT 'other'",
  'ALTER TABLE documents ADD COLUMN IF NOT EXISTS seq INT DEFAULT NULL',
  'ALTER TABLE documents ADD COLUMN IF NOT EXISTS doc_date DATE DEFAULT NULL',
  'ALTER TABLE documents ADD COLUMN IF NOT EXISTS pages INT DEFAULT NULL',
  "ALTER TABLE documents ADD COLUMN IF NOT EXISTS source VARCHAR(10) NOT NULL DEFAULT 'upload'",
  'ALTER TABLE documents ADD COLUMN IF NOT EXISTS sha256 CHAR(64) DEFAULT NULL',
  'ALTER TABLE documents ADD COLUMN IF NOT EXISTS meta MEDIUMTEXT DEFAULT NULL',
  'ALTER TABLE documents ADD COLUMN IF NOT EXISTS ocr MEDIUMTEXT DEFAULT NULL',
  'ALTER TABLE documents ADD COLUMN IF NOT EXISTS exhibit VARCHAR(30) DEFAULT NULL',
  "ALTER TABLE documents ADD COLUMN IF NOT EXISTS status VARCHAR(12) NOT NULL DEFAULT 'ready'",
];

export async function ensureSchema() {
  for (const sql of TABLES) await pool.query(sql);
  for (const sql of COLUMNS) await pool.query(sql);
  // an independent capture's photos and report have no case until it is linked to one (changed only once, when still NOT NULL)
  for (const table of ['documents', 'spot_sets']) {
    const [[col]] = await pool.query(`SELECT IS_NULLABLE AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'case_id'`, [table]);
    if (col && col.n === 'NO') await pool.query(`ALTER TABLE ${table} MODIFY case_id INT DEFAULT NULL`);
  }
  // the detective role (a field investigator who sees only the captures assigned to them), added once
  const [[rl]] = await pool.query("SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'");
  if (rl && !String(rl.t).includes("'detective'")) {
    await pool.query("ALTER TABLE users MODIFY role ENUM('senior','partner','junior','clerk','client','detective') NOT NULL");
  }
}

export const ALL_TABLES = ['users', 'cases', 'hearings', 'deadlines', 'documents', 'messages', 'notifications',
  'push_subs', 'consents', 'data_requests', 'handovers', 'away', 'drafts', 'spot_sets', 'ai_settings', 'bill_items', 'bill_done', 'payouts', 'matters', 'invoices', 'bill_lines', 'legal_acceptances', 'copy_requests', 'copy_offices', 'copy_templates', 'copy_favs', 'service_jobs', 'emails', 'settings', 'audit', 'feedback'];

/** Chamber settings as an object; defaults for anything not set. */
export const SETTING_DEFAULTS = { plan: 'pro3', chamber_name: '', chamber_address: '', city: '', city_hi: '', state: '', state_hi: '' };
export async function getSettings() {
  const [rows] = await pool.query('SELECT k, v FROM settings');
  return { ...SETTING_DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.k, r.v])) };
}
export async function setSetting(k, v) {
  await pool.query('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, v]);
}

export async function audit(userId, action, target = null, caseId = null) {
  try {
    await pool.query('INSERT INTO audit (user_id, action, target, case_id) VALUES (?, ?, ?, ?)',
      [userId || null, action, target ? String(target).slice(0, 160) : null, caseId || null]);
  } catch { /* the log never blocks the work */ }
}
