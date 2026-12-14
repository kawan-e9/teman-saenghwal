# Teman Saenghwal

생활, kehidupan sehari-hari. Aplikasi web satu halaman Bahasa Indonesia untuk
berita lokal sekitar tempat tinggalmu di Korea, diterjemahkan dari Bahasa
Korea. Universal: tiga wilayah bisa diganti label Indonesia dan nama Koreanya
di panel **Pengaturan wilayah**, tersimpan di localStorage. Bawaan Wahyu:
Daeso (대소읍), Eumseong (음성군), Geumwang (금왕읍). Buka aplikasi, langsung
terlihat cuaca wilayah pertama dan berita terbaru per wilayah: wilayah 1 hari
ini, wilayah 2 hari ini, wilayah 3 hari ini, atau Semua. Filter kategori:
kebakaran & keselamatan, berita lokal, cuaca & peringatan, acara,
jalan & transit, sipil.

Wilayah 2 diperlakukan sebagai kabupaten/kota induk: kueri wilayah 1 dan 3
digabung dengan nama induk (mis. `음성군 대소읍`) agar tidak tertukar wilayah
bernama sama, dan kueri keselamatan/sipil memakai nama induk.

## Sumber data (semua tanpa kunci API)

- **Berita:** Google News RSS edisi Korea (`hl=ko&gl=KR&ceid=KR:ko`) dengan
  kueri nama Korea dari pengaturan, kueri keselamatan
  `(화재 OR 소방 OR 사고)`, dan kueri acara/sipil
  `(행사 OR 축제 OR 군청 OR 도로 OR 버스 OR 날씨)`, dibatasi `when:7d`/`when:3d`.
  Ini mengagregasi media Korea termasuk media lokal dan kantor berita, jadi
  tidak perlu RSS per media yang belum tentu ada dan belum tentu hidup.
- **Jalur ambil (CORS):** aplikasi statis tidak bisa mengambil RSS lintas
  domain langsung, jadi berlapis: rss2json (RSS ke JSON, CORS terbuka, tanpa
  kunci, maks. 10 item per feed) → AllOrigins (XML mentah) → Codetabs →
  cors.dev. XML diurai di browser dengan DOMParser. Jalur yang berhasil dan
  yang gagal dicatat di panel "Sumber, terjemahan, dan batasannya" di aplikasi.
- **Terjemahan:** berlapis tanpa kunci, dicoba berurutan per judul:
  Google Translate endpoint `gtx` (CORS terbuka di Chromium, tidak resmi,
  bisa dibatasi Google sewaktu-waktu) → MyMemory `ko|id` (kuota anonim
  5.000 karakter/hari per IP; status kuota dibaca dari body, bukan hanya
  HTTP) → Lingva instans publik → LibreTranslate instans publik tanpa kunci
  (`libretranslate.de` dst.; `libretranslate.com` sendiri berbayar).
  Penyedia yang gagal 3 kali beruntun dimatikan untuk sesi itu. Lima judul
  diterjemahkan paralel dan tiap kartu diperbarui begitu judulnya jadi,
  tidak menunggu semuanya selesai. Hasil di-cache di localStorage.
  Bila semua gagal: ringkasan kata kunci Bahasa Indonesia dari kamus istilah
  lokal (화재=kebakaran, 소방=pemadam, dst.) plus judul asli Korea, dengan
  status jujur di kartu. Tidak ada terjemahan karangan.
- **Lembar baca:** ketuk kartu atau tombol "Baca di sini" membuka lembar
  baca di dalam aplikasi: judul Indonesia besar, judul asli Korea, sumber,
  waktu, ringkasan kata kunci, ringkasan RSS yang diterjemahkan saat lembar
  dibuka (bila ada), dan tombol ke berita asli. Google Translate hanya
  pilihan kecil, bukan tujuan klik utama.
- **Cuaca:** Open-Meteo untuk koordinat wilayah pertama, tanpa kunci, CORS
  terbuka, dengan atribusi di kartu cuaca. Koordinat diganti lewat pencarian
  nama tempat Open-Meteo Geocoding (tanpa kunci) di pengaturan, atau isian
  latitude/longitude manual bila pencarian gagal. Mengganti nama Korea
  wilayah 1 memicu pencarian koordinat otomatis saat disimpan.

## Offline dan kegagalan

Berita terakhir yang berhasil diambil disimpan di localStorage beserta waktu
ambilnya. Bila offline atau semua jalur gagal, cache itu yang tampil dengan
penanda "dari cache HP". Bila belum pernah berhasil, tampil pesan jujur
"Berita belum terambil" — aplikasi tidak mengarang berita. Service worker
hanya meng-cache aset aplikasi sendiri, bukan respons berita/cuaca/terjemahan.
Cache masa nama lama Brief Pagi Daeso tetap dibaca sebagai migrasi, termasuk
pemetaan id wilayah lama ke wilayah1/2/3. Kunci localStorage sengaja tetap
memakai awalan lama `teman-senghwal-` setelah koreksi ejaan nama menjadi
Teman Saenghwal, agar cache berita, terjemahan, cuaca, dan pengaturan wilayah
yang sudah tersimpan tidak hilang.

## Batasan jujur

- Google News RSS bukan API resmi Google; formatnya bisa berubah sewaktu-waktu.
- Proksi publik gratis bisa lambat, dibatasi, atau mati; karena itu berlapis,
  tetapi tetap bukan jaminan.
- Terjemahan mesin judul bisa keliru, terutama nama tempat dan istilah teknis.
  Judul asli Korea selalu ditampilkan; periksa tautan asli sebelum bertindak,
  terutama berita kebakaran dan keselamatan.
- Wilayah kecil tidak punya berita baru setiap hari; tab wilayah bisa kosong
  dan itu dinyatakan apa adanya.
- Kategori dan wilayah ditebak dari kata kunci Korea di judul/deskripsi.
- Geocoding bisa mengembalikan tempat bernama sama di daerah lain; hasil
  pencarian ditampilkan untuk dipilih, bukan langsung dipercaya.

## Berkas

- `index.html` struktur, `style.css` tampilan, `app.js` logika,
  `manifest.json` + `sw.js` + `icon-192.png`/`icon-512.png` untuk PWA.
  Ikon tidak bertuliskan nama aplikasi, jadi tetap dipakai setelah ganti nama.
- `tools/cek.py` gerbang pra-push: berkas inti ada, nama Teman Saenghwal
  konsisten, manifest sah, aset service worker ada, tab dan pengaturan ada,
  sintaks JS lolos `node --check` bila node tersedia.

## Uji

Render headless Chromium 412×915: nol pageerror, nama Teman Saenghwal tampil,
ganti wilayah di pengaturan mengubah tab dan kueri, cache offline tampil.
Di sandbox pembangunan, jaringan keluar terblokir sehingga jalur eksternal
gagal di sana (tercatat apa adanya di panel sumber); logika dibuktikan lewat
mock. Bukti hidupnya adalah membuka aplikasi dari HP/browser dengan internet.
