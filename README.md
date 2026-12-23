# 🛍️ KasirKita — Point of Sale (POS)

Aplikasi **Point of Sale (kasir)** berbasis web yang ringan, responsif, dan siap pakai untuk kafe, bakery, maupun toko retail kecil. Dibangun dengan **HTML, CSS, dan JavaScript murni** tanpa build step, tanpa framework, dan otomatis menyimpan data di `localStorage` browser.

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?style=flat-square&logo=javascript&logoColor=1c1917)
![Storage](https://img.shields.io/badge/Storage-localStorage-0F766E?style=flat-square)
![No Build Step](https://img.shields.io/badge/Build-None%20Required-15803D?style=flat-square)

---

## ✨ Fitur Utama

### 🧾 Kasir (POS)
- Pencarian produk cepat berdasarkan **nama, SKU, atau kategori**.
- Filter kategori dengan indikator jumlah item per kategori.
- Kartu produk dengan monogram warna, harga berformat Rupiah (`Rp`), badge status stok (normal, menipis `<= 5`, habis `0`), serta indikator jumlah item di keranjang.
- Keranjang interaktif: ubah kuantitas, tambah catatan per item (mis. *less sugar*), pilih tipe pesanan (`Dine-in`, `Takeaway`, `Delivery`), dan isi nama pelanggan/nomor meja.
- Diskon fleksibel (**persen `%`** atau **nominal `Rp`**) serta perhitungan **PPN** otomatis.
- **Tahan Pesanan (*Hold Order*)**: simpan sementara keranjang pelanggan dan muat kembali kapan saja.
- Responsif di layar kecil dengan *floating cart bar* dan drawer keranjang.

### 💳 Pembayaran & Struk
- Pilihan metode pembayaran: **Tunai**, **QRIS** (simulasi SVG), **Debit / Kartu**, dan **Transfer Bank**.
- Mode **Tunai** dilengkapi tombol nominal cepat (*Uang Pas* & pembulatan) serta kalkulasi **kembalian** real-time.
- Nomor referensi opsional untuk pembayaran `Debit` dan `Transfer`.
- Pratinjau struk bergaya **thermal 80mm** lengkap dengan:
  - **Cetak Struk** (`window.print()` dengan stylesheet `@media print` khusus).
  - **Salin Teks** untuk dikirim lewat WhatsApp atau aplikasi pesan lainnya.

### 📜 Riwayat Transaksi
- Pencarian berdasarkan nomor struk, nama pelanggan, atau nama item.
- Filter berdasarkan metode pembayaran dan status (`Selesai` / `Dibatalkan`).
- Lihat ulang dan cetak kembali struk transaksi lama.
- **Batalkan / Refund** transaksi yang otomatis mengembalikan stok produk.
- **Unduh CSV** seluruh riwayat transaksi (format UTF-8 BOM, rapi saat dibuka di Excel).

### 📦 Manajemen Produk
- Tambah, edit, dan hapus produk (nama, SKU unik, kategori, harga modal, harga jual, stok, dan warna label).
- Filter kategori dan toggle **Stok menipis saja**.
- Tombol cepat **+10 Stok** untuk restock instan.

### 📊 Laporan Ringkas
- Kartu KPI untuk periode **Hari Ini**, **7 Hari**, dan **Semua**:
  - Total Omzet
  - Estimasi Laba Kotor & Margin (%)
  - Jumlah Transaksi & Rata-rata Keranjang
  - Total Item Terjual & Jumlah Transaksi Dibatalkan
- Grafik batang **Tren Penjualan 7 Hari Terakhir**.
- Rincian **Metode Pembayaran**, daftar **Produk Terlaris**, dan panel **Peringatan Stok Menipis** dengan tombol restock cepat.

### ⚙️ Pengaturan Toko
- Ubah nama toko, alamat, nomor telepon, dan catatan bawah struk.
- Aktifkan/nonaktifkan pajak **PPN** serta atur tarif persentasenya.
- Tombol **Reset Data Demo** untuk mengembalikan katalog dan transaksi ke kondisi awal.

---

## ⌨️ Pintasan Keyboard

| Pintasan | Fungsi |
| :--- | :--- |
| `/` | Fokus ke kolom pencarian produk (halaman Kasir) |
| `F2` | Buka dialog pembayaran (saat keranjang berisi) |
| `Esc` | Tutup dialog/modal yang sedang terbuka |

---

## 🖼️ Tangkapan Layar

> Belum ada screenshot yang disertakan. Setelah menjalankan aplikasi, kamu bisa mengambil screenshot lalu menyimpannya di folder `screenshots/` dan mengganti komentar di bawah:

```markdown
![Halaman Kasir](screenshots/kasir.png)
![Pembayaran & Struk](screenshots/struk.png)
![Laporan Ringkas](screenshots/laporan.png)
```

---

## 🚀 Cara Menjalankan

### Opsi 1: Buka Langsung
Cukup klik dua kali file `index.html` untuk membukanya langsung di browser modern.

### Opsi 2: Menggunakan Server Lokal

Dengan **Python**:
```bash
python -m http.server 8000
```

Atau dengan **Node.js (`serve`)**:
```bash
npx serve .
```

Lalu buka `http://localhost:8000` (atau URL yang ditampilkan terminal) di browser.

> Pengguna VS Code juga bisa langsung menjalankan lewat ekstensi **Live Server**.

---

## 🌐 Deploy ke GitHub Pages

Karena tidak memerlukan build step, project ini bisa langsung di-host gratis via GitHub Pages:

1. Push semua file repository ini ke branch `main` di GitHub.
2. Buka tab **Settings** → **Pages**.
3. Pada bagian **Build and deployment**, pilih Source: **Deploy from a branch**.
4. Pilih branch `main` dan folder `/ (root)`, lalu klik **Save**.
5. Tunggu beberapa saat hingga URL GitHub Pages aktif.

---

## 🗂️ Struktur Project

```text
.
├── index.html   # Struktur halaman, navigasi, tabel, dan dialog native
├── styles.css   # Design system, layout responsif, dan @media print struk 80mm
├── data.js      # Data awal (seed) kategori, pengaturan, 16 produk, & 10 transaksi
├── app.js       # Logika POS, localStorage, laporan, ekspor CSV, & validasi
└── README.md    # Dokumentasi repository
```

---

## 🛠️ Kustomisasi

- **Ubah katalog & data awal**: edit objek `window.KASIRKITA_SEED` di [data.js](data.js) (`categories`, `settings`, `products`, dan `transactions`).
- **Ubah batas peringatan stok menipis**: sesuaikan konstanta `LOW_STOCK_THRESHOLD` di [app.js](app.js) (default: `5`).
- **Ubah key penyimpanan lokal**: sesuaikan konstanta `STORAGE_KEY` di [app.js](app.js) (default: `kasirkita_pos_state_v1`).
- **Ganti warna tema**: sesuaikan CSS custom properties (`--accent`, `--bg`, dll.) di bagian `:root` pada [styles.css](styles.css).

---

## 📝 Catatan & Keterbatasan

- Semua data tersimpan secara lokal di **`localStorage`** masing-masing browser/perangkat (belum ada backend, sinkronisasi multi-perangkat, atau database server).
- Kode **QRIS** yang ditampilkan merupakan ilustrasi simulasi SVG untuk keperluan demo, bukan QRIS pembayaran asli.
- Font Google (`Plus Jakarta Sans` dan `JetBrains Mono`) dimuat dari CDN dengan fallback ke system font agar tetap nyaman digunakan saat offline.

---

## 🗺️ Ide Pengembangan Selanjutnya

- [ ] Backend & database (mis. Supabase / Firebase / REST API)
- [ ] Login kasir dengan PIN & manajemen shift/role
- [ ] Varian produk (ukuran, level gula, topping)
- [ ] Mode gelap (*dark mode*)
- [ ] Integrasi pemindai barcode & printer thermal Bluetooth/USB (ESC/POS)

---

## 📄 Lisensi

Proyek ini bebas digunakan untuk belajar, eksperimen, maupun dikembangkan sesuai kebutuhan. Tambahkan file `LICENSE` (misalnya lisensi **MIT**) jika ingin menetapkan ketentuan distribusi secara eksplisit di GitHub.
