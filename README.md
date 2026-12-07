# Portfolio — Vercel Ready + Supabase config.js

Versi ini dibuat supaya deployment Vercel sederhana: **`index.html` berada di ROOT repository**, jadi tidak perlu mengatur Root Directory ke `frontend`.

## Struktur
- `index.html` — halaman public
- `about.html` — profil, pendidikan, dan skills
- `project.html` — daftar proyek
- `contact.html` — formulir kontak
- `gallery.html` — galeri kegiatan dan sertifikat
- `admin.html` — dashboard admin, tidak ditautkan dari public
- `config.js` — URL Supabase + Publishable Key
- `css/`, `js/`, `assets/` — file frontend
- `supabase.sql` — struktur database/RLS
- `vercel.json` — alias `/admin` ke `admin.html`

## Setup lokal
1. Isi `config.js`:
```js
window.SUPABASE_URL = "https://PROJECT.supabase.co";
window.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_...";
```
2. Jalankan dengan Live Server.
3. Public: `http://localhost:3000/`
4. Admin: `http://localhost:3000/admin`

## Setup Supabase
1. Jalankan `supabase.sql`.
2. Buat user pada Authentication > Users.
3. Masukkan UUID user ke `public.admin` dengan role `admin`.

## Deploy ke Vercel
1. Push isi folder ini ke root repository GitHub.
2. Di Vercel pilih repository tersebut.
3. **Root Directory biarkan kosong/default (`./`)**.
4. Framework Preset: `Other` / static site.
5. Build Command: kosong.
6. Output Directory: kosong.
7. Deploy.

Setelah deploy:
- Public: `https://domain-kamu.vercel.app/`
- Admin: `https://domain-kamu.vercel.app/admin`

Tidak ada tombol Admin di public.

## Status pesan dan balasan email
Dashboard admin menampilkan status **Pending**, **Terkonfirmasi**, dan **Dibatalkan**. Pesan dari formulir kontak otomatis masuk ke tabel `messages` dan tampil di inbox admin. Untuk membalas, tulis jawaban lalu klik **Konfirmasi & kirim email**. Balasan dikirim melalui Gmail API dari akun Gmail Anda; status menjadi terkonfirmasi setelah Gmail menerima email.

1. Di Google Cloud Console, buat/pilih project dan aktifkan **Gmail API**.
2. Siapkan OAuth consent screen dan OAuth client. Minta scope `https://www.googleapis.com/auth/gmail.send`, lalu buat refresh token dengan akses offline untuk akun Gmail pengirim. Jika consent screen berstatus Testing, refresh token dapat kedaluwarsa setelah 7 hari; gunakan konfigurasi Production atau Google Workspace Internal sesuai kebutuhan.
3. Pastikan `GMAIL_SENDER_EMAIL` adalah akun Gmail yang memberikan izin OAuth (atau alamat alias yang sudah disiapkan sebagai **Send mail as** di Gmail).
4. Simpan kredensial hanya sebagai Supabase secrets, jangan di `config.js` atau repository:
   ```sh
   supabase secrets set GMAIL_CLIENT_ID=... GMAIL_CLIENT_SECRET=... GMAIL_REFRESH_TOKEN=... GMAIL_SENDER_EMAIL=... GMAIL_SENDER_NAME="Muhammad Jundi"
   ```
5. Deploy fungsi Supabase dari root repository:
   `supabase functions deploy send-message-reply`
6. Jalankan `supabase.sql` di SQL Editor Supabase agar tabel, kolom status, dan kebijakan admin tersedia.

Untuk tindakan **Pending** dan **Batalkan**, dashboard memperbarui status tanpa mengirim email. Jika pengiriman gagal, status tidak akan ditandai terkonfirmasi.

## Galeri kegiatan dan sertifikat
Pratinjau galeri ditampilkan di beranda. Halaman galeri lengkap dapat dibuka
dari menu **Galeri** atau `gallery.html`. Untuk menampilkan dokumentasi, simpan
file di `assets/gallery/` lalu tambahkan
judul, tipe (`activity` atau `certificate`), dan path file pada array
`galleryItems` di `js/gallery.js`. Sertifikat juga dapat menggunakan tautan
PDF pada properti `link`. Galeri menampilkan pesan kosong sampai datanya
ditambahkan.

## Penting
`sb_publishable_...` boleh berada di frontend. Jangan pernah menaruh `sb_secret_...` atau service-role key di `config.js` atau repository.
