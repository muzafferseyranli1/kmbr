# Kumbara

Çocuğun argo alışkanlığını bırakması için ödül/ceza kumbarası. Telefona "ana ekrana ekle" ile kurulan bir web uygulaması (PWA) ve küçük bir Node.js sunucusundan oluşur.

- **Çocuk telefonu:** kumbara, hedef (fotoğraflı), %25/50/75/100 kutlamaları, temiz gün serisi, geçmiş, itiraz, "Ağzımdan kaçtı, kendim söylüyorum" (yarım ceza + o kelimeye 10 dk ceza kilidi).
- **Ebeveyn telefonu (PIN ile):** büyük ceza butonları, 5 sn geri alma, okul notu, bonus, itiraz onayı, "Hediye alındı", haftalık rapor, ayarlar, cihaz bağlama.
- Her gece 00:01'de günlük harçlık eklenir. Sunucu kapalı kalsa bile açıldığında kaçırılan günler eksiksiz eklenir.
- Bildirimler: uygulama açıkken anında (canlı bağlantı), kapalıyken Web Push (Android Chrome).

## Bilgisayarda çalıştırma

Node.js 22.13 veya üstü gerekir (24 önerilir).

```
npm install
npm run build
npm start
```

Tarayıcıda `http://localhost:8080` adresini aç. İlk açılışta sunucu konsola bir **kurulum kodu** yazar (`İlk kurulum kodu: XXXX-XXXX`); kurulum ekranında bu kod istenir.

Geliştirirken: bir terminalde `npm start`, diğerinde `npm run dev` (Vite, `http://localhost:5173`). Testler: `npm test`.

## Sunucuya kurulum (Coolify)

1. Kodu bir GitHub deposuna gönder (özel depo olabilir).
2. Coolify'da: **Projects › + › Add resource › Private Repository (GitHub App)** ile depoyu seç.
3. Ayarlar:
   - **Build pack:** Dockerfile (depodaki `Dockerfile` kullanılır)
   - **Ports exposes:** `8080`
   - **Domain:** ör. `https://kumbara.derinsoft.com.tr` (HTTPS'i Coolify verir)
   - **Persistent storage:** Volume, hedef yol (destination path) `/data` — veritabanı, fotoğraflar ve bildirim anahtarları burada durur. **Bunu eklemeden yayına alma**, yoksa her güncellemede veriler silinir.
   - **Environment variables:** `PUBLIC_URL=https://kumbara.derinsoft.com.tr`
4. **Deploy**. Kayıtlarda (Logs) `İlk kurulum kodu: XXXX-XXXX` satırını bul.
5. Ebeveyn telefonunda Chrome ile adresi aç, kurulum kodunu, çocuğun adını, kendi adını ve PIN'ini gir.
6. Chrome menüsü › **Ana ekrana ekle** ile uygulamayı kur, **Bildirimleri aç**'a bas.
7. Çocuğun telefonu ve diğer ebeveyn için: **Ayarlar › Cihazlar › Cihaz bağla** ile 8 haneli kod al, o telefonda adresi açıp kodu gir.

### Coolify olmadan (Docker Compose + otomatik HTTPS)

Sunucuda 80/443 boşsa:

```
cp .env.example .env      # DOMAIN satırını düzenle
docker compose up -d --build
docker compose logs app   # kurulum kodu burada
```

80/443'ü başka bir web sunucusu kullanıyorsa `docker compose -f docker-compose.panel.yml up -d --build` ile uygulama yalnızca `127.0.0.1:8080`'de açılır; o web sunucusundan bu adrese yönlendirme (reverse proxy) yap. nginx kullanıyorsan `/api/events` için `proxy_buffering off;` gerekir.

## Ortam değişkenleri

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `8080` | Dinlenecek port |
| `DATA_DIR` | `./data` (Docker'da `/data`) | Veritabanı, yüklenen fotoğraflar, bildirim anahtarları |
| `PUBLIC_URL` | `http://localhost:8080` | Uygulamanın dışarıdan adresi (bildirimler için) |
| `SETUP_TOKEN` | otomatik | İlk kurulum kodu. Boşsa üretilir, `DATA_DIR/setup-code.txt`'ye ve kayıtlara yazılır |
| `APP_TZ` | `Europe/Istanbul` | Günlük harçlık ve raporların saat dilimi |
| `TRUST_PROXY` | `loopback, uniquelocal` | Önündeki proxy'ye güven ayarı (Express) |

## Yedekleme

Tüm veri `DATA_DIR` klasöründedir (`kumbara.db`, `uploads/`, `vapid.json`). Bu klasörü yedeklemek yeterli. `vapid.json` kaybolursa telefonların bildirimleri bir kez yeniden açması gerekir.

## Güvenlik notları

- Ebeveyn girişi PIN ile; 3 yanlışta 5 dk, sonraki her yanlışta 30 dk kilit, toplam 10 yanlışta o cihazda ebeveyn girişi kapanır (diğer ebeveyn **Ayarlar › Cihazlar**'dan açar). Yanlış denemeler iki ebeveyne bildirilir.
- Çocuğun telefonunda ebeveyn girişi varsayılan olarak gizlidir.
- Kolay PIN'ler (1234, 0000, 1111, doğum yılı gibi) kabul edilmez.
- Kurulum ve cihaz bağlama kodları tek kullanımlıktır, bağlama kodu 15 dk geçerlidir.
