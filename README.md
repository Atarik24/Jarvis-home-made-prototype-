# JARVIS

## Download dan instalasi Windows

1. Buka [JARVIS Desktop v1.0.0](https://github.com/Atarik24/Jarvis-home-made-prototype-/releases/tag/v1.0.0) atau [unduh JARVIS-Setup.exe langsung](https://github.com/Atarik24/Jarvis-home-made-prototype-/releases/download/v1.0.0/JARVIS-Setup.exe).
2. Jalankan `JARVIS-Setup.exe`, lalu klik **Pasang JARVIS**.
3. Buka JARVIS dari Start Menu atau shortcut Desktop.
4. Masukkan Groq API key milik sendiri. Buat kunci di [Groq Console](https://console.groq.com/keys).
5. Pilih **JARVIS bawaan** untuk suara lokal tanpa kunci tambahan, atau **Fish Audio** jika punya API key sendiri. Klik **Masuk ke JARVIS**.

Memerlukan Windows 64-bit dan Microsoft Edge WebView2 Runtime. Installer belum ditandatangani secara digital. Periksa asal file dan peringatan Windows sebelum menjalankannya. Kunci pada halaman awal tidak disimpan permanen.

Dashboard asisten lokal untuk Windows dengan Groq, Fish Audio, Gmail read-only, dan Open-Meteo. Backend FastAPI berjalan di 127.0.0.1:8000. Dashboard React tersedia melalui server yang sama atau Vite pada port 5173 saat development.

## Persiapan

Gunakan Python 3.12–3.14 dan Node.js 22.18+ dengan npm. Jalankan PowerShell di folder proyek.

```powershell
.\scripts\setup.ps1
notepad .env
```

Setup membuat virtual environment, memasang dependency sesuai lockfile, dan menyalin .env.example jika .env belum ada. Masukkan kunci Groq dan Fish Audio hanya di .env lokal. Jangan kirim kunci ke chat atau commit file tersebut. Jika kunci pernah dibagikan, cabut dan buat kunci baru di dashboard penyedia. FISH_VOICE_ID adalah ID suara yang Anda berhak gunakan. Model mesin diatur melalui FISH_TTS_MODEL. ID yang diberikan untuk Fish diperlakukan sebagai voice ID.

```powershell
.\scripts\run.ps1
```

Buka http://127.0.0.1:8000. Gunakan Ctrl+C untuk berhenti. Untuk development jalankan .\scripts\dev.ps1 lalu buka http://127.0.0.1:5173. Restart backend setelah mengubah .env. Pengaturan model dan preferensi di Settings disimpan di SQLite lokal. Jika mode demo masih aktif, matikan di Settings setelah kunci dikonfigurasi.

## Halaman percobaan

Halaman awal menyediakan Groq API key milik pengunjung dan tiga pilihan suara. JARVIS bawaan menggunakan suara sistem melalui Web Speech API dengan preset lokal. Fish Audio dapat dipilih dengan API key dan Voice ID milik pengunjung. Pilihan teks saja juga tersedia. Kunci di halaman percobaan hanya berada di memori tab dan diteruskan melalui backend ke penyedia saat diperlukan. Menutup sesi atau memuat ulang halaman menghapus kunci dari state halaman.

Dashboard lokal lama tersedia melalui tombol **Dashboard lokal**. Mode ini memakai konfigurasi `.env` dan ditujukan untuk komputer pemilik.

Untuk menjalankan hanya halaman percobaan di server, set `JARVIS_PLAYGROUND_ONLY=true`. Untuk domain publik, set `JARVIS_PUBLIC_ORIGIN=https://domain-anda.example` dan pasang reverse proxy HTTPS yang meneruskan Host asli. Pengaturan origin publik otomatis menonaktifkan API dashboard lokal dan WebSocket. Jalankan backend di belakang proxy dan jangan mengekspos port backend langsung. Terapkan pembatasan trafik dan kebijakan pengelolaan log di proxy sebelum membuka layanan ke internet. Pembatasan percobaan bawaan disimpan di memori satu proses.

## Aplikasi desktop Windows

### Memasang aplikasi

Jalankan `JARVIS-Setup.exe` dari paket hasil build, lalu klik **Pasang JARVIS**. Pilihan portable tersedia sebagai `JARVIS-Portable.zip`. Ekstrak seluruh isi ZIP dan buka `JARVIS.exe`.

Pada halaman awal, masukkan Groq API key milik sendiri. Pilih suara JARVIS bawaan untuk suara sistem lokal, atau Fish Audio dengan API key sendiri. Pilihan teks saja tersedia tanpa suara. Kunci pada halaman percobaan tidak disimpan permanen.

Installer belum memiliki tanda tangan digital. Periksa penerbit dan asal file jika Windows menampilkan peringatan. Paket installer dan portable dihasilkan oleh proses build dan dapat dibagikan melalui GitHub Releases.

### Membangun dari source

Installer membuka JARVIS dalam jendela desktop dan menjalankan backend pada alamat loopback secara otomatis. Dibutuhkan Windows 10/11 dengan Microsoft Edge WebView2 Runtime. Pengguna installer tidak perlu memasang Python atau Node.js. API key pada halaman awal hanya berada dalam memori sesi. Data dashboard lokal tersimpan di `%LOCALAPPDATA%\JARVIS`.

Untuk membangun ulang installer di Windows 64-bit, siapkan lingkungan proyek dengan `scripts/setup.ps1`, lalu jalankan `scripts/build-desktop.ps1`. Hasil berada di `release/`. Build memerlukan .NET Framework C# compiler bawaan Windows. Installer memasang aplikasi untuk pengguna saat ini dan menyediakan entri uninstall di Windows. Tutup JARVIS sebelum menghapus atau memasang ulang.

## Integrasi

- Groq menangani chat, tool calling, dan transkripsi. Model default llama-3.3-70b-versatile dapat diganti di Settings. Test Groq memeriksa daftar model dan tidak membuat completion.
- Fish Audio menghasilkan WAV saat TTS diaktifkan. Test Fish memeriksa akses API tanpa sintesis. Tekan microphone di dashboard lokal untuk merekam dengan izin browser. Rekaman berhenti setelah jeda atau maksimal 25 detik. Hands-free perlu diaktifkan dan dimulai secara eksplisit. Potongan yang berisi suara dikirim ke Groq untuk mendeteksi kata Jarvis. Capture berhenti saat playback. Stop menghentikan capture, playback, dan permintaan aktif.
- Open-Meteo menyediakan geocoding dan prakiraan. Tentukan kota di Settings atau sebutkan dalam perintah. Untuk kota ambigu gunakan format nama,negara, misalnya Paris,FR. Data cuaca dicache lima menit.
- Gmail memakai OAuth desktop dengan scope gmail.readonly. Di Google Cloud aktifkan Gmail API, konfigurasi OAuth consent dan buat OAuth client jenis Desktop app. Jika aplikasi dalam mode testing, tambahkan akun Anda sebagai test user. Simpan JSON unduhan sebagai secrets/google_credentials.json dan set GMAIL_ENABLED=true di .env. Restart JARVIS, lalu pilih Settings → Email → Connect Gmail dan selesaikan consent Google. Disconnect menghapus token lokal. Gmail dapat meminta login ulang jika token dicabut atau kedaluwarsa.

## Privasi dan tindakan

Permintaan chat dikirim ke Groq. Ketika tool email digunakan, metadata atau bagian email yang relevan dikirim ke Groq untuk diringkas. Audio ucapan dikirim ke Groq saat transkripsi, dan teks jawaban dikirim ke Fish Audio saat TTS aktif. Mode demo memakai contoh berlabel dan tidak menghubungi layanan chat. Telemetry sistem tetap berasal dari komputer lokal.

Agent dibatasi hingga lima putaran model, enam panggilan tool, 700 token keluaran per putaran, serta batas ukuran konteks. Biaya aktual mengikuti tarif penyedia. Pembatalan menghentikan pekerjaan lokal yang masih berjalan, sementara permintaan yang sudah diterima penyedia dapat tetap dikenai biaya.

Tool hanya dapat menjalankan fungsi terdaftar. Membuka aplikasi, menyimpan catatan, dan membuat pengingat memerlukan konfirmasi di dashboard. Kalkulator dan Notepad adalah allowlist awal. Tidak ada eksekusi shell bebas. Riwayat sesi disimpan di RAM selama backend berjalan. Penyimpanan riwayat ke SQLite bersifat opsional di Settings → Privacy. Hasil tool email dan pola kunci umum dikecualikan dari riwayat persisten. Catatan dan pengingat disimpan di data/jarvis.sqlite. Jangan memasukkan rahasia ke catatan. Ekspor dan hapus riwayat tersedia di Privacy.

Pengingat ditampilkan pada dashboard. Notifikasi memerlukan backend dan dashboard yang berjalan saat waktu pengingat tiba. Komputer yang mati tidak menjalankan pengingat. Aplikasi ditujukan untuk satu pengguna di komputer lokal. Jangan membuka port ke jaringan publik.

## Pengujian

```powershell
.\scripts\test.ps1
.\scripts\check.ps1
```

Test memakai mock untuk layanan eksternal. Pengujian live Groq dan Fish memerlukan kunci valid serta dapat memakai kuota. Gmail memerlukan persetujuan OAuth. Izin microphone dan suara bergantung pada browser dan perangkat.

## Struktur

- backend/app/ — API, provider Groq, agent, registry tool, integrasi, dan SQLite
- backend/tests/ — pengujian backend
- frontend/src/ — dashboard, pengaturan, API, state, dan perekaman audio
- scripts/ — setup, development, production lokal, test, dan diagnostik
- .env.example — contoh konfigurasi tanpa kunci
- secrets/ dan data/ — dibuat lokal sesuai kebutuhan dan diabaikan Git

## Pemecahan masalah

- Dashboard Connecting berarti backend atau WebSocket belum berjalan. Periksa port 8000 dan jalankan ulang.
- Jika model ditolak, pilih model tersedia di Settings → AI Models dan jalankan Test Groq.
- Jika microphone ditolak, periksa izin situs di browser dan pilih perangkat yang tersedia.
- Jika Fish gagal, teks tetap tampil. Periksa API key, voice ID, model, dan kuota.
- Jika Gmail gagal, periksa file OAuth, test user, dan koneksi. Disconnect lalu hubungkan kembali jika token tidak valid.

Referensi integrasi [Groq tool calling](https://console.groq.com/docs/tool-use/overview), [Groq STT](https://console.groq.com/docs/speech-to-text), [Fish TTS](https://docs.fish.audio/features/text-to-speech), [Gmail OAuth](https://developers.google.com/workspace/gmail/api/quickstart/python), dan [Open-Meteo](https://open-meteo.com/en/docs).


## Cinematic Neural Core

Dashboard menggunakan komponen React `JarvisNeuralCore` di `frontend/src/NeuralCore.tsx`. Status berasal dari state machine JARVIS. Saat tool berjalan, label mengambil nama tool dari event backend. Untuk memeriksa animasi tanpa API key, buka **Core preview** dan pilih status atau **Run sequence**. Preview memakai sinyal sintetis berlabel PREVIEW dan tidak mengaktifkan microphone.

Microphone dan playback Fish Audio dihubungkan ke Web Audio AnalyserNode. RMS mengatur ukuran orb dan cahaya, sedangkan spektrum dan waveform mengikuti data audio. Browser yang menolak Web Audio dapat memutar audio tanpa analisis. Microphone dihentikan saat tab disembunyikan. Stop dan unmount melepaskan frame, node, context, dan media stream.

Preferensi sistem reduced motion dihormati. Pilihan **Light effects** di Core preview mengurangi efek visual. Untuk perangkat lambat, aktifkan pilihan tersebut sebelum menutup preview. Tes lifecycle dan animasi tersedia melalui `scripts/test.ps1`.

Di Core preview, **Play test audio** memutar sinyal noise pelan selama sekitar 3 detik melalui analyser lokal. **Stop test audio** menghentikannya. Tidak ada audio yang dikirim ke layanan eksternal.
