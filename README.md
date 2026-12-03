# Pars Soğutma — Personel & Maaş Sistemi

Pars Soğutma için geliştirdiğim, **Cloudflare Workers + D1** üzerinde sıfır kurulumla 7/24 çalışan bulut tabanlı personel, maaş, mesai, izin, avans ve ödeme yönetim uygulaması.

> **Not:** Bu depo, Pars Soğutma için geliştirilen üretim sisteminin kod ve arayüz paylaşımıdır (genel dağıtım veya açık kaynak kurulum paketi değildir). Ekran görüntülerindeki tüm isim ve tutarlar tamamen örnek verilerdir. **Tüm hakları saklıdır — Olcay Berkil · Pars Soğutma.**

![Next.js](https://img.shields.io/badge/Next.js-App%20Router-000000?style=flat-square&logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![Drizzle ORM](https://img.shields.io/badge/Drizzle-SQLite%2FD1-C5F74F?style=flat-square&logo=drizzle&logoColor=black)

---

## Tanıtım Videosu

https://github.com/user-attachments/assets/5795ae13-9996-4b6e-b131-2b0c9d27c6a2

---

## Ekran Görüntüleri

| Genel Bakış — Açık Tema | Genel Bakış — Koyu Tema |
| :---: | :---: |
| ![Genel Bakış Açık Tema](docs/showcase/01-genel-bakis-acik.png) | ![Genel Bakış Koyu Tema](docs/showcase/02-genel-bakis-koyu.png) |

| Ödemeler — Kişi Bazlı Banka & Nakit Kırılımı | Raporlar — PDF, Excel & WhatsApp Gönderimi |
| :---: | :---: |
| ![Ödemeler Banka Nakit Kırılımı](docs/showcase/03-odemeler-kirilim.png) | ![Raporlar ve WhatsApp](docs/showcase/04-raporlar-whatsapp.png) |

---

## Öne Çıkan Özellikler

- **Genel Bakış & Aurora Glass Bento Arayüzü:** Açık ve koyu tema desteği, 4 renkli özet KPI kartı (`Aktif personel`, `Aylık hakediş`, `Toplam ödenen`, `Kalan ödeme`), aylık çalışma özeti ve ödeme tamamlanma göstergesi.
- **Personel Yönetimi:** Kişiye özel saatlik mesai katsayısı, ücret geçmişi, telefon ve otomatik gruplamalı `TR` IBAN alanı + tek tıkla **IBAN kopyala**. Bordro kaydı oluşmamış hatalı kayıtlar kalıcı silinebilir; geçmişi olan personeller veri bütünlüğü için pasife alınır.
- **Aylık Maaşlar, Mesai & İzin/Puantaj:** Dönem kilitleme (`locked`), şirket içi saatlik + saha günlük mesai, toplu mesai girişi, ücretli/ücretsiz izin ve devamsızlık kesintileri, yazarken otomatik binlik noktalı para girişi (`35.000`).
- **Avans & Ödeme Takibi:** Personel adına tıklandığında satır altında açılan kişi bazlı `Banka` / `Nakit` / `Diğer` ödeme kırılımı, toplam banka/nakit özet kartları ve iptal/düzeltme izi (`void` & geçmiş).
- **Raporlar & Şirket Yetkilisine WhatsApp Gönderimi:**
  - 3 sütunlu **Sade Personel Ödeme Tablosu** (`Excel` + `PDF` + tek personel canlı önizleme)
  - IBAN ve telefon sütunlu **Banka Ödeme Listesi (`Excel`)**
  - Kayıtlı şirket yetkilisine tek tıkla **PDF / Excel / Banka Listesi + WhatsApp** gönderimi
- **Güvenlik, Roller & Şifreli Yedekleme:**
  - Çoklu kullanıcı ve rol ayrımı (`admin` / `staff`), üst bardan kendi şifresini değiştirme
  - Parola korumalı **AES-256-GCM** şifreli yedek alma/geri yükleme ve 30 günlük yedekleme hatırlatması

---

## Mimari & Teknoloji Yığını

- **Arayüz:** Next.js App Router, React 19, TypeScript, özel açık/koyu tema (`app/theme-pro-max.css`), `lucide-react`
- **Bulut & Çalışma Zamanı:** `vinext` + `@cloudflare/vite-plugin` → **Cloudflare Workers**
- **Veritabanı:** **Cloudflare D1** (SQLite uyumlu, `Drizzle ORM` şema ve migrasyonları, iyimser kilitleme `version`)
- **Rapor Çıktıları:** `exceljs` (`.xlsx`) ve `jspdf` + `jspdf-autotable` (`.pdf`)

---

**Geliştiren:** **Olcay Berkil · Pars Soğutma**
