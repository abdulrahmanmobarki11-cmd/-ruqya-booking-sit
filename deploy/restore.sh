#!/usr/bin/env bash
# استعادة نسخة احتياطية مشفّرة (من deploy/backup-offsite.sh).
#
#   sudo bash deploy/restore.sh --test [ملف.tar.enc]
#       اختبار آمن: يجلب آخر نسخة من OFFSITE_REMOTE (أو الملف المحدد)، يفك تشفيرها ويتحقق من سلامتها،
#       ويستعيدها في قاعدة مؤقتة (ruqya_restore_test) ويقارن أعداد السجلات بالقاعدة الحية، ثم يحذف القاعدة المؤقتة.
#       لا يمس البيانات الحية. عند النجاح يُسجَّل في «جاهزية الحجز».
#
#   sudo bash deploy/restore.sh --apply <ملف.tar.enc>
#       استعادة فعلية فوق البيانات الحية (بعد كارثة أو على خادم جديد). يطلب تأكيدًا مكتوبًا،
#       ويحفظ قبلها نسخة من الحالة الحالية (قاعدة البيانات + ملفات الإيصالات) في backups/pre-restore/
#       (مجلد لا تحذف منه خدمة النسخ اليومية شيئًا).
#       على خادم جديد: ضع .env الأصلي (بنفس APP_ENCRYPTION_KEY وBACKUP_PASSPHRASE) ثم شغّل setup.sh ثم هذا الأمر.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077

MODE="${1:-}"; FILE="${2:-}"
case "$MODE" in --test|--apply) ;; *) sed -n '2,13p' "$0"; exit 2 ;; esac
envval() { { grep -E "^$1=" .env || true; } | tail -n1 | cut -d= -f2- | sed -e 's/^["'\'']//' -e 's/["'\'']$//'; }
[ -f .env ] || { echo "لا يوجد .env"; exit 1; }
BACKUP_PASSPHRASE="${BACKUP_PASSPHRASE:-$(envval BACKUP_PASSPHRASE)}"
OFFSITE_REMOTE="${OFFSITE_REMOTE:-$(envval OFFSITE_REMOTE)}"
[ -n "$BACKUP_PASSPHRASE" ] || { echo "BACKUP_PASSPHRASE غير مضبوط"; exit 1; }
export BACKUP_PASSPHRASE

WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT

if [ -z "$FILE" ]; then
  [ "$MODE" = "--test" ] || { echo "حدّد ملف النسخة مع --apply"; exit 2; }
  [ -n "$OFFSITE_REMOTE" ] || { echo "OFFSITE_REMOTE غير مضبوط ولم يُحدَّد ملف"; exit 1; }
  LATEST="$(rclone lsf --include 'ruqya-*.tar.enc' "${OFFSITE_REMOTE%/}" | sort | tail -n1)"
  [ -n "$LATEST" ] || { echo "لا توجد نسخ في ${OFFSITE_REMOTE}"; exit 1; }
  echo "== جلب آخر نسخة خارجية: $LATEST"
  rclone copyto "${OFFSITE_REMOTE%/}/$LATEST" "$WORK/$LATEST"
  FILE="$WORK/$LATEST"
fi
[ -f "$FILE" ] || { echo "الملف غير موجود: $FILE"; exit 1; }

echo "== فك التشفير والتحقق من السلامة"
mkdir "$WORK/x"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$FILE" | tar -C "$WORK/x" -xf -
(cd "$WORK/x" && tail -n +3 MANIFEST | sha256sum -c --quiet) || { echo "فشل التحقق من سلامة الملفات"; exit 1; }
RECEIPTS="$(tar -tf "$WORK/x/uploads.tar" | grep -c '^\./receipts/.\+' || true)"

if [ "$MODE" = "--test" ]; then
  DB=ruqya_restore_test
  # احذف القاعدة المؤقتة (وفيها بيانات مستعادة) حتى إن فشل الاختبار في منتصفه
  trap 'docker compose exec -T db dropdb -U ruqya --if-exists "$DB" >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT
  docker compose exec -T db dropdb -U ruqya --if-exists "$DB"
  docker compose exec -T db createdb -U ruqya "$DB"
  docker compose exec -T db pg_restore -U ruqya -d "$DB" --no-owner --exit-on-error < "$WORK/x/db.dump"
  count() { docker compose exec -T db psql -U ruqya -d "$1" -tAc "select (select count(*) from users)||'/'||(select count(*) from bookings)||'/'||(select count(*) from patients)||'/'||(select count(*) from payment_receipts)||'/'||(select count(*) from settings)"; }
  RESTORED="$(count "$DB" | tr -d '[:space:]')"
  LIVE="$(count ruqya | tr -d '[:space:]')"
  docker compose exec -T db dropdb -U ruqya "$DB"
  echo "السجلات (منسقون/حجوزات/مرضى/إيصالات/إعدادات): المستعادة ${RESTORED} — الحية الآن ${LIVE}"
  echo "ملفات إيصالات في النسخة: ${RECEIPTS}"
  [ -n "$RESTORED" ] || { echo "فشلت قراءة القاعدة المستعادة"; exit 1; }
  # النسخة أقدم من الحالة الحية، فقد تكون الأعداد الحية أكبر؛ أما المستعادة فيجب ألا تكون فارغة إن كانت الحية غير فارغة.
  if [ "${RESTORED%%/*}" = "0" ] && [ "${LIVE%%/*}" != "0" ]; then echo "القاعدة المستعادة بلا حسابات منسقين — النسخة غير صالحة"; exit 1; fi
  docker compose exec -T app npm run -s backup:record -- restore-test "$(basename "$FILE"): سجلات ${RESTORED} (الحية ${LIVE})، إيصالات ${RECEIPTS}"
  echo "نجح اختبار الاستعادة. البيانات الحية لم تُمس."
  exit 0
fi

echo "تحذير: ستُستبدل قاعدة البيانات الحية وملفات الإيصالات بمحتوى: $(basename "$FILE")"
read -rp "اكتب RESTORE للمتابعة: " OK
[ "$OK" = "RESTORE" ] || { echo "أُلغي."; exit 1; }
PRE="backups/pre-restore/$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$PRE"
docker compose exec -T db pg_dump -U ruqya -d ruqya -Fc > "$PRE/db.dump"
docker compose exec -T app tar -C /app/storage/uploads -cf - . > "$PRE/uploads.tar"
[ -s "$PRE/db.dump" ] && [ -s "$PRE/uploads.tar" ] || { echo "تعذّر حفظ الحالة الحالية — أُلغيت الاستعادة دون أي تغيير."; exit 1; }
echo "حُفظت الحالة الحالية في $PRE (للتراجع عند الحاجة)."
docker compose stop app cron
docker compose exec -T db pg_restore -U ruqya -d ruqya --clean --if-exists --no-owner --exit-on-error < "$WORK/x/db.dump"
docker compose run --rm --no-deps -T --entrypoint sh app -c 'rm -rf /app/storage/uploads/* && tar -C /app/storage/uploads -xf -' < "$WORK/x/uploads.tar"
docker compose start app cron
echo "تمت الاستعادة. تحقق من لوحة المنسق، وأن APP_ENCRYPTION_KEY في .env هو نفسه وقت أخذ النسخة."
