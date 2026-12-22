#!/usr/bin/env bash
# Biga Meslek Yüksekokulu — Sınav Planlama Paneli
# Oracle Cloud Ubuntu VM (92.6.57.145) İzole Kurulum & Güncelleme Betiği
# KYKTagram (port 3000 / kyktagram.duckdns.org) kurulumuna KESİNLİKLE dokunmaz.

set -euo pipefail

APP_DIR="$HOME/sinav-panel"
mkdir -p "$APP_DIR/data/backups" "$APP_DIR/data/archives" "$APP_DIR/logs"
cd "$APP_DIR"

echo "==> 1. Üretim bağımlılıkları kuruluyor..."
npm ci --omit=dev

if [ ! -f ".env" ]; then
  echo "==> 2. .env dosyası oluşturuluyor..."
  SECRET="$(openssl rand -hex 32)"
  cat > .env <<EOF
PORT=3001
HOST=127.0.0.1
NODE_ENV=production
DB_PATH=./data/sinav-panel.db
SESSION_SECRET=${SECRET}
COOKIE_SECURE=true
EOF
  chmod 600 .env
else
  echo "==> 2. Mevcut .env korunuyor."
fi

echo "==> 3. PM2 süreci başlatılıyor / yeniden yükleniyor (sinav-panel)..."
if pm2 describe sinav-panel >/dev/null 2>&1; then
  pm2 reload deploy/ecosystem.config.cjs --update-env
else
  pm2 start deploy/ecosystem.config.cjs
fi
pm2 save

echo "==> 4. Sağlık kontrolü (http://127.0.0.1:3001/api/health)..."
sleep 2
curl -fsS http://127.0.0.1:3001/api/health && echo ""

echo "==> 5. Günlük yedekleme betiği yetkilendiriliyor..."
chmod +x "$APP_DIR/deploy/backup.sh"

echo ""
echo "Kurulum tamamlandı! Nginx ve HTTPS için:"
echo "  sudo cp ~/sinav-panel/deploy/nginx-biga-sinav.conf /etc/nginx/sites-available/biga-sinav"
echo "  sudo ln -sf /etc/nginx/sites-available/biga-sinav /etc/nginx/sites-enabled/biga-sinav"
echo "  sudo nginx -t && sudo systemctl reload nginx"
echo "  sudo certbot --nginx -d biga-sinav.duckdns.org"
