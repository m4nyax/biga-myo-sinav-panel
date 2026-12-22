# Biga Meslek Yüksekokulu — Sınav & Akademik Koordinasyon Web Paneli

Çanakkale Onsekiz Mart Üniversitesi **Biga Meslek Yüksekokulu** için geliştirilmiş; çakışmasız sınav takvimi, adil gözetmen dağılımı, Odak-standardı A4 vektörel baskı stüdyosu, sınav haftası evrak üretimi, öğrenci QR portalı ve hoca müsaitlik toplama özelliklerini barındıran tam kapsamlı web paneli.

## Özellikler
- **Kurum Kimliği & 6 Logo Sistemi:** Açık Mod (varsayılan) ve OLED Koyu Mod (`#CCFF00` / `#000000` kontrast kuralı), 6 merkezi logo varlığı (`<BrandLogo />`), Resmi Kurumsal / Odak / Ekonomik Siyah-Beyaz belge temaları.
- **Temel Tanımlar & Excel Aktarım:** Bölümler, Programlar (Sınıf + NÖ/İÖ), Öğretim Elemanları (tıklamalı müsaitlik ızgarası, WhatsApp metni, `.ics`), Dersler (Ortak Ders Grupları, donanım etiketleri), Derslikler (`exam_capacity`), Akademik Takvim (dönem klonlama), Excel/CSV yükleme & yapıştırma, `Ctrl+K` küresel arama, Çöp Kutusu.
- **Saf Planlama Motoru (`shared/src/schedulerEngine.ts`):** 4 kritik + 4 yumuşak kural, kilit (`pin`) ve ortak grup koruyan otomatik dağıtıcı, çoklu salon bölme, boş yer önericisi ve adil gözetmen dağıtıcısı (birim testli).
- **Sınav Stüdyosu & Gözetmen Ekranı:** 3 bölgeli `@dnd-kit` sürükle-bırak takvim, 6 görünüm, Undo/Redo (`Ctrl+Z`/`Y`), taslak karşılaştırma, revizyon vurgusu (`DEĞİŞTİ`), yatay gözetmen yük çubukları ve yedek bulucu.
- **Baskı Stüdyosu & Sınav Evrakları:** 4 şablon, DOM taşma uyarısı, `@media print` vektörel PDF, `exceljs` biçimli `.xlsx`, Türkçe soyad/numara ile öğrenci bölme, yoklama tutanağı, 2'li/4'lü zarf etiketi, görevlendirme yazısı, `rows×cols` oturma krokisi ve WhatsApp/OBS duyuru metni.
- **Canlı Dış Ekranlar:** Öğrenci QR Portalı (`/p/:publicCode`), Şifresiz Hoca Müsaitlik Formu (`/musaitlik/:token`), Evrak & Not Takibi (`/takip`), Haftalık Ders Programı (`/ders-programi`), Roller, Audit Log ve JSON/SQLite yedekleme.

## Hızlı Geliştirme
```bash
npm install
npm test
npm run build
npm start
```

## Oracle Cloud VM (`92.6.57.145`) Kurulumu
Ayrıntılı ve KYKTagram'dan tamamen izole kurulum adımları için [deploy/DEPLOY_ORACLE_VM.md](deploy/DEPLOY_ORACLE_VM.md) dosyasına bakın.
