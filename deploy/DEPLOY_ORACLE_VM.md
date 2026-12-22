# Biga Meslek Yüksekokulu — Sınav Planlama Paneli
## Oracle Cloud Ubuntu VM (`92.6.57.145`) İzole Kurulum Rehberi

Bu kurulum rehberi, sunucuda halihazırda çalışan **KYKTagram** (port `3000`, `kyktagram.duckdns.org`, kendi PM2 süreci ve veritabanı) ile **sıfır çakışma** olacak şekilde hazırlanmıştır.

### İzolasyon Kuralları
- **Klasör:** `~/sinav-panel` (KYKTagram klasörüne dokunulmaz)
- **PM2 Süreç Adı:** `sinav-panel`
- **Dinleme Adresi:** Yalnızca `127.0.0.1:3001` (dış güvenlik duvarında `3001` portu açılmaz)
- **Alan Adı:** `https://biga-sinav.duckdns.org` → `http://127.0.0.1:3001`
- **Derleme:** Düşük RAM'li VM'de bellek hatası almamak için `npm run build` **yerel bilgisayarda veya GitHub Actions'ta** alınır; sunucuya derlenmiş `shared/dist`, `server/dist` ve `client/dist` klasörleri gönderilir.

---

### 1. Yerelde Derleme ve Sunucuya Gönderme
Yerel makinenizde proje kökünde:
```bash
npm ci
npm run build
rsync -avz --exclude node_modules --exclude data --exclude .env \
  ./ ubuntu@92.6.57.145:~/sinav-panel/
```

### 2. Sunucuda İlk Kurulum (SSH ile `92.6.57.145`)
```bash
cd ~/sinav-panel
mkdir -p data/backups data/archives logs

# Üretim bağımlılıkları (sadece server/shared)
npm ci --omit=dev

# Ortam değişkenlerini oluşturun
cp .env.example .env
nano .env
# SESSION_SECRET için güçlü rastgele bir değer girin (ör. openssl rand -hex 32)
# NODE_ENV=production ve COOKIE_SECURE=true yapın.
```

### 3. PM2 ile Başlatma (KYKTagram'a Dokunmadan)
```bash
pm2 start deploy/ecosystem.config.cjs
pm2 save
pm2 status   # hem kyktagram hem sinav-panel 'online' görünmelidir
curl -s http://127.0.0.1:3001/api/health
```

### 4. Nginx + Let's Encrypt HTTPS Kurulumu
> DuckDNS panelinde `biga-sinav.duckdns.org` kaydını `92.6.57.145` IP'sine yönlendirin.

```bash
sudo cp deploy/nginx-biga-sinav.conf /etc/nginx/sites-available/biga-sinav
sudo ln -s /etc/nginx/sites-available/biga-sinav /etc/nginx/sites-enabled/biga-sinav
sudo nginx -t
sudo systemctl reload nginx

# SSL sertifikası al (yalnızca biga-sinav.duckdns.org için)
sudo certbot --nginx -d biga-sinav.duckdns.org
```
*(Nginx yerine Caddy kullanılıyorsa `deploy/Caddyfile.biga-sinav` bloğunu `/etc/caddy/Caddyfile` dosyasına ekleyip `sudo systemctl reload caddy` çalıştırın.)*

### 5. Otomatik Günlük SQLite Yedeği (Cron)
```bash
chmod +x ~/sinav-panel/deploy/backup.sh
(crontab -l 2>/dev/null; echo "0 3 * * * $HOME/sinav-panel/deploy/backup.sh >> $HOME/sinav-panel/logs/backup.log 2>&1") | crontab -
```
