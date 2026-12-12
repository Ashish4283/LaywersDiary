/* Secrets the platform administrator enters in the browser instead of the env file.
 * Stored in the platform database encrypted with AES-256-GCM. The key is derived from SESSION_SECRET, which lives only in the
 * env file, so a copy of the database alone does not reveal them. Write-only: the page shows whether each is set, when,
 * by whom and its last four characters, never the value. A value saved here wins over the env file; clear it to fall back. */
import crypto from 'crypto';

export const CATALOG = [
  { name: 'STRIPE_SECRET_KEY', group: 'Card payments (Stripe)', label: 'Stripe secret key', pattern: /^(sk|rk)_(live|test)_[A-Za-z0-9]{10,}$/,
    help: 'Stripe Dashboard → Developers → API keys → Secret key (sk_live_…). A restricted key (rk_live_…) with Checkout Sessions write access also works.' },
  { name: 'STRIPE_WEBHOOK_SECRET', group: 'Card payments (Stripe)', label: 'Stripe webhook signing secret', pattern: /^whsec_[A-Za-z0-9+/=]{10,}$/,
    help: 'Stripe Dashboard → Developers → Webhooks → Add endpoint {APP_URL}/api/platform/stripe/webhook with the checkout.session.* events, then reveal its signing secret (whsec_…).' },
  { name: 'LAWSAP_AI_KEY', group: 'Claude included in Pro 3', label: 'Anthropic API key', pattern: /^sk-ant-[A-Za-z0-9_-]{20,}$/,
    help: 'console.anthropic.com → API keys → Create key (sk-ant-…). Set a monthly spend limit there as well.' },
  { name: 'QWEN_API_KEY', group: 'Find-a-lawyer assistant (Qwen)', label: 'Qwen API key', pattern: /^sk-[A-Za-z0-9_-]{16,}$/,
    help: 'Alibaba Cloud Model Studio (DashScope, international) → API keys (sk-…). The portal uses qwen-plus by default; QWEN_BASE and QWEN_MODEL in the env file change the endpoint or model (any OpenAI-compatible Qwen host, e.g. OpenRouter).' },
];
const byName = new Map(CATALOG.map((c) => [c.name, c]));

const kek = () => crypto.createHash('sha256').update(`platform-secrets:${process.env.SESSION_SECRET || 'dev-only'}`).digest();
function seal(name, plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', kek(), iv);
  c.setAAD(Buffer.from(name)); // a sealed value cannot be moved to another name
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `s1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${enc.toString('base64')}`;
}
function unseal(name, sealed) {
  const [v, iv, tag, enc] = String(sealed || '').split(':');
  if (v !== 's1') return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', kek(), Buffer.from(iv, 'base64'));
    d.setAAD(Buffer.from(name)); d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8');
  } catch { return null; }
}

let pool = null;
const cache = new Map(); // name -> plain value from the database
let meta = new Map(); // name -> { updated_at, updated_by, last4, broken }
export async function ensureSecrets(p) {
  pool = p;
  await pool.query(`CREATE TABLE IF NOT EXISTS psecrets (k VARCHAR(60) PRIMARY KEY, v TEXT NOT NULL, last4 VARCHAR(8), updated_by INT,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await reload();
  setInterval(() => reload().catch(() => {}), 60_000).unref(); // another process of this portal may have changed one
}
export async function reload() {
  if (!pool) return;
  const [rows] = await pool.query('SELECT k, v, last4, updated_by, updated_at FROM psecrets');
  const m = new Map();
  cache.clear();
  for (const r of rows) {
    const plain = byName.has(r.k) ? unseal(r.k, r.v) : null;
    if (plain) cache.set(r.k, plain);
    m.set(r.k, { updated_at: r.updated_at, updated_by: r.updated_by, last4: r.last4, broken: !plain });
  }
  meta = m;
}
/* the value to use: saved in the browser, else the env file */
export const secret = (name) => cache.get(name) || process.env[name] || '';

export function listSecrets() {
  return CATALOG.map((c) => {
    const m = meta.get(c.name), env = Boolean(process.env[c.name]);
    return { name: c.name, group: c.group, label: c.label, help: c.help, set: Boolean(cache.get(c.name) || env),
      source: cache.get(c.name) ? 'saved' : env ? 'env' : null, last4: cache.get(c.name) ? m.last4 : env ? process.env[c.name].slice(-4) : null,
      updated_at: m ? m.updated_at : null, updated_by: m ? m.updated_by : null, unreadable: Boolean(m && m.broken) };
  });
}
export function validate(name, value) {
  const c = byName.get(name);
  if (!c) return 'notFound';
  const v = String(value || '').trim();
  if (!v || v.length > 400 || /\s/.test(v)) return 'secretFormat';
  if (!c.pattern.test(v)) return 'secretFormat';
  return null;
}
export async function saveSecret(name, value, by) {
  const v = String(value).trim();
  await pool.query('INSERT INTO psecrets (k, v, last4, updated_by) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v), last4 = VALUES(last4), updated_by = VALUES(updated_by)',
    [name, seal(name, v), v.slice(-4), by || null]);
  await reload();
}
export async function clearSecret(name) {
  await pool.query('DELETE FROM psecrets WHERE k = ?', [name]);
  await reload();
}
export const isSecretName = (name) => byName.has(name);
