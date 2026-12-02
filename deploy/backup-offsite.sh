#!/usr/bin/env bash
# نسخة احتياطية مشفّرة خارج الخادم (قاعدة البيانات + الإيصالات المشفّرة)، ثم رفعها عبر rclone.
#   sudo bash deploy/backup-offsite.sh
# يُشغَّل يوميًا تلقائيًا عبر /etc/cron.d/ruqya-offsite (يضبطه deploy/setup.sh).
# يتطلب في .env:
#   BACKUP_PASSPHRASE  — كلمة تشفير النسخ (يولّدها setup.sh). احفظ نسخة منها خارج الخادم: بدونها لا تُفتح النسخ.
#   OFFSITE_REMOTE     — وجهة rclone خارج الخادم، مثل  mybackup:ruqya-backups  (تُعدّ بالأمر: rclone config)
#   OFFSITE_KEEP_DAYS  — اختياري (افتراضي 30): تُحذف من الوجهة النسخ الأقدم من ذلك.
# لا يُضمَّن .env في النسخة عمدًا: احفظه (وفيه APP_ENCRYPTION_KEY) في مدير كلمات مرور أو مكان آمن منفصل.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077

envval() { { grep -E "^$1=" .env || true; } | tail -n1 | cut -d= -f2- | sed -e 's/^["'\'']//' -e 's/["'\'']$//'; }
[ -f .env ] || { echo "لا يوجد .env — شغّل deploy/setup.sh أولًا."; exit 1; }
BACKUP_PASSPHRASE="${BACKUP_PASSPHRASE:-$(envval BACKUP_PASSPHRASE)}"
OFFSITE_REMOTE="${OFFSITE_REMOTE:-$(envval OFFSITE_REMOTE)}"
KEEP_DAYS="${OFFSITE_KEEP_DAYS:-$(envval OFFSITE_KEEP_DAYS)}"; KEEP_DAYS="${KEEP_DAYS:-30}"
[ -n "${BACKUP_PASSPHRASE}" ] || { echo "BACKUP_PASSPHRASE غير مضبوط في .env"; exit 1; }
[ -n "${OFFSITE_REMOTE}" ] || { echo "OFFSITE_REMOTE غير مضبوط في .env — النسخ خارج الخادم غير مفعّل (انظر DEPLOY.md)."; exit 1; }
command -v rclone >/dev/null || { echo "rclone غير مثبّت: apt-get install -y rclone"; exit 1; }
export BACKUP_PASSPHRASE

STAMP="$(date -u +%Y%m%d-%H%M%S)"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
NAME="ruqya-${STAMP}.tar.enc"

echo "== تصدير قاعدة البيانات"
docker compose exec -T db pg_dump -U ruqya -d ruqya -Fc > "$WORK/db.dump"
[ -s "$WORK/db.dump" ] || { echo "فشل تصدير قاعدة البيانات"; exit 1; }

echo "== نسخ ملفات الإيصالات (مشفّرة أصلًا)"
docker compose exec -T app tar -C /app/storage/uploads -cf - . > "$WORK/uploads.tar"

printf 'created=%s\nsource=%s\n' "$STAMP" "$(hostname)" > "$WORK/MANIFEST"
(cd "$WORK" && sha256sum db.dump uploads.tar >> MANIFEST)

echo "== التشفير (AES-256 بكلمة BACKUP_PASSPHRASE)"
tar -C "$WORK" -cf - MANIFEST db.dump uploads.tar \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$WORK/$NAME"

echo "== الرفع إلى ${OFFSITE_REMOTE}"
rclone copyto "$WORK/$NAME" "${OFFSITE_REMOTE%/}/$NAME"
# تحقق أن الملف وصل بالحجم نفسه
LOCAL_SIZE="$(stat -c %s "$WORK/$NAME")"
REMOTE_SIZE="$(rclone size --json "${OFFSITE_REMOTE%/}/$NAME" | sed -n 's/.*"bytes":\([0-9]*\).*/\1/p')"
[ "$LOCAL_SIZE" = "$REMOTE_SIZE" ] || { echo "حجم الملف في الوجهة لا يطابق (${REMOTE_SIZE} ≠ ${LOCAL_SIZE})"; exit 1; }
rclone delete --min-age "${KEEP_DAYS}d" --include 'ruqya-*.tar.enc' "${OFFSITE_REMOTE%/}" || true

docker compose exec -T app npm run -s backup:record -- offsite "$NAME"
echo "تم: ${NAME} ($(numfmt --to=iec "$LOCAL_SIZE" 2>/dev/null || echo "$LOCAL_SIZE bytes"))"
