/*
 * The chamber's agreements: Terms of Service, the Data Processing Agreement for its region (India; Europe = EU/EEA, UK and
 * Switzerland; United States), the Privacy Policy and the subprocessor list, plus the optional HIPAA Business Associate
 * Agreement for US chambers. The head of chamber accepts them in the app; each acceptance records who, when, from where,
 * the version of every document, and the SHA-256 of the exact text served. A new version asks for acceptance again.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = process.env.LEGAL_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'legal');
export const DOCS = {
  terms: 'Terms of Service', privacy: 'Privacy Policy', subprocessors: 'Subprocessors',
  'dpa-india': 'Privilege, Confidentiality and Data Processing Agreement (India)',
  'dpa-europe': 'Privilege, Confidentiality and Data Processing Agreement (Europe and UK)',
  'dpa-us': 'Privilege, Confidentiality and Data Processing Agreement (United States)',
  baa: 'Business Associate Agreement (HIPAA, optional)',
};
export const REGIONS = {
  india: ['terms', 'dpa-india', 'privacy', 'subprocessors'],
  europe: ['terms', 'dpa-europe', 'privacy', 'subprocessors'],
  us: ['terms', 'dpa-us', 'privacy', 'subprocessors'],
};
/** The document as served now: version (from its text) and fingerprint. Read fresh, so an edited file is noticed at once. */
export function docInfo(id) {
  const buf = fs.readFileSync(path.join(DIR, `${id}.html`));
  const version = (/Version <b>([^<]+)<\/b>/.exec(buf.toString('utf8')) || [])[1] || 'unknown';
  return { id, title: DOCS[id], version, sha256: crypto.createHash('sha256').update(buf).digest('hex'), url: `/legal/${id}.html` };
}

export function mountLegal(app, { pool, auth, wrap, bad, audit, getSettings, setSetting, STAFF }) {
  async function state(want) {
    const s = await getSettings();
    const region = REGIONS[want] ? want : REGIONS[s.legal_region] ? s.legal_region : 'india';
    const [rows] = await pool.query(`SELECT a.*, u.name FROM legal_acceptances a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.id IN (SELECT MAX(id) FROM legal_acceptances GROUP BY doc)`);
    const docs = [...REGIONS[region], ...(region === 'us' ? ['baa'] : [])].map((id) => {
      const d = docInfo(id), a = rows.find((r) => r.doc === id);
      return { ...d, required: id !== 'baa', accepted: a ? { version: a.version, sha256: a.sha256, by: a.name, at: a.accepted_at, region: a.region } : null,
        current: Boolean(a && a.sha256 === d.sha256 && a.region === region) };
    });
    return { region, regions: Object.keys(REGIONS), docs, complete: docs.filter((d) => d.required).every((d) => d.current) };
  }
  app.get('/api/legal', auth(...STAFF), wrap(async (req, res) => res.json(await state(req.query.region))));
  app.post('/api/legal/accept', auth('senior'), wrap(async (req, res) => {
    const b = req.body || {};
    if (!REGIONS[b.region]) return bad(res, 'missingFields');
    if (b.confirm !== true) return bad(res, 'legalConfirm');
    // the exact texts the head of chamber was shown: the browser sends back the fingerprints it displayed
    const ids = [...REGIONS[b.region], ...(b.region === 'us' && b.baa === true ? ['baa'] : [])];
    const now = ids.map(docInfo);
    const seen = b.seen || {};
    if (now.some((d) => seen[d.id] !== d.sha256)) return bad(res, 'legalChanged', 409);
    await setSetting('legal_region', b.region);
    for (const d of now) {
      await pool.query('INSERT INTO legal_acceptances (user_id, region, doc, version, sha256, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [req.user.id, b.region, d.id, d.version, d.sha256, String(req.ip || '').slice(0, 64), String(req.get('user-agent') || '').slice(0, 300)]);
    }
    await audit(req.user.id, 'legal.accept', `${b.region}: ${ids.join(', ')}`);
    res.json(await state(b.region));
  }));
  // the full record, for the chamber's own files
  app.get('/api/legal/record', auth('senior'), wrap(async (req, res) => {
    const [rows] = await pool.query('SELECT a.accepted_at, u.name, a.region, a.doc, a.version, a.sha256, a.ip, a.user_agent FROM legal_acceptances a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id');
    res.json({ record: rows });
  }));
}
