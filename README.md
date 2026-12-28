# Belajar Soal

Platform latihan soal CBT (*Computer-Based Test*) interaktif berbasis web untuk mengerjakan paket soal berformat JSON lengkap dengan rumus matematika (MathJax), diagram TikZ/SVG, tabel LaTeX, kalkulator Desmos, Area Buku, Arsip BelajarSoal, ekspor PDF LaTeX, serta penilaian otomatis jawaban esai dan tulisan tangan.

## Fitur Utama

- **Input JSON Soal (`/input`)**: Tempel data JSON soal yang dihasilkan dari `SKILL.md` (`belajarsoal-qm.zip`), atur durasi, aktifkan/nonaktifkan kalkulator grafik **Desmos**, lalu masuk ke ruang ujian CBT.
- **Area Buku (`/areabuku`)**: Unggah dan baca dokumen **PDF** maupun **Markdown (`.md`)** secara lokal di browser menggunakan IndexedDB.
- **Arsip BelajarSoal (`/arsip`)**: Menyimpan riwayat latihan serta sesi yang belum selesai di `localStorage`. Kartu yang belum dinilai menampilkan jumlah sisa soal yang belum dikerjakan dan dapat dilanjutkan kapan saja.
- **Ruang Ujian CBT**:
  - Timer mundur dengan fitur jeda (*pause/resume*).
  - **Stabilo** (3 warna + penghapus) untuk menandai teks soal maupun wacana/stimulus.
  - Penanda **Ragu-ragu** dan fitur **Eliminasi pilihan** untuk soal pilihan ganda.
  - **Kanvas coret** (pena, penghapus, geser) dan **upload gambar jawaban** untuk soal esai yang memerlukan gambar/hitungan tertulis (`requiresDrawing: true`).
  - **Kalkulator Desmos** mengambang (jika diaktifkan saat input).
  - Tombol **Keluar** di panel navigasi soal dengan konfirmasi — progres yang sudah dijawab tetap tersimpan di Arsip.
  - **Salin JSON** soal dan **Ekspor PDF LaTeX** (dikompilasi lewat TeX Live lokal atau layanan *cloud LaTeX* sebagai cadangan).
  - Dukungan bahasa **Indonesia / Inggris**, teks **Arab (RTL)**, dan **mode gelap / terang**.
- **Laporan Hasil (`?result`)**: Ringkasan skor dalam bentuk cincin progres, statistik akurasi & waktu, analisis per bidang uji, filter & pencarian soal, serta pembahasan terperinci. Jawaban esai dan gambar tulisan tangan dinilai otomatis di sisi server melalui API Gemini.

## Struktur Rute Subweb

| Rute | Fungsi |
| :--- | :--- |
| `/arsip` | Halaman Arsip BelajarSoal (riwayat & sesi yang belum selesai) |
| `/areabuku` | Halaman Area Buku (PDF & Markdown) |
| `/input` | Halaman Input JSON Soal & pengaturan CBT |
| `/{subject}-{duration}:{memCode}` | Ruang ujian CBT aktif (tersimpan di memori browser) |
| `/{subject}-{duration}:{memCode}?showDesmos=true` | Ruang ujian CBT dengan kalkulator Desmos terbuka |
| `/{subject}-{duration}:{memCode}?result` | Halaman laporan hasil ujian terkait |

---

## Cara Menggunakan `SKILL.md` (`belajarsoal-qm.zip`)

File `belajarsoal-qm.zip` di root proyek berisi **`SKILL.md`** — instruksi khusus untuk membantu model AI menghasilkan bank soal berformat JSON yang langsung kompatibel dengan Belajar Soal.

### Langkah 1: Pasang sebagai Skill / Instruksi Khusus
1. Unggah langsung file **`belajarsoal-qm.zip`** (atau ekstrak terlebih dahulu dan unggah isi **`SKILL.md`**) ke fitur *Skills*, *Custom Instructions*, *System Prompt*, atau lampiran percakapan pada model AI yang Anda gunakan.
2. Pastikan instruksi di dalam `SKILL.md` sudah aktif sebagai panduan pembuatan soal.

### Langkah 2: Kirim Input Data ke Model AI
Setelah `SKILL.md` aktif sebagai skill, kirim pesan kepada model dengan mengisi format input berikut:

```text
==================================================
INPUT DATA :
==================================================
1. Jenjang Pendidikan:
   [SMA/SMP]

2. Bahasa Pengantar Soal:
   [INDO/ENGLISH/ARAB]

3. Perintah Soal / Teks Silabus / Kisi-Kisi:
   [MASUKKAN, ATAU ADA DI UNGGAHAN]

4. Dokumen Rujukan / Buku Pendukung (Opsional):
   [ADA DI UNGGAH, JIKA ADA]

5. Keterangan Tambahan:
   [TULISKAN]
```

**Contoh pengisian:**
- **Jenjang Pendidikan**: `SMA Kelas XI`
- **Bahasa Pengantar Soal**: `INDO`
- **Perintah Soal / Teks Silabus / Kisi-Kisi**: `Buat 10 soal pilihan ganda dan 2 soal esai tentang Kinematika Gerak Lurus (GLB & GLBB) tingkat C3–C4.`
- **Dokumen Rujukan / Buku Pendukung**: *(lampirkan PDF/materi jika ada, atau tulis `Tidak ada`)*
- **Keterangan Tambahan**: `Sertakan minimal 2 grafik TikZ dan 1 tabel data.`

### Langkah 3: Salin Output JSON ke Belajar Soal
1. Salin seluruh objek JSON murni yang dihasilkan model (diawali `{` hingga `}`).
2. Buka halaman **`/input`** di Belajar Soal.
3. Tempel JSON tersebut ke kolom input soal. Aplikasi akan otomatis membaca mata pelajaran (`subject`), durasi (`duration`), daftar soal (`questions`), tabel LaTeX (`latexTable`), diagram TikZ/SVG (`tikzCode` / `diagram`), serta wacana bersama (`reference*`).
4. Aktifkan sakelar **Desmos** bila diperlukan, lalu klik **Masuk ke CBT**.

### Ringkasan Field JSON Penting

| Field | Keterangan |
| :--- | :--- |
| `subject` | Nama mata pelajaran (contoh: `"Fisika"`, `"Matematika"`) |
| `duration` | Alokasi waktu pengerjaan (contoh: `"90 Menit"`) |
| `questions[].id` | Nomor urut soal (integer mulai dari `1`) |
| `questions[].category` | `"Eksakta"` atau `"Non-Eksakta"` |
| `questions[].type` | `"multiple-choice"` (5 opsi `A`–`E`) atau `"essay"` (`choices: null`) |
| `questions[].question` | Teks soal (notasi matematika/sains diapit `$...$`) |
| `questions[].correctAnswer` | 1 huruf (`"A"`–`"E"`) untuk PG; rubrik/model jawaban lengkap untuk esai |
| `questions[].explanation` | Pembahasan langkah demi langkah |
| `questions[].tikzCode` | Kode TikZ murni (`\begin{tikzpicture}...\end{tikzpicture}`) untuk diagram eksakta |
| `questions[].latexTable` | Kode tabel LaTeX murni (`\begin{tabularx}...\end{tabularx}` / `\begin{tabular}...\end{tabular}`) |
| `questions[].requiresDrawing` | `true` jika jawaban esai mendukung coretan kanvas / upload gambar |
| `questions[].reference*` | Metadata wacana/stimulus bersama (`referenceIdFrom`, `referenceIdTo`, `referenceType`, `referenceContent`, `referenceTitle`) |

---

## Cara Menggunakan Aplikasi Belajar Soal

1. **Siapkan Soal**: Hasilkan JSON soal menggunakan `belajarsoal-qm.zip` (`SKILL.md`), lalu masuk ke tab **Input (`/input`)** di bilah samping kiri.
2. **Mulai Latihan**: Tempel JSON soal, sesuaikan opsi Desmos bila perlu, lalu klik **Masuk ke CBT**.
3. **Kerjakan Soal**:
   - Gunakan **Stabilo** di bagian atas panel soal untuk menandai kata kunci penting.
   - Klik ikon `-` di samping opsi pilihan ganda untuk mengeliminasi pengecoh.
   - Centang **Ragu-ragu** bila ingin meninjau ulang soal tersebut lewat menu navigasi soal.
   - Pada soal esai berbasis hitungan/gambar, gunakan **kanvas coret** atau tombol **Upload Jawaban**.
   - Bila ingin berhenti sementara, buka menu navigasi soal lalu klik ikon **Pintu Keluar**; seluruh jawaban yang sudah diisi otomatis tersimpan di **Arsip BelajarSoal (`/arsip`)**.
4. **Lihat Hasil & Pembahasan**: Klik **Selesai Ujian** pada soal terakhir. Halaman hasil menampilkan skor akhir, analisis per bidang uji, kunci jawaban, dan pembahasan lengkap. Hasil otomatis masuk ke **Arsip BelajarSoal**.
5. **Baca Materi Referensi**: Buka **Area Buku (`/areabuku`)** untuk menyimpan dan membaca file `.pdf` atau `.md` secara lokal.

---

## Struktur Folder Utama

```text
├── api/
│   └── index.ts                  # Endpoint backend (Gemini grading, TikZ & LaTeX compile)
├── public/
│   └── assets/
│       └── OtakPNG.png           # Logo & favicon aplikasi
├── src/
│   ├── components/
│   │   ├── CanvasAnswer.tsx      # Kanvas coret untuk jawaban esai
│   │   ├── CbtScreen.tsx         # Ruang ujian CBT
│   │   ├── ConfirmationModal.tsx # Dialog konfirmasi
│   │   ├── ImageModal.tsx        # Zoom gambar/diagram
│   │   ├── LatexTableRenderer.tsx# Renderer tabel LaTeX
│   │   ├── MathJaxComponent.tsx  # Renderer MathJax + fitur stabilo
│   │   ├── ResultScreen.tsx      # Halaman laporan hasil & pembahasan
│   │   ├── SideNav.tsx           # Drawer navigasi nomor soal & tombol keluar
│   │   └── StartScreen.tsx       # Dashboard utama (/arsip, /areabuku, /input)
│   ├── contexts/
│   │   └── LanguageContext.tsx   # Pengaturan bahasa ID/EN
│   ├── services/
│   │   ├── archiveService.ts     # Arsip ujian, sesi CBT lokal & routing subweb
│   │   ├── bookStorageService.ts # Penyimpanan PDF/Markdown (IndexedDB)
│   │   ├── geminiService.ts      # Klien penilaian esai & konversi SVG→PNG
│   │   └── latexExportService.ts # Pembuat & pengompilasi dokumen PDF LaTeX/TikZ
│   ├── utils/
│   │   ├── examJsonUtils.ts      # Pembentuk & penyalin JSON soal
│   │   ├── i18n.ts               # Kamus teks antarmuka ID/EN
│   │   └── mathUtils.ts          # Parser & normalisasi sintaks LaTeX/tabel
│   ├── App.tsx                   # Routing subweb & perpindahan tampilan
│   ├── index.tsx                 # Entry point React
│   └── types.ts                  # Definisi tipe TypeScript
├── belajarsoal-qm.zip            # Paket SKILL.md untuk AI pembuat soal JSON
├── index.html                    # Entry HTML, favicon, font & konfigurasi MathJax
├── metadata.json                 # Metadata aplikasi
├── server.ts                     # Server development/production (Express + Vite)
├── vercel.json                   # Konfigurasi deployment Vercel
└── vite.config.ts                # Konfigurasi build Vite
```

---

## Menjalankan Secara Lokal

1. Instal dependensi:
   ```bash
   npm install
   ```
2. Salin `.env.example` menjadi `.env` lalu isi API key Gemini Anda:
   ```env
   GEMINI_API_KEY=your_gemini_api_key
   ```
3. Jalankan server pengembangan (port `3000`):
   ```bash
   npm run dev
   ```
4. Build untuk produksi:
   ```bash
   npm run build
   npm start
   ```

> **Catatan Deployment Vercel**: Atur `GEMINI_API_KEY` (dan opsional `GEMINI_API_KEY2`) pada *Environment Variables* proyek Vercel. Pada lingkungan *serverless* yang tidak memiliki `pdflatex` lokal, kompilasi TikZ dan ekspor PDF LaTeX otomatis beralih ke layanan *cloud LaTeX*.

---

## Lisensi

Proyek ini dirilis di bawah **Lisensi MIT**. Lihat file [`LICENSE`](./LICENSE) untuk informasi selengkapnya.
