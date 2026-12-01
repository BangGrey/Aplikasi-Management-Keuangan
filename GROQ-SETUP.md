# Mengaktifkan Groq untuk asisten Tabunganmu

Integrasi ini memakai Groq Chat Completions dengan Structured Outputs (`strict: true`). Model awal `openai/gpt-oss-20b` dijalankan melalui **Groq**, sehingga tidak membutuhkan key atau saldo OpenAI. Perintah dasar tetap diproses lokal tanpa panggilan API. Pesan yang belum dipahami memakai Groq hanya setelah pengguna mengaktifkan AI lanjutan.

## 1. Buat API key

1. Masuk/daftar di [Groq Console](https://console.groq.com/).
2. Buka [API Keys](https://console.groq.com/keys), pilih **Create API Key**, dan beri nama misalnya `Tabunganmu`.
3. Simpan key langsung di pengaturan Netlify. Jangan memasukkannya ke kode frontend, GitHub, atau chat dukungan.
4. Untuk mencoba paket gratis, tetap gunakan **Free**. Periksa model yang tersedia dan kuota akun di [Limits](https://console.groq.com/settings/limits). Free tier memiliki batas token dan permintaan; bukan layanan tanpa batas.

## 2. Isi environment Netlify

Di proyek Netlify, buka pengaturan **Environment variables** dan tambahkan:

| Nama | Nilai |
| --- | --- |
| `AI_PROVIDER` | `groq` |
| `GROQ_API_KEY` | Key rahasia dari Groq Console |
| `GROQ_MODEL` | `openai/gpt-oss-20b` |

Pastikan tersedia pada scope **Functions** dan deploy context **Production**. Jika ingin menguji Deploy Preview, isi juga pada context tersebut. Jangan beri awalan `VITE_` pada key. Variabel Supabase yang sudah ada tetap diperlukan.

Simpan lalu **deploy ulang** agar Functions mendapat konfigurasi baru. Pergantian penyedia sendiri tidak memerlukan SQL tambahan. Untuk fitur edit/hapus transaksi dan memori perintah, jalankan `supabase/assistant-transactions-memory.sql` setelah migrasi asisten, Premium, trial Premium dan learning.

`AI_PROVIDER=groq` menggunakan hanya key Groq. Key OpenAI yang mungkin masih tersimpan tidak akan dipakai sebagai pengganti saat Groq bermasalah atau kehabisan kuota. Jika ingin memilih OpenAI secara manual di kemudian hari, gunakan `AI_PROVIDER=openai`, `OPENAI_API_KEY`, dan `OPENAI_MODEL`.

Untuk deployment lama tanpa `AI_PROVIDER`, aplikasi memilih Groq bila `GROQ_API_KEY` terisi; bila tidak, aplikasi mempertahankan konfigurasi OpenAI. Tetapkan `AI_PROVIDER` secara eksplisit agar pilihan jelas.

## 3. Aktifkan dan uji di aplikasi

1. Masuk dengan akun Premium atau trial Premium aktif.
2. Buka chat asisten, lalu **Memori & AI lanjutan**.
3. Centang **Aktifkan AI lanjutan untuk pesan yang belum dipahami**. Pengaturan lama yang hanya menyebut OpenAI tidak mengaktifkan pilihan baru secara otomatis; pengguna perlu mencentang kembali setelah membaca keterangan penyedia.
4. Gunakan data contoh, misalnya `tolong catat camilan delapan ribu`. Parser lokal tidak membaca nominal dalam kata-kata, sehingga pesan ini memakai Groq.
5. Periksa judul/nominal pada usulan AI. Transaksi belum disimpan sampai pengguna menekan tombol Simpan. Beberapa transaksi mendapat nota terpisah setelah penyimpanan berhasil.
6. `beli kopi 5000 dan roti 10000` tetap diproses lokal dan tidak menghabiskan kuota Groq.

Permintaan AI hanya memuat pesan saat ini, memori kategori, dan draf tabungan aktif. Foto profil, daftar transaksi, daftar target tersimpan, dan riwayat chat tidak dikirim. Saldo dihitung aplikasi dari database; model tidak menentukan saldo atau mengeksekusi SQL.

## Kuota dan penanganan gangguan

- Batas internal aplikasi tetap 50 permintaan model per hari kalender UTC per akun, berlaku untuk trial dan Premium. Perintah yang berhasil dikenali dari memori pribadi tidak memanggil model atau mengurangi batas tersebut. Percobaan yang mencapai layanan, termasuk yang gagal, menggunakan batas internal tersebut.
- Groq membatasi permintaan/token pada tingkat organisasi, sehingga kuota penyedia dibagi seluruh pengguna aplikasi. Membuat key tambahan tidak menambah kuota organisasi.
- Jika Groq mengembalikan HTTP 429, aplikasi memberi pesan batas permintaan; tidak melakukan percobaan otomatis atau beralih ke OpenAI. Perintah lokal tetap tersedia.
- Respons terpotong, JSON tidak valid, penolakan model, dan nominal yang tidak valid tidak menjadi usulan transaksi.
- Jika muncul error konfigurasi, periksa key, model, izin model, scope Functions, context Production, dan deploy ulang. Jangan mengirim key saat meminta bantuan.
- `npm run dev` hanya menjalankan frontend. Gunakan Netlify Dev atau deployment Netlify untuk menguji Functions.

Pengujian otomatis menggunakan mock layanan. Panggilan Groq nyata perlu diuji setelah key dipasang oleh pemilik proyek.

Rujukan: [Quickstart](https://console.groq.com/docs/quickstart), [Structured Outputs](https://console.groq.com/docs/structured-outputs), [Rate Limits](https://console.groq.com/docs/rate-limits), [Your Data](https://console.groq.com/docs/your-data).


Untuk kategori massal, terapkan juga `supabase/assistant-bulk-categories.sql` setelah `assistant-transactions-memory.sql`. Perintah kategori dengan daftar nama dapat berjalan lokal tanpa panggilan Groq. Jika provider masih gagal, catat `errorCode` yang aman dari respons endpoint; jangan mengirim key. `AI_KEY_INVALID`, `AI_MODEL_PERMISSION` dan `AI_REQUEST_FORMAT` menunjukkan masalah yang berbeda, sehingga tidak semua penolakan meminta penggantian key.
