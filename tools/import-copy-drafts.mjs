// Copies certified-copy drafts (with the person's own offices, templates and favourite offices)
// exported from the demo into one person's account in a production chamber.
//   PLATFORM=on node tools/import-copy-drafts.mjs <chamberId> <email or user id> <export.json>
// The export holds { requests, offices, templates, favs } as written by the demo export query.
// Own offices get new ids, so every "own.<old>" key is rewritten to the new one.
import fs from 'node:fs';
import { pool, inTenant, closeTenantPool } from '../server/db.js';

const [tenant, email, file] = process.argv.slice(2);
if (!tenant || !email || !file) { console.error('usage: import-copy-drafts.mjs <chamberId> <email or user id> <export.json>'); process.exit(2); }
const src = JSON.parse(fs.readFileSync(file, 'utf8'));

await inTenant(tenant, async () => {
  const [[u]] = await pool.query(/^\d+$/.test(email) ? 'SELECT id, name FROM users WHERE id = ?' : 'SELECT id, name FROM users WHERE email = ?', [email]);
  if (!u) throw new Error(`no user ${email} in chamber ${tenant}`);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const map = {};
    for (const o of src.offices || []) {
      const [r] = await conn.query('INSERT INTO copy_offices (created_by, data, created_at) VALUES (?, ?, ?)', [u.id, o.data, o.created_at]);
      map[`own.${o.id}`] = `own.${r.insertId}`;
    }
    const remap = (s) => (s == null ? s : String(s).replace(/own\.\d+/g, (k) => map[k] || k));
    for (const t of src.templates || [])
      await conn.query('INSERT INTO copy_templates (user_id, name, office_key, data, created_at) VALUES (?, ?, ?, ?, ?)', [u.id, t.name, remap(t.office_key), remap(t.data), t.created_at]);
    for (const k of src.favs || [])
      await conn.query('INSERT IGNORE INTO copy_favs (user_id, office_key) VALUES (?, ?)', [u.id, remap(k)]);
    for (const q of src.requests || [])
      await conn.query('INSERT INTO copy_requests (user_id, office_key, title, data, created_at, updated_at, fee, costs, payee_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [u.id, remap(q.office_key), q.title, remap(q.data), q.created_at, q.updated_at, q.fee, q.costs, q.payee_name]);
    await conn.commit();
    console.log(`chamber ${tenant}, ${u.name}: ${src.requests?.length || 0} drafts, ${src.offices?.length || 0} offices, ${src.templates?.length || 0} templates, ${src.favs?.length || 0} favourites`);
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
});
await closeTenantPool(Number(tenant));
process.exit(0);
