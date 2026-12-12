# The Lawyer's Diary: production platform

The demo (law.creative4ai.com, `DEMO_MODE=on`) stays as it is. Production is a second copy of the same code
running with `PLATFORM=on` on its own subdomain, its own port and its own databases.

| | Demo | Production |
|---|---|---|
| Address | law.creative4ai.com | `PROD_DOMAIN` (to choose) |
| Service | `lawyers-diary` (port 4100) | `lawyers-diary-prod` (port 4200) |
| Env file | `/etc/lawyers-diary.env` | `/etc/lawyers-diary-prod.env` |
| Databases | `lawyers_diary` | `ld_platform` + one `ld_t_<n>` per chamber |
| Uploads | `/var/lib/lawyers-diary/uploads` | `/var/lib/lawyers-diary-prod/uploads/t<n>` |

## How production works
- `/home`: homepage with features, prices (set by the administrator) and "Watch demo".
- `/register`: the head of chamber registers and accepts the terms. Every document is fingerprinted (SHA-256) and stored with the time, IP address and browser.
- `/account`: the head of chamber pays (UPI QR or bank transfer, then enters the UTR), renews, exports everything (zip) and permanently deletes the chamber.
- `/admin`: the administrator checks payments. The first verified payment creates the chamber's own database.
- `/`: the diary itself. Signed-out visitors are sent to `/home`.
- No SMS anywhere. Mobile-code sign-in is switched off outside the demo.
- When the paid period ends plus `GRACE_DAYS` (3), the diary answers 402. Profile, export and deletion still work.

## Env file (`/etc/lawyers-diary-prod.env`, mode 640 root:lawdiary)
```
PORT=4200
DEMO_MODE=off
PLATFORM=on
PLATFORM_DB=ld_platform
TENANT_DB_PREFIX=ld_t_
UPLOAD_DIR=/var/lib/lawyers-diary-prod/uploads
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=lawdiaryprod
DB_PASS=<generated>
SESSION_SECRET=<generated, 64 chars, different from the demo's>
GRACE_DAYS=3
# SMTP_* and VAPID_* as for the demo, but with a real mailbox (no DEMO_MAIL_SINK)
```

## Database user (it creates and drops the chambers' databases, and nothing else)
```sql
CREATE DATABASE IF NOT EXISTS ld_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'lawdiaryprod'@'localhost' IDENTIFIED BY '<generated>';
GRANT ALL PRIVILEGES ON `ld_platform`.* TO 'lawdiaryprod'@'localhost';
GRANT ALL PRIVILEGES ON `ld\_t\_%`.* TO 'lawdiaryprod'@'localhost';
```

## nginx
Copy `nginx-production.conf`, replace `PROD_DOMAIN`, then run `certbot --nginx -d PROD_DOMAIN`.

## First administrator
```
cd /var/www/lawyers-diary-prod/app && set -a && . /etc/lawyers-diary-prod.env && set +a && node make-admin.js you@creative4ai.com "Your name"
```
It prints a one-time password. Sign in at `/account`, open `/admin`, and set the prices, UPI ID, bank details and support email.

## Checks (local or staging, never against live chambers)
- `node tools/platform-test.mjs <url>` (48 checks; needs `ADMIN_EMAIL` and `ADMIN_PASSWORD`)
- `node tools/real-test.mjs <url>` (single-chamber mode)
- `node tools/api-test.mjs <demo url>` (demo; it resets the demo)

## Before going live
- Fill in every `[BRACKET]` in `public/legal/terms.html`: company name, CIN/GSTIN, address, city for the courts and arbitration, grievance officer, emails, the 3/30/90-day periods. Then update the DPA, Privacy Policy and Subprocessors, which still say "draft".
- Have counsel review the agreements.
- Backups: nightly `mysqldump` of `ld_platform` and every `ld_t_*`, plus the uploads folder, encrypted, kept 30 days (Terms 17.3).
