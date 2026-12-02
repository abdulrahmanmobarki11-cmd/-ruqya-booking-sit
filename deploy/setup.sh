#!/usr/bin/env bash
# تجهيز المنصة وتشغيلها على خادم Ubuntu جديد بأمر واحد:
#   sudo bash deploy/setup.sh
# يثبّت Docker إن لم يكن موجودًا، وينشئ ملف .env بأسرار عشوائية جديدة، ثم يبني ويشغّل كل الخدمات.
# آمن للتكرار: لا يغيّر .env الموجود، ويعيد البناء بآخر نسخة من الكود.
set -euo pipefail
cd "$(dirname "$0")/.."

say() { printf '\n== %s\n' "$1"; }

if ! command -v docker >/dev/null 2>&1; then
  say "تثبيت Docker (من موقعه الرسمي)"
  curl -fsSL https://get.docker.com | sh
fi

if ! command -v rclone >/dev/null 2>&1 || ! command -v openssl >/dev/null 2>&1; then
  say "تثبيت rclone وopenssl (للنسخ الاحتياطي خارج الخادم)"
  apt-get update -qq && apt-get install -y -qq rclone openssl
fi

# خادم بذاكرة أقل من 3 جيجابايت: ذاكرة تبديل 2 جيجابايت حتى لا يفشل بناء الموقع لنفاد الذاكرة
MEM_MB="$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)"
if [ "${MEM_MB}" -lt 3000 ] && [ "$(swapon --noheadings | wc -l)" -eq 0 ] && [ ! -f /swapfile ]; then
  say "إنشاء ذاكرة تبديل 2 جيجابايت"
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

set_kv() { # set_kv KEY VALUE  — يضبط قيمة في .env
  if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
}

if [ ! -f .env ]; then
  say "إنشاء ملف الإعدادات .env"
  cp deploy/server.env.example .env
  chmod 600 .env
  read -rp "نطاق واجهة العميل (مثل booking.example.com) — اتركه فارغًا لاستخدام عنوان الخادم مؤقتًا: " DOMAIN_IN
  if [ -z "${DOMAIN_IN}" ]; then
    IP="$(curl -fsS https://ifconfig.me || true)"
    if [ -z "${IP}" ]; then echo "تعذّر معرفة عنوان الخادم؛ اكتب النطاق يدويًا في .env ثم أعد التشغيل."; exit 1; fi
    DOMAIN_IN="${IP}.sslip.io"
  fi
  set_kv DOMAIN "${DOMAIN_IN}"
  case "${DOMAIN_IN}" in
    *.sslip.io) SUGGEST="coordinator.${DOMAIN_IN}" ;;
    *.*.*) SUGGEST="coordinator.${DOMAIN_IN#*.}" ;;
    *) SUGGEST="coordinator.${DOMAIN_IN}" ;;
  esac
  read -rp "نطاق واجهة المنسق [${SUGGEST}]: " COORD_IN
  set_kv COORDINATOR_DOMAIN "${COORD_IN:-$SUGGEST}"
  set_kv POSTGRES_PASSWORD "$(openssl rand -hex 24)"
  set_kv APP_ENCRYPTION_KEY "$(openssl rand -base64 32)"
  set_kv CRON_SECRET "$(openssl rand -hex 32)"
  set_kv BACKUP_PASSPHRASE "$(openssl rand -hex 32)"
  echo "تم إنشاء .env (احتفظ بنسخة منه في مكان آمن: بدون APP_ENCRYPTION_KEY لا يمكن قراءة أرقام الهوية المشفّرة)."
fi

# ملف .env قديم بلا كلمة تشفير النسخ: أضفها دون المساس بباقي القيم
if ! grep -q '^BACKUP_PASSPHRASE=.' .env; then set_kv BACKUP_PASSPHRASE "$(openssl rand -hex 32)"; fi
chmod 600 .env

mkdir -p backups backups/pre-restore
# النسخ المحلية فيها أسماء وأرقام جوال غير مشفّرة (أرقام الهوية مشفّرة): للمدير root فقط
chmod 700 backups backups/pre-restore
# نسخة خارجية يومية 3:17 فجرًا بتوقيت الخادم (لا تعمل حتى يُضبط OFFSITE_REMOTE؛ وتظهر النتيجة في «جاهزية الحجز»)
printf 'SHELL=/bin/bash\n17 3 * * * root cd %s && bash deploy/backup-offsite.sh >> /var/log/ruqya-offsite.log 2>&1\n' "$(pwd)" > /etc/cron.d/ruqya-offsite
chmod 644 /etc/cron.d/ruqya-offsite
say "بناء الموقع وتشغيله (قد يستغرق بضع دقائق أول مرة)"
docker compose up -d --build

DOMAIN_NOW="$(grep '^DOMAIN=' .env | cut -d= -f2-)"
COORD_NOW="$(grep '^COORDINATOR_DOMAIN=' .env | cut -d= -f2-)"
say "تم التشغيل"
cat <<MSG
رابط العميل:     https://${DOMAIN_NOW}
رابط المنسق:     https://${COORD_NOW}   (يتطلب تسجيل الدخول والتحقق الثنائي)

الخطوة التالية — إنشاء حساب المنسق (تُطبع كلمة مرور قوية مرة واحدة):
  docker compose exec app npm run user:create -- --email you@example.com --name "اسم المنسق"

النسخ خارج الخادم: اضبط OFFSITE_REMOTE في .env بعد «rclone config»، ثم:
  sudo bash deploy/backup-offsite.sh && sudo bash deploy/restore.sh --test

متابعة السجلات:  docker compose logs -f app
تحديث بعد تعديل الكود:  git pull && sudo bash deploy/setup.sh
MSG
