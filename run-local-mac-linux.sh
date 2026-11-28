#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
echo "========================================================"
echo "  جاري تشغيل منصة الكتاب الصوتي: بصيرة تتحدى الظلام"
echo "  الرابط: http://localhost:8080"
echo "  اضغط Ctrl+C لإيقاف الخادم"
echo "========================================================"
if command -v open >/dev/null 2>&1; then
  (sleep 1 && open "http://localhost:8080") &
elif command -v xdg-open >/dev/null 2>&1; then
  (sleep 1 && xdg-open "http://localhost:8080") &
fi
python3 -m http.server 8080
