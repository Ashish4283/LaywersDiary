/**
 * Create or reset a platform administrator (verifies payments, sets prices).
 * On the server:  cd /var/www/lawyers-diary/app && set -a && . /etc/lawyers-diary.env && set +a && node make-admin.js you@example.com "Your Name"
 * The password is generated, printed once, and never stored in plain text.
 */
import crypto from 'node:crypto';
import { ppool, ensurePlatform } from './platform.js';
import { hashPassword } from './util.js';

const [email, name = 'Administrator'] = process.argv.slice(2);
if (!email || !/@/.test(email)) { console.error('usage: node make-admin.js email "Name"'); process.exit(2); }
await ensurePlatform();
const pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
await ppool.query(`INSERT INTO accounts (email, name, password_hash, chamber, plan, status, is_admin) VALUES (?, ?, ?, 'Platform administration', 'pro3', 'active', 1)
  ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), is_admin = 1, status = 'active'`, [email.toLowerCase(), name, hashPassword(pw)]);
console.log(`administrator ${email.toLowerCase()} ready${process.env.ADMIN_PASSWORD ? '' : `; password: ${pw}`}`);
await ppool.end();
process.exit(0);
