# Teman Saenghwal

생활, kehidupan sehari-hari. Aplikasi web satu halaman Bahasa Indonesia untuk
berita lokal sekitar tempat tinggalmu, diterjemahkan ke Bahasa Indonesia.
Universal dua mode, tersimpan di localStorage:

- **Wilayah manual** (bawaan): Daeso (대소읍), Eumseong (음성군), Geumwang
  (금왕읍). Tiga wilayah bisa diganti label Indonesia dan nama Koreanya di
  panel **Pengaturan wilayah**.
- **Ikuti lokasiku** (v1.4): tombol memakai GPS browser dengan izin, lalu
  reverse geocoding tanpa kunci mengenali kota dan negara saat ini — Ansan,
  Seoul, Tokyo, atau kota lain. Berita, cuaca, jam, dan bahasa sumber
  mengikuti lokasi itu: Korea berbahasa Korea, Jepang berbahasa Jepang,
  Indonesia berbahasa Indonesia, negara lain menyesuaikan edisi dan bahasa.
  Wilayah manual tidak terhapus dan bisa dipilih lagi kapan pun.

Buka aplikasi, langsung terlihat cuaca wilayah aktif dan berita terbaru per
wilayah: wilayah 1 hari ini, wilayah 2 hari ini, wilayah 3 hari ini, atau
Semua. Filter kategori: **peringatan darurat**, kebakaran & keselamatan,
berita lokal, cuaca & peringatan, acara, jalan & transit, sipil, plus dua
kategori nasional yang tidak terikat wilayah GPS/manual dan tampil juga di
tab Semua: **Visa E-9 & Orang Asing** dan **PMI di Korea**.

Wilayah 2 diperlakukan sebagai kabupaten/kota induk: kueri wilayah 1 dan 3
digabung dengan nama induk (mis. `음성군 대소읍`, `안산시 단원구`,
`東京都 千代田区`) agar tidak tertukar wilayah bernama sama, dan kueri
keselamatan/sipil/peringatan darurat memakai nama induk.

## v4.3 — refresh widget latar, notifikasi cuaca buruk, panduan izin

- Cuaca widget kini disegarkan **di latar** oleh `WidgetRefreshJob`
  (JobScheduler berkala 30 menit, hanya saat ada jaringan) yang
  mengambil Open-Meteo untuk koordinat wilayah aktif terakhir yang
  diteruskan aplikasi. Judul berita tetap dari terakhir aplikasi
  dibuka — tidak dikarang. Jadwal dipasang saat widget ditambah,
  aplikasi dibuka, HP menyala ulang (`RECEIVE_BOOT_COMPLETED`), dan
  aplikasi diperbarui; dicabut saat widget terakhir dilepas.
- **Notifikasi hanya cuaca buruk** yang benar terdeteksi refresh
  latar (hujan/salju lebat, badai petir), sekali per kode per hari,
  izin `POST_NOTIFICATIONS` diminta lewat dialog panduan sekali
  tampil yang juga menjelaskan izin lokasi dan jalan membuka
  Pengaturan baterai agar refresh latar tidak dibunuh penghemat
  baterai. Lokasi tetap hanya diminta saat "Ikuti lokasiku" dipakai.
  `WRITE_EXTERNAL_STORAGE` (maks Android 9) dipertahankan karena
  masih dipakai fallback simpan unduhan di Android lama; Android 10+
  memakai MediaStore tanpa izin itu.
- Build: `build-apk.sh` menunjuk toolchain yang ada
  (`~/.build-kawan` di workspace), ikon PNG dibuat dari `icon.svg`
  oleh `tools/buat-ikon.py`, dan APK ditandatangani kunci tetap Muse
  yang sama dengan Eumseong Bus Radar. **Sekali ini saja** aplikasi
  lama mungkin perlu di-uninstall dulu sebelum memasang v4.3 (kunci
  tanda tangan berganti; data localStorage ikut terhapus, atur ulang
  wilayah sesudahnya) — revisi berikutnya tinggal ditimpa.

Versi 4.3, cache service worker `teman-saenghwal-v25`, aset `?v=4.3`,
package `com.wahyurizki.temansaenghwal`, label Teman Saenghwal Baru,
APK versionCode 19, hasil `Teman-Saenghwal-Baru-v4.3.apk`.

## v4.2 — widget layar utama Android

APK sekarang punya **widget layar utama native** yang terdeteksi di
daftar widget HP sesudah APK terinstal: **Teman Saenghwal — Cuaca &
Berita**, ukuran awal 4x2 sel dan bisa diubah ukurannya mendatar/
tegak. Isinya wilayah aktif (manual atau GPS negara aktif), cuaca
sekarang, judul berita teratas, dan jam pembaruan. Ketuk widget
membuka aplikasi.

- Data diteruskan aplikasi lewat jembatan native
  (`Bridge.updateWidget`) ke SharedPreferences setiap berita, cuaca,
  atau wilayah berubah dan saat aplikasi dibuka; widget membaca
  simpanan terakhir itu. Ganti wilayah langsung mengganti isi widget,
  cuaca/judul wilayah lama tidak menyamar wilayah baru.
- Belum ada data: widget menampilkan petunjuk membuka aplikasi,
  bukan berita/cuaca palsu. Cuaca cache berlabel `(cache)`.
- Batas Android yang jujur: pembaruan berkala widget minimum
  30 menit dan itu hanya menggambar ulang data tersimpan. Widget
  tidak mengambil jaringan sendiri di latar; data segar datang saat
  aplikasi dibuka atau diperbarui.

Versi 4.2, cache service worker `teman-saenghwal-v24`, aset `?v=4.2`,
package `com.wahyurizki.temansaenghwal`, label Teman Saenghwal Baru,
APK versionCode 18, hasil `Teman-Saenghwal-Baru-v4.2.apk`, keystore
sama (build-apk.sh diperbarui, APK dibangun agen utama).

## v4.1 — berita dan cuaca mengikuti wilayah aktif, package disatukan

Vonis lapangan v4.0.1: mode manual Daeso tetapi cuaca nyangkut Ansan;
manual diatur Ansan tetapi berita tetap Eumseong; fake GPS Jepang tetapi
berita tetap Eumseong. Akarnya state cuaca bebas, cache per-feed lama
dipakai lintas wilayah karena id feed sama, cache berita sama-negara
boleh tampil, refresh lama tidak bisa disela wilayah baru, dan GPS boleh
memakai posisi cache lima menit.

- Cuaca manual terikat eksplisit ke wilayah pertama (`forLabel`/`forKo`);
  state lama tanpa penanda yang tidak cocok (Daeso vs 안산시) dibuang.
  Pencarian tempat hanya pending sampai Simpan, lalu mengisi wilayah
  manual, induk, negara, dan koordinat cuaca sebagai satu kesatuan.
  Mengganti wilayah pertama menjadi Ansan sambil induk/tetangga masih
  bawaan Eumseong/Geumwang memicu pencarian induk sebenarnya.
- Cache berita dan cache per-feed dikunci tanda tangan wilayah persis
  (`manual|KR|ko-KR|안산시|경기도|대한민국`,
  `lokasi|JP|ja-JP|千代田区|東京都|日本|35.68,139.69`). Cache Eumseong
  tidak tampil sebagai Ansan/Jepang. Feed membawa konteks wilayah,
  profil, dan edisi saat dibangun; hasil fetch generasi lama dibuang
  dan tidak menimpa tampilan/cache wilayah baru.
- GPS selalu posisi segar (`maximumAge: 0`); saat aplikasi kembali
  terlihat atau tiap lima menit, perpindahan lebih dari 10 km dicek dan
  berita diambil ulang bila wilayah berubah.
- Universal mengikuti negara aktif: profil negara/bahasa dari GPS atau
  wilayah manual menentukan edisi dan bahasa feed lokal; hasil
  diterjemahkan Papago/rantai cadangan ke Bahasa Indonesia, sedangkan
  Indonesia tidak diterjemahkan. Visa E-9/PMI hanya tampil di Korea
  atau mode manual Korea, tidak dipaksa di Jepang/negara lain.
- UI menampilkan jujur "Berita mengikuti: Manual/GPS ..." beserta nama
  lokal dan edisi. Label Geumwang utuh satu baris; angka pil adalah
  total tiap dimensi, status menunjukkan hasil saringan tampil.
- Package aktif disatukan ke proyek utama:
  `com.wahyurizki.temansaenghwal`, label Teman Saenghwal Baru,
  versionName 4.1, versionCode 17, hasil
  `Teman-Saenghwal-Baru-v4.1.apk`, keystore sama.

Versi 4.1, cache service worker `teman-saenghwal-v23`, aset `?v=4.1`,
APK versionCode 17 (build-apk.sh diperbarui, APK dibangun agen utama).

## v4.0 — tombol Home + kembali ke atas, strip putih overscroll dibuang

Vonis lapangan video v3.9: sesudah menggulir daftar ringkas jauh
ke bawah, tidak ada jalan cepat kembali, dan di bawah dock muncul
area putih/gray yang terangkat saat halaman digeser.

- **Home + Atas:** pil kaca melayang di kanan, 10px di atas dock,
  target sentuh 58px untuk sarung tangan. Home selalu terjangkau
  (termasuk di atas lembar baca): menutup lembar baca/pengaturan
  yang terbuka, mengembalikan filter wilayah dan kategori ke
  Semua, lalu gulir halus ke atas. Tombol Atas muncul sesudah
  gulir jauh (>650px) dan mengembalikan guliran ke atas dengan
  halus (langsung bila prefers-reduced-motion). Ruang bawah
  halaman dan lembar baca diperbesar agar isi terakhir bisa
  digulir sampai bebas dari pil ini dan dock.
- **Strip putih:** akarnya html tanpa background dan kanvas langit
  fixed setinggi viewport awal. Saat toolbar Chrome menyusut,
  viewport visual membesar dan area baru di bawah dock tidak
  tertutup langit, sehingga warna kanvas bawaan putih/gray
  terlihat dan isi halaman tampak terangkat di atasnya.
  Sekarang html berlatar gelap dengan color-scheme dark,
  overscroll-behavior none di html/body, dan kanvas langit
  diperpanjang 96px ke atas serta 192px melewati tepi bawah
  viewport terbesar (100lvh + 288px); bitmap mengikuti kotak
  CSS dan gambar digeser agar langit live menutup penuh sampai
  lewat tepi bawah dalam keadaan apa pun, termasuk gulir mentok
  bawah dan tarik overscroll. Perubahan viewport visual
  (toolbar menyusut) menggambar ulang langit.

Versi 4.0, cache service worker `teman-saenghwal-v22`, aset
`?v=4.0`, APK versionCode 15 (build-apk.sh diperbarui, APK
dibangun agen utama).

## v3.9 — filter pil ringkas, background cuaca live beranimasi

Vonis lapangan v3.8: kartu filter masih jelek, kotak besar, label
patah di tengah kata (Geumwan/g-eup, Chungche/ongbuk-/do,
Keselam/atan), dan background cuaca hanya semi-interaktif (kanvas
statis, teal yang sama terus). Wahyu meminta background mengikuti
cuaca sekarang yang aktual dan live.

- **Filter:** satu panel kaca tipis; wilayah segmented pill 4 kolom,
  kategori pil 4 kolom x 3 baris, semua terlihat tanpa geser.
  Label pendek satu baris tidak patah tengah kata (Geumwang,
  Eumseong, Chungbuk; Siaga, Aman, E-9), nama lengkap tetap di
  aria-label/title, jumlah berita badge kecil sebaris, target
  sentuh 44px, keadaan aktif jelas (wilayah putih, kategori teal,
  siaga merah).
- **Cuaca live:** Open-Meteo current diambil lengkap (kode cuaca,
  is_day, tutupan awan, hujan/salju, angin + arah + hembusan, suhu,
  matahari terbit/terbenam), diulang tiap sekitar 10 menit, saat
  aplikasi kembali terlihat, saat lokasi/wilayah berubah, dan saat
  muat ulang manual. Jam pembaruan tampil jujur di kartu cuaca;
  cache lama hanya cadangan berlabel waktu, tidak menyamar live.
- **Langit beranimasi:** kanvas ~30fps hemat baterai, berhenti saat
  tab tersembunyi, menghormati prefers-reduced-motion. Warna langit
  berubah nyata menurut fase (fajar/siang/senja/malam) dan kondisi
  (cerah, berawan, mendung, hujan, salju, kabut, badai petir);
  awan bergerak sesuai tutupan awan dan angin, hujan garis miring
  searah angin, salju melayang, kabut berlapis, kilat badai samar,
  bintang hanya malam cukup cerah, matahari/bulan mengikuti
  sunrise/sunset dan jam. Bersih elegan tanpa pohon/bukit/karakter;
  panel cukup tembus pandang agar langit terlihat, teks tetap
  kontras. Ikon cuaca ikut kondisi.

Versi 3.9, cache service worker `teman-saenghwal-v21`, aset
`?v=3.9`, APK versionCode 14 (build-apk.sh diperbarui, APK
dibangun agen utama).

## v3.8 — kategori tidak kosong, diagnosis jujur, filter grid, daftar ringkas, spasi rapat

Vonis lapangan v3.7: chip Cuaca & peringatan dan PMI di Korea tampil
0 berita padahal diagnosis menyebut 14 feed berhasil dan 100 berita
terambil, kotak diagnosis merah tampil padahal berita banyak, judul
Visa dobel "(EPS) (EPS)", filter harus digeser jauh dan kepotong,
100 kartu geser satu-satu melelahkan, dan jarak kosong terlalu jauh.

- **Akar kategori kosong:** tidak ada feed cuaca khusus (berita cuaca
  menumpang feed sipil, kalah prioritas darurat, lalu terpotong batas
  100 kartu terbaru yang didominasi berita lokal hari ini); berita
  PMI lebih jarang/lebih lama (media Indonesia 10-12 Des) ikut
  terpotong batas yang sama, dan saringan PMI Korea menolak judul
  singkatan 인니/주한. Sekarang ada feed cuaca khusus berlabel
  kategori eksplisit (wilayah induk + wilayah luas, Google + Naver),
  peringatan cuaca masuk kategori Cuaca (zona peringatan tetap
  menampilkannya lewat isAlert), kueri/saringan PMI diperluas
  (인니 노동자, 주한 인니, remitansi), dan batas 100 mencadangkan
  sampai 10 tempat per kategori sebelum mengisi yang terbaru.
- **Diagnosis:** hanya tampil bila daftar kosong total karena feed
  gagal, bukan saat saringan kosong atau berita banyak. Alasan
  gagal diringkas tanpa HTML mentah halaman blokir proksi.
- **(EPS) dobel:** kamus istilah mengonsumsi "(EPS)" yang sudah
  ditulis Papago dan meruntuhkan kurung ganda yang sama, termasuk
  dari cache lama.
- **Filter:** tab wilayah dan chip kategori jadi grid membungkus
  (4 dan 5 kolom, semua terlihat tanpa geser), label pendek, jumlah
  berita per filter ditampilkan, target sentuh tetap >=48px.
- **Daftar ringkas:** carousel kartu Apple tetap, di bawahnya daftar
  vertikal semua berita hasil saringan (nomor, judul, kategori,
  wilayah, waktu, sumber) yang diketuk membuka lembar baca.
- **Spasi rapat:** padding/margin hero, kartu cuaca, tombol mode,
  tab, chip, kartu berita, pengaturan, dan dock dirapatkan; target
  sentuh besar untuk sarung tangan dipertahankan.

Versi 3.8, cache service worker `teman-saenghwal-v20`, aset
`?v=3.8`, APK versionCode 13 (build-apk.sh diperbarui, APK
dibangun agen utama).

## v3.7 — isi artikel tautan Google News benar-benar terambil

Vonis lapangan APK v3.6: lembar baca artikel 음성타임즈 via Google
News judulnya terjemahan Papago, tetapi "Isi lengkap belum bisa
diambil otomatis" dan tombol Terjemahkan isi lengkap tidak
menghasilkan isi. Akar masalahnya berlapis, terbukti dari artikel
aslinya: judul persis tidak terindeks Naver News, media itu hanya
HTTP (daftar putih artikel native lama hanya mengizinkan HTTPS),
UA mobile dialihkan lewat JavaScript ke m.estimes.co.kr, charset
halamannya EUC-KR (dulu dikirim mentah berlabel UTF-8), dan server
media lokal Korea sering memutus unduhan di tengah.

- **Dekode tautan Google:** halaman pengalih memuat token
  data-n-a-id/ts/sg; POST batchexecute Fbv4je menjawab URL media
  asli (terbukti mengembalikan estimes.co.kr articleView persis).
  Di APK POST itu native lewat `/googleurl`, di web lewat
  corsproxy.link.
- **Cadangan berurutan:** pencarian Naver dengan variasi kueri
  (tanpa tanda baca, kata kunci inti, sumber + kata kunci, cocok
  tumpang-tindih kata), pencarian situs media dikenal
  (음성타임즈), halaman Google itu sendiri, lalu pembaca teks.
  Tombol isi lengkap mencoba semua jalur otomatis; bila semua
  gagal, alasan per jalur ditampilkan jujur di lembar baca dan
  tombolnya menjadi "Coba lagi".
- **Native diperkuat:** HTTP host publik diizinkan, UA desktop,
  pengalihan HTTP lintas skema dan JavaScript/meta diikuti,
  charset halaman (EUC-KR/MS949/Shift_JIS) didekode ke UTF-8,
  badan parsial akibat unduhan terputus tetap dipakai. Di web
  halaman didekode menurut charset aslinya juga (TextDecoder).
- **Ekstraktor:** selektor wadah CMS ditambah, ambang paragraf
  diturunkan untuk artikel pendek sebelum menyerah.

Versi 3.7, cache service worker `teman-saenghwal-v19`, aset
`?v=3.7`, APK versionCode 12 (build-apk.sh diperbarui, APK
dibangun agen utama).

## v3.6 — fitur ringkasan AI opsional dibuang

Atas permintaan Wahyu sesudah mencoba v3.5 (sudah bagus, fitur itu
tidak perlu lagi, cukup pakai yang saat ini):
bagian ringkasan AI di lembar baca, tombolnya, kolom API key di
pengaturan, dan logika pemanggilannya dibuang seluruhnya tanpa yatim.
Papago tetap satu-satunya penerjemah isi artikel.

Versi 3.6, cache service worker `teman-saenghwal-v18`, aset `?v=3.6`,
APK versionCode 11 (build-apk.sh diperbarui, APK dibangun agen utama).

## v3.5 — web tidak error + isi artikel terperinci + Gemini opsional

Vonis lapangan: APK v3.4 beritanya banyak, versi web malah error, dan
lembar baca hanya seperti judul ("Isi lengkap belum bisa diambil
otomatis", tombol Papago hanya menerjemahkan judul). Wahyu bertanya
opsi terjemahan bagus seperti Gemini.

- **Jalur web dari uji langsung 15 Des 2026** (Origin web, header CORS
  diperiksa): RSS Google hidup cepat lewat corsproxy.link dan
  corsproxy.net (200, ACAO *); Naver hidup lewat cors.tools dan
  proxy.cors.dev (200, ACAO), sedangkan corsproxy.* dijawab Naver 403
  dan proxy.cors.dev/cors.tools dijawab Google 503. AllOrigins
  timeout/500, Codetabs 521/putus, corsproxy.io/cors.lol 401:
  dibuang. Jalur web diadu berjenjang (jalur berikutnya mulai 2,5
  detik kemudian), hasil parsial langsung tampil, cache terakhir
  tetap tampil, diagnosis jujur bila kosong.
- **Papago di web beneran:** Papago menolak panggilan langsung
  browser (tanpa CORS), tetapi POST yang sama lewat corsproxy.link
  terbukti 200 ACAO * dengan JSON translatedText (1,6-1,9 detik per
  judul). Rantai: Papago -> MyMemory -> Google cadangan terakhir.
  LibreTranslate dibuang: semua host publiknya mati/timeout saat
  diuji dan membuat judul macet di "Menerjemahkan judul…". Circuit
  breaker penyedia kini berpendinginan 60 detik, bukan mati sesesi.
- **Isi artikel terperinci:** ekstraktor membaca wadah badan berita
  media Korea (#article-view-content-div, .news_txt, .article-body,
  #dic_area, dst. dengan baris <br>), bukan hanya <p>. Di APK isi
  diambil native lewat endpoint /article (https host publik, IP
  privat/localhost ditolak); di web lewat corsproxy.net, cors.tools,
  proxy.cors.dev, corsproxy.link. Tautan Google News dicarikan judul
  yang sama di Naver untuk tautan media langsung, dan dedupe
  mengutamakan versi Naver. Tombol **Terjemahkan isi lengkap
  (Papago)** menerjemahkan isi per paragraf di dalam aplikasi.
- **Gemini opsional, key milik Wahyu sendiri:** Gemini wajib API key
  dari akun Google pemiliknya di AI Studio, sama seperti Foto
  Laporan Cold WMS; tidak ada key yang ditanam. Kolom key opsional
  di pengaturan, disimpan hanya di localStorage HP, hanya dikirim
  ke Google saat tombol Ringkasan Gemini ditekan. Tanpa key fitur
  mati dan Papago tetap jalan.
- **Bukti uji headless jaringan asli** (intersepsi permintaan
  meneruskan header CORS asli server, browser menegakkan CORS):
  100 kartu tampil, 14/15 feed berhasil, judul terjemahan Papago,
  lembar baca isi terperinci 2.656 karakter, kartu tautan Google
  isi 973 karakter, nol pageerror, overflow nol di 412 dan 360px.
  Batas jujur: web tetap bergantung proksi publik gratis yang bisa
  kena batas sewaktu-waktu; APK native tetap jalur paling andal.
  Ringkasan Gemini belum teruji tanpa key Wahyu.

Versi 3.5, cache service worker `teman-saenghwal-v17`, aset `?v=3.5`,
APK versionCode 10 (build-apk.sh diperbarui, APK dibangun agen utama).

## v3.4 — penjadwal feed tidak boleh membuang hasil parsial

Vonis lapangan 15 Des 2026 pukul 10.10 (web) dan 10.14 (APK): diagnosis
"1/3 feed gagal" tetapi kartu tetap "Berita belum terambil". Akar masalahnya
bug logika, bukan jaringan: masa dingin rss2json melempar error secara
sinkron dari `run()`, lemparan itu lolos dari `.catch` tryNext, membunuh
seluruh penjadwal feed di tengah (log hanya 3 dari 15 feed), dan hasil feed
yang sudah berhasil ikut dibuang karena `Promise.all` reject. Di APK pola
yang sama terjadi sesudah jalur native gagal di sebagian feed lalu rss2json
kena 429. v3.4: `run()` selalu dibungkus promise, masa dingin rss2json
menjadi rejection, satu feed gagal tidak membunuh penjadwal, hasil parsial
langsung tampil begitu ada berita, dan diagnosis selalu tampil bila daftar
kosong (web dan APK) dengan hitungan berhasil/cache/gagal. Proksi web:
corsproxy.io dan cors.lol dibuang (terbukti 401 butuh kunci), corsproxy.link
ditambahkan di depan untuk RSS Google (diuji langsung: RSS asli, ACAO *,
dua kueri berhasil; untuk Naver menjawab 403 sehingga hanya cadangan
terakhir). APK versionCode 9.

## v3.3 — perbaikan berita kosong di APK + kotak tempel dibuang

Vonis lapangan 15 Des 2026 pukul 10.04: sesudah v3.1/v3.2 berita di APK
tetap kosong. Akar paling mungkin: WebView memulihkan halaman lama
`file:///android_asset/index.html` dari savedInstanceState APK sebelumnya,
sehingga origin `file://` membuat deteksi APK gagal dan jalur native
`/proxy` tidak pernah dicoba. v3.3 membuang `restoreState` (selalu mulai
dari origin appassets), app.js menyembuhkan diri bila bridge Android ada
tetapi origin bukan appassets, badan respons native dibaca tuntas termasuk
gzip, jalur native dicoba dua kali, penanda versi tampil di hero
("v3.3 · APK"), dan diagnosis kegagalan per jalur tampil ringkas di bawah
status agar terbaca dari screenshot. Atas permintaan Wahyu, kotak
"Terjemahkan peringatan darurat" dan tombol Peringatan di dock dibuang
seluruhnya; zona peringatan darurat dari berita tetap ada.

## Sumber data (semua tanpa kunci API)

- **Berita:** Google News RSS edisi mengikuti negara aktif — Korea
  `hl=ko&gl=KR&ceid=KR:ko`, Jepang `hl=ja&gl=JP&ceid=JP:ja`, Indonesia
  `hl=id&gl=ID&ceid=ID:id`, negara lain `hl=<bahasa>&gl=<kode negara>`.
  Kueri memakai nama lokal wilayah aktif, kueri keselamatan, kueri
  acara/sipil, dan kueri peringatan darurat (Korea:
  `(재난문자 OR 긴급재난 OR 호우경보 OR 대설 OR 지진 OR 실종 OR 앰버 OR 산불)`;
  Jepang: `(緊急速報 OR 警報 OR 地震 OR 津波 OR 行方不明 OR 大雨 OR 洪水 OR 台風)`),
  dibatasi `when:7d`/`when:3d`. Kategori nasional memakai feed tersendiri
  beredisi tetap walau pengguna sedang di negara lain, jendela `when:14d`
  karena berita kebijakan tidak terbit tiap hari: Visa E-9 & Orang Asing
  dari Google News Korea (`고용허가제`, `E-9 비자`, `E-7 비자`, `외국인력`,
  `방문취업`, `외국인 근로자 제조업` — pekerja asing resmi terutama
  manufaktur, juga kunjungan kerja umum), dan PMI di Korea dari dua arah:
  media Korea (`인도네시아 근로자 한국`, `인도네시아 이주노동자`,
  diterjemahkan) dan media Indonesia edisi Indonesia (`pekerja migran
  Indonesia Korea`, `PMI Korea Selatan`; judulnya sudah Bahasa Indonesia
  jadi tidak diterjemahkan). Ini mengagregasi media setempat termasuk
  media lokal dan kantor berita, jadi tidak perlu RSS per media yang belum
  tentu ada dan belum tentu hidup.
- **Lokasi GPS:** `navigator.geolocation` dengan izin pengguna, lalu reverse
  geocoding tanpa kunci berlapis: BigDataCloud free client API
  (`api.bigdatacloud.net/data/reverse-geocode-client`, CORS terbuka) dipanggil
  berbahasa Inggris untuk label terbaca dan berbahasa setempat untuk nama
  kueri; cadangan Nominatim OpenStreetMap, satu kali per ketukan tombol
  sesuai kebijakan pemakaian wajar. Koordinat hanya dipakai di HP pengguna
  untuk wilayah, berita, dan cuaca; aplikasi ini tidak punya server.
- **Jalur ambil (CORS):** aplikasi statis tidak bisa mengambil RSS lintas
  domain langsung, jadi berlapis: rss2json (RSS ke JSON, CORS terbuka, tanpa
  kunci, maks. 10 item per feed) → AllOrigins (XML mentah) → Codetabs →
  cors.dev. XML diurai di browser dengan DOMParser. Jalur yang berhasil dan
  yang gagal dicatat di panel "Sumber, terjemahan, dan batasannya" di aplikasi.
- **Terjemahan:** berlapis tanpa kunci, dicoba berurutan per judul, bahasa
  sumber mengikuti negara aktif (`ko|id`, `ja|id`, dst.; berita Indonesia
  tidak diterjemahkan): Google Translate endpoint `gtx` (CORS terbuka di
  Chromium, tidak resmi, bisa dibatasi Google sewaktu-waktu) → MyMemory
  (kuota anonim 5.000 karakter/hari per IP; status kuota dibaca dari body,
  bukan hanya HTTP) → Lingva instans publik → LibreTranslate instans publik
  tanpa kunci (`libretranslate.de` dst.; `libretranslate.com` sendiri
  berbayar). Penyedia yang gagal 3 kali beruntun dimatikan untuk sesi itu.
  Lima judul diterjemahkan paralel dan tiap kartu diperbarui begitu judulnya
  jadi, tidak menunggu semuanya selesai. Hasil di-cache di localStorage
  per bahasa sumber. Bila semua gagal: ringkasan kata kunci Bahasa Indonesia
  dari kamus istilah lokal (화재/火災=kebakaran, 소방/消防=pemadam, dst.)
  plus judul asli, dengan status jujur di kartu. Tidak ada terjemahan karangan.
- **Lembar baca "Intinya":** ketuk kartu atau tombol "Baca di sini" membuka
  lembar baca di dalam aplikasi: judul Indonesia besar, judul asli, lalu
  intinya saja — apa, di mana, kapan, sumber, kata kunci — dari judul dan
  ringkasan RSS yang diterjemahkan. Aplikasi juga mencoba mengambil isi
  artikel lewat proksi yang sama (mengikuti canonical tautan Google News
  sekali), mengambil paragraf awal, dan menerjemahkannya. Bila isi artikel
  tidak bisa diambil (paywall, login, halaman persetujuan, proksi gagal),
  itu dinyatakan apa adanya; yang tampil hanya judul dan ringkasan RSS.
  Google Translate hanya pilihan kecil, bukan tujuan klik utama.
- **Peringatan darurat:** kategori dan zona menonjol di atas daftar yang
  memantau berita peringatan resmi wilayah aktif (재난문자, 긴급재난,
  호우경보, 대설, 지진, 실종, 앰버 di Korea; 緊急速報, 警報, 地震, 津波,
  行方不明 di Jepang; padanan setempat di negara lain), diterjemahkan, dan
  — bila izin notifikasi diberikan — memberi notifikasi browser saat
  aplikasi terbuka, sekali per peringatan. **Batasan mutlak:** aplikasi web
  tidak bisa menggantikan peringatan darurat seluler pemerintah yang
  berbunyi walau HP silent; bunyi itu Cell Broadcast dari operator dan
  pemerintah, di luar jangkauan aplikasi web mana pun. Aplikasi ini hanya
  merangkum dan menerjemahkan beritanya.
- **Cuaca:** Open-Meteo untuk koordinat wilayah aktif (GPS di mode lokasi,
  wilayah pertama di mode manual), tanpa kunci, CORS terbuka, zona waktu
  mengikuti lokasi (`timezone=auto`), dengan atribusi di kartu cuaca.
  Cache cuaca hanya dipakai bila koordinatnya dekat dengan wilayah aktif.
  Di mode manual koordinat diganti lewat pencarian nama tempat Open-Meteo
  Geocoding (tanpa kunci) di pengaturan, atau isian latitude/longitude
  manual bila pencarian gagal.

## Offline dan kegagalan

Berita terakhir yang berhasil diambil disimpan di localStorage beserta waktu
ambilnya dan tanda tangan wilayahnya; cache hanya tampil untuk wilayah yang
sama, berita Daeso tidak menyamar jadi berita Tokyo. Bila offline atau semua
jalur gagal, cache itu yang tampil dengan penanda "dari cache HP". Bila belum
pernah berhasil, tampil pesan jujur "Berita belum terambil" — aplikasi tidak
mengarang berita. Service worker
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
- Terjemahan mesin judul dan paragraf awal bisa keliru, terutama nama tempat
  dan istilah teknis. Judul asli selalu ditampilkan; periksa tautan asli
  sebelum bertindak, terutama berita kebakaran dan peringatan darurat.
- Isi artikel sering tidak bisa diambil otomatis (paywall, login, halaman
  persetujuan Google News, proksi mati); lembar "Intinya" lalu hanya berisi
  judul dan ringkasan RSS, dinyatakan apa adanya.
- Peringatan darurat di aplikasi mengikuti berita, jadi bisa terlambat atau
  tidak muncul sama sekali. Ia bukan sistem peringatan resmi dan tidak
  menggantikan Cell Broadcast pemerintah/operator.
- Reverse geocoding bisa salah mengenali distrik di perbatasan wilayah;
  nama wilayah hasil GPS selalu ditampilkan agar bisa diperiksa, dan mode
  manual tetap tersedia.
- Wilayah kecil tidak punya berita baru setiap hari; tab wilayah bisa kosong
  dan itu dinyatakan apa adanya.
- Kategori dan wilayah ditebak dari kata kunci bahasa setempat di
  judul/deskripsi.
- Geocoding pencarian tempat bisa mengembalikan tempat bernama sama di
  daerah lain; hasil pencarian ditampilkan untuk dipilih, bukan langsung
  dipercaya.

## Berkas

- `index.html` struktur, `style.css` tampilan, `app.js` logika,
  `manifest.json` + `sw.js` + `icon.svg` untuk PWA yang bisa diinstal.
  Ikon instal memakai SVG (`sizes: any`, `purpose: any maskable`) karena
  berkas PNG tidak ikut terpush ke repo; `icon-192.png`/`icon-512.png`
  tetap disimpan lokal sebagai cadangan dan sumber ikon launcher APK.
  Aset service worker hanya memuat berkas yang ada di repo — satu aset
  404 membuat `cache.addAll` gagal total dan PWA tidak bisa diinstal.
- `app/` + `build-apk.sh`: APK WebView (`com.wahyurizki.temansaenghwal`, label Teman Saenghwal Baru) seperti
  aplikasi Wahyu lain, fullscreen native, izin lokasi untuk
  "Ikuti lokasiku", bridge clipboard/tautan eksternal/file. Keystore
  `teman-saenghwal-release.keystore` (alias `temansaenghwal`, kata sandi
  di `.keystore-password`) jangan diganti agar update bisa menimpa.
- `tools/cek.py` gerbang pra-push: berkas inti ada, nama Teman Saenghwal
  konsisten, manifest sah, aset service worker ada, tab dan pengaturan ada,
  sintaks JS lolos `node --check` bila node tersedia.

## Uji

Render headless Chromium 412×915 dengan mock GPS dan mock sumber: Ansan dan
Seoul menghasilkan kueri Korea edisi KR, Tokyo menghasilkan kueri Jepang
edisi JP, terjemahan mock jalan, zona peringatan darurat tampil menonjol,
lembar "Intinya" terbuka, nol pageerror. Di sandbox pembangunan, jaringan
keluar terblokir sehingga jalur eksternal gagal di sana (tercatat apa adanya
di panel sumber); logika dibuktikan lewat mock. Bukti hidupnya adalah
membuka aplikasi dari HP/browser dengan internet dan mengetuk
"Ikuti lokasiku".

## v1.5 — perbaikan tampilan rusak campuran cache

Screenshot lapangan menunjukkan index v1.4 tercampur style.css lama dari
cache service worker cache-first: tombol mode tampil polos dan ikon SVG
membesar memenuhi layar. Perbaikan: berkas inti network-first di service
worker (cache v8, install `cache:'reload'`), aset berversi `?v=1.5`,
CSS kritis sebaris di index.html, semua ikon SVG berukuran tetap
width/height, penanda versi terlihat di kaki halaman, muat ulang sekali
otomatis saat service worker baru mengambil alih, dan tombol refresh
memberi umpan balik visual (berputar, nonaktif, badge "Memuat ulang…").

## v2.0 — rombak UI ala Sailfish OS

Wahyu bosan UI ala iOS, jadi tampilan dirombak total mengikuti bahasa
desain Sailfish OS (Silica), fungsi v1.5 utuh:

- **Ambience:** gradasi dalam menyatu dari atas ke bawah (teal gelap ke
  hampir hitam), satu warna aksen teal `#35d0ba` mewarnai seluruh UI —
  eyebrow, cuaca, halaman/kategori aktif, tautan aksi, fokus. Pijar
  ambience di kanvas mengikuti perjalanan matahari/bulan dan rona gradasi
  berubah menurut jam (siang teal, senja ungu-tembaga, malam sangat dalam).
- **Teks putih tipis elegan:** judul besar weight 200, label huruf kecil
  berjarak lebar, teks sekunder putih transparan.
- **Daftar tanpa kartu:** berita adalah baris transparan dipisah garis
  rambut, tag menjadi teks kecil huruf kapital berwarna, aksi menjadi teks
  aksen. Tidak ada lagi kartu putih membulat dan tombol pil besar.
- **Pulley menu:** tarik pegangan "Tarik untuk menu" di paling atas ke
  bawah — menu turun mengikuti jari, sorotan aksen berpindah mengikuti
  jarak tarikan, lepas untuk menjalankan (Muat ulang, Ikuti lokasiku,
  Wilayah manual, Notifikasi peringatan, Pengaturan wilayah). Ketuk
  pegangan untuk membuka/menutup, jalan untuk mouse dan sarung tangan.
- **Geser antar halaman:** geser horizontal pada daftar berita berpindah
  halaman wilayah (Semua, wilayah 1, wilayah 2, wilayah 3) dengan titik
  indikator halaman kecil; kategori adalah baris teks yang digeser
  menyamping. Panah keyboard kiri/kanan juga berpindah halaman.
- **Lembar baca** menjadi halaman penuh ambience dengan tombol kembali
  garis tipis, bukan lembar bawah putih.
- Target sentuh tetap besar (baris dan item pulley >= 50px) untuk sarung
  tangan, tanpa emotikon, ikon garis tipis.

Versi 2.0, cache service worker `teman-saenghwal-v10`, aset `?v=2.0`,
APK versionCode 3.


## v2.1 — perbaikan dari vonis lapangan

- Feed tidak lagi ditembak 9 sekaligus: prioritas peringatan darurat dan
  wilayah tempat tinggal dulu, maksimal dua bersamaan dengan jeda,
  rss2json yang kena 429/503 dicoba ulang sekali dengan backoff lalu
  masa dingin untuk feed lain. Hasil tiap feed di-cache sendiri; feed yang
  gagal memakai cache terakhirnya, muat awal memakai cache segar 30 menit.
  Log sumber tampil sebagai ringkasan kecil, detailnya bisa dibuka.
- Kamus perbaikan istilah resmi sesudah terjemahan mesin, misalnya
  국립소방병원 menjadi Rumah Sakit Pemadam Kebakaran Nasional, bukan
  Rumah Sakit Kebakaran. Berita pembukaan rumah sakit pemadam tidak lagi
  masuk kategori kebakaran.
- Ringkasan RSS yang hanya mengulang judul dan sumber disembunyikan;
  status terjemahan ringkasan jujur (memuat/ok/gagal), tidak menyusul selamanya.
- Lembar baca lebih lengkap: beberapa paragraf awal artikel diambil lewat
  r.jina.ai (cadangan proksi + canonical) dan diterjemahkan; bila isi penuh
  gagal, ringkasan RSS terjemahan utuh yang tampil dan pesan kegagalannya ringkas.
- Rasa Sailfish diperkuat: ambience bernapas pelan, pulley bercahaya aksen,
  tipografi lebih tipis, sorotan baris saat disentuh.
- Judul wilayah mengikuti lokasi aktif: mode GPS mengikuti kota saat ini,
  mode manual mengikuti wilayah pertama. Nama aplikasi tetap Teman Saenghwal.

## v3.0 — gabungan bodi Kawan E9, kartu geser Apple, ambience Sailfish

Vonis lapangan Wahyu: UI Sailfish murni tidak cocok, tampilan bertumpuk,
swipe kembali malah keluar aplikasi, judul lembar baca kepotong kanan,
terjemahan terlalu singkat, dan berita PMI melenceng (Bank Sentral Korea
borong emas). v3.0 menggabungkan tiga arah:

- **Bodi Kawan E9:** wadah max-w-5xl padding rapat, kartu liquid-glass
  squircle 28px, sub-kaca 22px, hero kapsul gelap ala Dynamic Island,
  tab-pill wilayah, chip kategori pil, segmented control mode lokasi,
  dock bawah kaca (Muat ulang, Lokasiku, Peringatan, Pengaturan),
  gerakan taktil scale .968. Pola diambil dari
  `~/workspace/kawan-e9-repo/index.html`.
- **Kartu geser ala Apple:** daftar berita menjadi carousel horizontal
  apple-shelf seperti Kawan E9 — geser menyamping, scroll-snap mandatory
  rapi di tengah, kartu besar 86vw (maks 420px) membulat 28px, kartu
  berikutnya mengintip, penghitung kartu dan tombol sebelum/berikutnya.
  Klik sesudah menggeser ditahan agar kartu tidak terbuka tanpa sengaja.
- **Background Sailfish gelap:** ambience gradasi dalam, pijar aksen
  mengikuti jam dan cuaca (kanvas langit), bernapas pelan. Yang dibuang
  hanya pulley menu dan geser-halaman Sailfish.
- **Kembali aman:** lembar baca bawah dan panel pengaturan masuk tumpukan
  history state; tombol/gestur kembali menutup yang sedang terbuka,
  bukan keluar aplikasi. Lembar baca juga bisa ditutup tombol X, latar,
  atau Escape.
- **Tidak kepotong:** tidak ada overflow horizontal di 360/412px, semua
  teks membungkus (`overflow-wrap:anywhere`, `overflow-x:clip`).
- **Terjemahan diperinci:** isi artikel sampai 10 paragraf diterjemahkan
  utuh, teks panjang dipecah per kalimat maks ~420 karakter dan semua
  potongan diterjemahkan (sebelumnya paragraf dipotong 500 karakter dan
  MyMemory 160 karakter). Lembar baca tanpa pengulangan: judul sekali,
  inti ringkas (di mana, kapan, sumber, kata kunci), isi terperinci;
  ringkasan RSS hanya bila isi artikel gagal terambil.
- **PMI disaring:** kueri frasa persis plus saringan relevansi di aplikasi
  — hasil wajib soal pekerja migran Indonesia di Korea, yang hanya
  menyebut Korea dibuang, termasuk dari cache lama. Kategori Visa
  disaring serupa.

Versi 3.0, cache service worker `teman-saenghwal-v12`, aset `?v=3.0`,
APK versionCode 5 (build-apk.sh diperbarui, APK dibangun agen utama).

## v3.1 — perbaikan APK berita kosong + bug screenshot lapangan

Vonis lapangan Wahyu: versi web beritanya keluar, versi APK tidak mau
ambil berita. Akar masalahnya khusus APK: aset dimuat dari
`file:///android_asset/index.html` sehingga origin halaman `file://`
(`Origin: null` untuk fetch) — cuaca Open-Meteo lolos, jalur berita
lewat proksi publik gagal semua, dan statusnya "percobaan terakhir
belum pernah" karena percobaan hanya dicatat saat berhasil. Uji dari
sini juga membuktikan proksi publik sedang rapuh: rss2json anonim
cepat kena 429, corsproxy.io/cors.lol menjawab 401, Codetabs 521,
AllOrigins timeout/500; Google News RSS langsung tidak mengirim
header CORS sehingga browser tidak bisa mengambilnya sendiri.

- **APK origin https + RSS native:** pola WebViewAssetLoader tanpa
  dependensi AndroidX. `MainActivity.shouldInterceptRequest`
  menyajikan aset pada `https://appassets.androidplatform.net/assets/`
  (origin https sah: localStorage, geolocation, fetch CORS sama
  seperti web) dan endpoint `/proxy?url=...` mengambil RSS
  `news.google.com` secara native lewat HttpURLConnection — tanpa
  CORS, tanpa kuota proksi publik. Hanya RSS Google News yang
  diizinkan lewat endpoint itu. Akses file dimatikan, mixed content
  ditolak, izin INTERNET + ACCESS_NETWORK_STATE di manifest.
  Service worker tidak didaftarkan di APK (aset sudah offline dari
  paket). Web tetap memakai proksi publik berlapis sebagai cadangan.
- **Status jujur:** percobaan terakhir dicatat saat pengambilan
  dimulai dan disimpan; status menampilkan "sedang mengambil" atau
  "percobaan terakhir HH.MM (gagal)", `updatedAt` hanya untuk
  keberhasilan/cache.
- **Chip tidak kepotong:** baris tab/kategori punya padding tepi,
  `scroll-padding-inline`, dan spacer akhir; chip aktif digeser masuk
  layar saat diketuk.
- **Dock tidak menutupi isi:** ruang bawah halaman 132px + safe-area
  dan `scroll-padding-bottom` sebesar dock.
- **Label pengaturan tidak tumpang tindih:** legend fieldset dibuat
  baris judul di dalam kartu (float + width 100%), bukan duduk di
  garis tepi menimpa kartu bawahnya.
- **Notifikasi tidak didukung disembunyikan:** di WebView APK tombol
  itu hilang dan Pengaturan wilayah selebar baris.

Versi 3.1, cache service worker `teman-saenghwal-v13`, aset `?v=3.1`,
APK versionCode 6 (build-apk.sh diperbarui, APK dibangun agen utama).

## v3.2 — Papago (Naver) penerjemah utama + sumber Naver News

Permintaan Wahyu: terjemahan jangan Google Translate sebagai utama
(hasilnya kadang aneh untuk Bahasa Korea), pakai Papago/terjemahan
Korea dari Naver; sumber berita juga ditambah Naver, jangan hanya
Google. Dua-duanya Naver.

- **Papago utama:** rantai terjemahan sekarang Papago (Naver) →
  MyMemory → LibreTranslate publik → Google Translate cadangan
  terakhir. Lingva dibuang karena backend-nya Google. Endpoint web
  Papago tanpa kunci terbukti menjawab dari sandbox
  (`POST papago.naver.com/api/text/translation`, form
  source/target/text/dict/useGlossary/honorific, JSON
  `translatedText`; contoh ko→id dan ja→id berhasil), tetapi tidak
  mengirim header CORS dan preflight-nya 403, jadi browser web tidak
  bisa memanggilnya langsung: di web percobaan Papago gagal cepat
  lalu cadangan yang bekerja. Di APK, `MainActivity` mengambil
  Papago native lewat endpoint `/papago` di origin appassets
  (daftar putih bahasa, teks maks 5.000 karakter). Tombol Google
  Translate di kartu dan lembar baca diganti tombol **Papago**
  membuka `papago.naver.com/?sk=...&tk=id&st=...`. Kamus istilah
  resmi tetap jalan sesudah terjemahan. Cache terjemahan lama era
  Google tidak dipakai lagi: kunci cache baru
  `teman-senghwal-terjemahan-v2` dan terjemahan tersimpan di cache
  berita diterjemahkan ulang lewat rantai Papago.
- **Naver News:** feed pencarian berita Naver
  (`m.search.naver.com/search.naver?where=m_news`, urut terbaru)
  ditambahkan untuk wilayah aktif 1/2/3 dan keselamatan pada profil
  Korea, serta Visa E-9 & Orang Asing dan PMI di Korea (media
  Korea). Kueri diturunkan dari kueri Google yang sama (`when:`
  dibuang, `OR` menjadi `|`). Hasil HTML diurai (judul `.title`,
  ringkasan `.body`, sumber `.prof`, waktu relatif Korea), digabung
  dengan Google, judul mirip didedupe (normalisasi spasi/tanda
  baca/awalan kurung, simpan ringkasan terlengkap), dan tiap kartu
  serta lembar baca ditandai sumbernya Google atau Naver. Di APK
  izin proksi native diperluas ke `m.search.naver.com/search.naver`
  (tetap daftar putih, bukan proksi umum); di web lewat proksi
  publik cadangan yang sama seperti RSS. OpenAPI Naver resmi tidak
  dipakai karena butuh client ID/secret.
- **Bukti endpoint dari sandbox:** Papago ko→id dan ja→id HTTP 200
  tanpa kunci; CORS Papago tidak ada (preflight 403). Pencarian
  berita Naver HTTP 200 dan terurai (15 judul per kueri uji,
  termasuk kueri keselamatan dengan `|`, visa, dan PMI). Proksi
  publik untuk web sedang rapuh saat diuji (AllOrigins 408/522,
  corsproxy.io/cors.lol 401, Codetabs 521, r.jina.ai 403 untuk
  Naver), jadi jalur Naver/Papago di web belum terbukti hidup;
  jalur APK native memakai endpoint yang sama dengan yang terbukti
  dari sandbox, tetapi belum teruji di HP fisik.

Versi 3.2, cache service worker `teman-saenghwal-v14`, aset `?v=3.2`,
APK versionCode 7 (build-apk.sh diperbarui, APK dibangun agen utama).
