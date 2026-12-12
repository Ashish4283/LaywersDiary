/*
 * AI for drafting (Pro 3): each advocate brings their own key for an AI provider. The key is kept encrypted
 * (AES-256-GCM, key derived from SESSION_SECRET) and never leaves the server again — not to the browser, not in exports.
 * Every call is made from the server. Providers: OpenAI-compatible APIs, plus Anthropic's own Messages API.
 */
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { secret as storedSecret } from './secrets.js';

export const PROVIDERS = {
  groq: { name: 'Groq', base: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b' },
  openrouter: { name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', model: 'openai/gpt-oss-120b' },
  gemini: { name: 'Google Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' },
  openai: { name: 'OpenAI', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  anthropic: { name: 'Anthropic Claude', base: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5-5', native: 'anthropic' },
  mistral: { name: 'Mistral', base: 'https://api.mistral.ai/v1', model: 'mistral-small-latest' },
  other: { name: 'Other (OpenAI-compatible)', base: null, model: '' },
};

const secret = () => crypto.createHash('sha256').update(`ai-keys:${process.env.SESSION_SECRET || 'dev-only'}`).digest();
export function sealKey(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', secret(), iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${enc.toString('base64')}`;
}
export function openKey(sealed) {
  const [v, iv, tag, enc] = String(sealed || '').split(':');
  if (v !== 'v1') return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', secret(), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8');
  } catch { return null; }
}

// "Other": an https address on the public internet only (the server must not be pointed at itself or the local network)
const privateIp = (ip) => (net.isIPv6(ip) ? /^(::1|::|fc|fd|fe80|::ffff:(127|10|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\.)/i.test(ip)
  : /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(ip));
export async function checkBase(url) {
  let u;
  try { u = new URL(url); } catch { return 'aiBadUrl'; }
  if (u.protocol !== 'https:' || u.username || u.password) return 'aiBadUrl';
  try {
    const addrs = await dns.lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => privateIp(a.address))) return 'aiBadUrl';
  } catch { return 'aiBadUrl'; }
  return null;
}
// LAWSAP_AI_BASE: tests only, to point the included AI at a fake server instead of Anthropic
const baseOf = (cfg) => String(cfg.included && process.env.LAWSAP_AI_BASE ? process.env.LAWSAP_AI_BASE
  : cfg.provider === 'other' ? cfg.base_url : PROVIDERS[cfg.provider].base).replace(/\/+$/, '');

/** The provider's own words when it refuses, so the advocate sees "no credit left" rather than "failed". */
async function fail(r) {
  let msg = '';
  try {
    const j = await r.json();
    const e = Array.isArray(j) ? j[0]?.error : j.error ?? j.detail ?? j;
    msg = typeof e === 'string' ? e : e?.message || j.message || '';
  } catch { /* not JSON */ }
  const wait = Number(r.headers.get('retry-after')) || null;
  const err = new Error(String(msg || `HTTP ${r.status}`).slice(0, 300));
  err.status = r.status; err.wait = wait;
  throw err;
}
async function call(cfg, key, path, body) {
  const anth = PROVIDERS[cfg.provider].native === 'anthropic';
  const headers = anth ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : { Authorization: `Bearer ${key}` };
  if (cfg.provider === 'openrouter') Object.assign(headers, { 'HTTP-Referer': 'https://law.creative4ai.com', 'X-Title': "LawSap" });
  if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(`${baseOf(cfg)}${path}`, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
    redirect: 'error', signal: AbortSignal.timeout(body ? 120_000 : 20_000) });
  if (!r.ok) await fail(r);
  return r.json();
}

/** The models this key may use (chat models only, as far as the list tells). */
export async function listModels(cfg, key) {
  const j = await call(cfg, key, '/models');
  const skip = /whisper|tts|embed|guard|moderation|ocr|image|dall-e|audio|transcribe|realtime|orpheus|rerank|safeguard|vision-preview|search/i;
  return [...new Set((j.data || j.models || []).map((m) => String(m.id || m.name || '').replace(/^models\//, '')).filter((id) => id && !skip.test(id)))].sort().slice(0, 400);
}

/* ------------------------------------------------ AI included in Pro 3 --- */
// LawSap's own Anthropic key (LAWSAP_AI_KEY in the portal's env file, never in git). With it, a Pro 3 chamber can draft with
// Claude the moment its payment is verified, with no key of its own, up to a monthly allowance of tokens.
// Prices are Anthropic's list prices in US dollars per million tokens (input, output), checked 2026-11-03.
export const PRICES = { 'claude-haiku-5-5': [0.10, 0.50], 'claude-sonnet-5-5': [2, 10], 'claude-opus-5-5': [4, 20] };
export const INCLUDED = {
  model: process.env.LAWSAP_AI_MODEL || 'claude-sonnet-5-5',
  monthTokens: Number(process.env.LAWSAP_AI_MONTH_TOKENS) || 500_000, // per chamber per calendar month
  dayTokens: Number(process.env.LAWSAP_AI_DAY_TOKENS) || 100_000, // per person per day, so one person cannot use the month up
};
export const includedKey = () => storedSecret('LAWSAP_AI_KEY');
export const includedCfg = () => ({ provider: 'anthropic', base_url: null, model: INCLUDED.model, included: true });
/** what a call cost, in millionths of a US dollar (0 when the price is not known, e.g. the chamber's own key) */
export function costMicro(model, u) {
  const p = PRICES[model];
  if (!p || !u) return 0;
  return Math.round((u.input || 0) * p[0] + (u.output || 0) * p[1]);
}

/** One reply from the model: system instructions + the advocate's request. Returns { text, usage: { input, output } }. */
export async function complete(cfg, key, system, user, maxTokens = 2500) {
  if (PROVIDERS[cfg.provider].native === 'anthropic') {
    const body = { model: cfg.model, max_tokens: cfg.included ? 8000 : maxTokens, system, messages: [{ role: 'user', content: user }] };
    // included allowance: keep thinking short, so the allowance goes on drafts
    if (cfg.included) body.output_config = { effort: 'low' };
    const j = await call(cfg, key, '/messages', body);
    const u = j.usage || {};
    return { text: (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim(),
      usage: { input: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), output: u.output_tokens || 0 } };
  }
  const j = await call(cfg, key, '/chat/completions', { model: cfg.model, max_tokens: maxTokens, temperature: 0.3,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }] });
  const m = j.choices?.[0]?.message || {};
  return { text: String(Array.isArray(m.content) ? m.content.map((p) => p.text || '').join('') : m.content || '').trim(),
    usage: { input: j.usage?.prompt_tokens || 0, output: j.usage?.completion_tokens || 0 } };
}
