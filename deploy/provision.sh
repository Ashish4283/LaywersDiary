#!/usr/bin/env bash
# The Lawyer's Diary (demo) - first-time setup and every redeploy on the Creative4AI VPS.
#
# Expects the code in /tmp/ld-deploy/{app,public,deploy} (copied there by scp).
# Secrets (database password, session secret, mailbox password, VAPID keys) are
# generated here once, written straight to /etc/lawyers-diary.env and never printed.
set -euo pipefail

SRC=/tmp/ld-deploy
BASE=/var/www/lawyers-diary
DATA=/var/lib/lawyers-diary
ENVF=/etc/lawyers-diary.env
SITE=/etc/nginx/sites-available/law.creative4ai.com
UNIT=/etc/systemd/system/lawyers-diary.service
rand() { head -c 96 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | cut -c1-"$1"; }

# --- service user and folders (uploads live outside the web root)
id lawdiary >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --no-create-home --shell /usr/sbin/nologin lawdiary
mkdir -p "$BASE/app" "$DATA/uploads"
chown -R lawdiary:lawdiary "$DATA"
chmod 750 "$DATA"

# --- code: the API is read-only to the service user; the static site is replaced whole
cp -a "$SRC/app/." "$BASE/app/"
rm -rf "$BASE/public.new" && cp -a "$SRC/public" "$BASE/public.new"
rm -rf "$BASE/public.old" && { [ -d "$BASE/public" ] && mv "$BASE/public" "$BASE/public.old" || true; }
mv "$BASE/public.new" "$BASE/public"
rm -rf "$BASE/public.old"
chown -R root:root "$BASE/app" "$BASE/public"     # files unpacked from Windows keep a foreign owner otherwise
cd "$BASE/app"
npm install --omit=dev --no-audit --no-fund --loglevel=error

# --- text recognition for scanned paper (Pro 2): Tesseract with English and Hindi
if ! command -v tesseract >/dev/null 2>&1 || ! tesseract --list-langs 2>/dev/null | grep -q '^hin$'; then
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq tesseract-ocr tesseract-ocr-eng tesseract-ocr-hin >/dev/null
fi

# --- once: database, sender mailbox, secrets
if [ ! -f "$ENVF" ]; then
  DBPASS=$(rand 28); SECRET=$(rand 64); MAILPASS=$(rand 20)
  mysql -e "CREATE DATABASE IF NOT EXISTS lawyers_diary CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
            CREATE USER IF NOT EXISTS 'lawdiary'@'localhost' IDENTIFIED BY '$DBPASS';
            ALTER USER 'lawdiary'@'localhost' IDENTIFIED BY '$DBPASS';
            GRANT ALL PRIVILEGES ON lawyers_diary.* TO 'lawdiary'@'localhost';
            FLUSH PRIVILEGES;"
  # the demo's own mailbox: sends the reminder emails and is also where they land (no forwarding)
  if mailuser list 2>/dev/null | grep -q 'diary@creative4ai.com'; then
    mailuser passwd diary "$MAILPASS" >/dev/null
  else
    mailuser add diary "$MAILPASS" >/dev/null
  fi
  read -r VPUB VPRIV < <(node -e "const k=require('web-push').generateVAPIDKeys();console.log(k.publicKey,k.privateKey)")
  umask 077
  cat > "$ENVF" <<EOF
# The Lawyer's Diary (demo) - settings and secrets. Mode 640 root:lawdiary. Do not copy into a repo.
PORT=4100
DEMO_MODE=on
UPLOAD_DIR=$DATA/uploads
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=lawyers_diary
DB_USER=lawdiary
DB_PASS=$DBPASS
SESSION_SECRET=$SECRET
SMTP_HOST=mail.creative4ai.com
SMTP_PORT=587
SMTP_USER=diary@creative4ai.com
SMTP_PASS=$MAILPASS
# every demo email goes here, never to a person; at most DEMO_MAIL_PER_HOUR an hour
DEMO_MAIL_SINK=diary@creative4ai.com
DEMO_MAIL_PER_HOUR=80
VAPID_PUBLIC_KEY=$VPUB
VAPID_PRIVATE_KEY=$VPRIV
VAPID_SUBJECT=mailto:diary@creative4ai.com
EOF
  chown root:lawdiary "$ENVF"
  chmod 640 "$ENVF"
  echo "created $ENVF, database lawyers_diary and mailbox diary@creative4ai.com"
fi

# --- systemd service
install -m 644 "$SRC/deploy/lawyers-diary.service" "$UNIT"
systemctl daemon-reload
systemctl enable lawyers-diary >/dev/null 2>&1
systemctl restart lawyers-diary

# --- nginx: keep a copy of the previous site file, then switch
mkdir -p /root/c4ai-backups
if ! cmp -s "$SRC/deploy/nginx-law.creative4ai.com.conf" "$SITE"; then
  cp -a "$SITE" "/root/c4ai-backups/law.creative4ai.com.nginx.$(date +%Y%m%d-%H%M%S)"
  install -m 644 "$SRC/deploy/nginx-law.creative4ai.com.conf" "$SITE"
  nginx -t
  systemctl reload nginx
  echo "nginx site updated"
fi

# --- private speech recognition for the narrator: Vosk in its own Python environment, small Indian-English
#     and Hindi models (downloaded once), run as its own limited service on 127.0.0.1:4110
ASR=/opt/lawyers-diary-asr
if ! dpkg -s python3-venv >/dev/null 2>&1 || ! command -v unzip >/dev/null 2>&1; then
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq python3-venv unzip >/dev/null
fi
mkdir -p "$ASR/models"
[ -x "$ASR/venv/bin/python" ] || python3 -m venv "$ASR/venv"
"$ASR/venv/bin/pip" install -q --disable-pip-version-check "vosk==0.3.45" "websockets>=13,<16"
fetch_model() {   # name, folder
  if [ ! -d "$ASR/models/$2" ]; then
    curl -fsSL -o "/tmp/$1.zip" "https://alphacephei.com/vosk/models/$1.zip"
    unzip -q -o "/tmp/$1.zip" -d "$ASR/models" && mv "$ASR/models/$1" "$ASR/models/$2" && rm -f "/tmp/$1.zip"
  fi
}
fetch_model vosk-model-small-en-in-0.4 en-in
fetch_model vosk-model-small-hi-0.22 hi
install -m 644 "$SRC/deploy/asr/asr_server.py" "$ASR/asr_server.py"
install -m 644 "$SRC/deploy/asr/lawyers-diary-asr.service" /etc/systemd/system/lawyers-diary-asr.service
chown -R root:root "$ASR"
systemctl daemon-reload
systemctl enable lawyers-diary-asr >/dev/null 2>&1
systemctl restart lawyers-diary-asr

sleep 3
systemctl is-active lawyers-diary
systemctl is-active lawyers-diary-asr
curl -fsS http://127.0.0.1:4100/api/meta | head -c 200; echo
