package com.wahyurizki.temansaenghwal;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.HashMap;
import java.util.Map;
import java.util.zip.GZIPInputStream;

/**
 * Teman Saenghwal — WebView wrapper.
 *
 * Bug lapangan v3.0: aset dimuat dari file:///android_asset/index.html,
 * sehingga origin halaman adalah file:// (Origin: null untuk fetch).
 * Cuaca Open-Meteo lolos, tetapi jalur berita lewat proksi publik gagal
 * semua di APK padahal versi web (origin https) beritanya keluar.
 *
 * Perbaikan v3.1, pola WebViewAssetLoader tanpa dependensi AndroidX:
 * aset disajikan sendiri lewat shouldInterceptRequest pada origin
 * https://appassets.androidplatform.net/assets/... sehingga halaman
 * punya origin https yang sah (localStorage, geolocation, dan fetch
 * CORS berperilaku sama seperti web), dan RSS Google News diambil
 * native lewat endpoint /proxy?url=... di origin yang sama —
 * HttpURLConnection tidak terikat CORS dan tidak ikut kuota proksi
 * publik (rss2json anonim cepat kena 429, proksi lain 401/timeout).
 *
 * v3.2 atas permintaan Wahyu, dua-duanya Naver: sumber berita ditambah
 * Naver News dan penerjemah utama Papago. Izin /proxy diperluas ke
 * pencarian berita Naver (m.search.naver.com/search.naver), dan
 * endpoint /papago?source=&target=&text= mengambil terjemahan Papago
 * native (POST form ke papago.naver.com/api/text/translation, tanpa
 * kunci; endpoint itu tidak mengirim header CORS sehingga browser
 * web tidak bisa memanggilnya langsung, APK bisa). Endpoint proksi
 * tetap daftar putih ketat, bukan proksi umum.
 * v3.3: restoreState dibuang (halaman file:// lama sesudah update
 * membuat jalur native tidak pernah dicoba), badan respons dibaca
 * tuntas termasuk gzip, kotak tempel peringatan dibuang atas
 * permintaan Wahyu (zona peringatan dari berita tetap ada).
 * v3.5: endpoint /article mengambil halaman artikel native agar
 * isi terperinci benar-benar terambil di APK (sebelumnya lembar
 * baca hanya judul karena proksi publik/r.jina.ai rapuh).
 * v3.7: vonis lapangan artikel 음성타임즈 via Google News tetap
 * "isi belum bisa diambil". Akarnya berlapis: judul persis tidak
 * terindeks Naver, media lokal itu hanya HTTP (ditolak daftar
 * putih lama), UA mobile dialihkan lewat JavaScript ke m.*,
 * charset-nya EUC-KR (dulu dikirim mentah berlabel UTF-8), dan
 * server media lokal sering memutus unduhan di tengah. Sekarang
 * /article mengizinkan HTTP host publik, memakai UA desktop,
 * mengikuti pengalihan HTTP lintas skema + JS/meta, mendekode
 * charset halaman ke UTF-8, dan menoleransi badan parsial.
 * Endpoint /googleurl membuka tautan pengalih Google News
 * (batchexecute Fbv4je dengan token data-n-a-* dari halamannya)
 * menjadi URL media asli.
 * v4.2: widget layar utama native (SaenghwalWidgetProvider).
 * v4.3: cuaca widget disegarkan di latar (WidgetRefreshJob,
 * JobScheduler 30 menit + RECEIVE_BOOT_COMPLETED), notifikasi hanya
 * cuaca buruk (POST_NOTIFICATIONS), dialog panduan izin/baterai
 * sekali tampil. Aplikasi meneruskan wilayah aktif, cuaca, judul
 * teratas, jam pembaruan, dan koordinat lewat Bridge.updateWidget.
 * Data tersimpan tetap di perangkat (WebView localStorage).
 * "Ikuti lokasiku" memakai geolocation WebView dengan izin lokasi Android.
 */
public class MainActivity extends Activity {
    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_WRITE_STORAGE = 1002;
    private static final int REQ_LOCATION = 1003;
    private static final int REQ_NOTIFICATIONS = 1004;
    static final String ASSET_HOST = "appassets.androidplatform.net";
    static final String BASE_URL = "https://" + ASSET_HOST + "/assets/index.html";
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private String pendingFileName;
    private String pendingMime;
    private byte[] pendingBytes;
    private String pendingGeoOrigin;
    private GeolocationPermissions.Callback pendingGeoCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0C1A2B"));
        setContentView(webView);
        enterFullscreen();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(true);
        // Aset disajikan lewat origin https appassets, bukan file://:
        // akses file dimatikan agar origin halaman tidak kembali null.
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(true);
        settings.setUserAgentString(settings.getUserAgentString() + " TemanSaenghwalApp/4.3");

        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && ASSET_HOST.equals(uri.getHost())) {
                    String path = uri.getPath() == null ? "" : uri.getPath();
                    if ("/proxy".equals(path)) {
                        return fetchNewsNative(uri.getQueryParameter("url"));
                    }
                    if ("/article".equals(path)) {
                        return fetchArticleNative(uri.getQueryParameter("url"));
                    }
                    if ("/googleurl".equals(path)) {
                        return fetchGoogleUrlNative(
                                uri.getQueryParameter("id"),
                                uri.getQueryParameter("ts"),
                                uri.getQueryParameter("sg"));
                    }
                    if ("/papago".equals(path)) {
                        return fetchPapagoNative(
                                uri.getQueryParameter("source"),
                                uri.getQueryParameter("target"),
                                uri.getQueryParameter("text"));
                    }
                    if (path.startsWith("/assets/")) {
                        return serveAsset(path.substring("/assets/".length()));
                    }
                    return textResponse(404, "Tidak ditemukan");
                }
                return null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrl(request.getUrl());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrl(Uri.parse(url));
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(
                    String origin, GeolocationPermissions.Callback callback) {
                // navigator.geolocation di halaman: izinkan hanya bila izin
                // lokasi Android sudah diberikan; bila belum, minta dulu
                // lewat dialog sistem, lalu jawab prompt WebView ini.
                if (hasLocationPermission()) {
                    callback.invoke(origin, true, false);
                } else {
                    pendingGeoOrigin = origin;
                    pendingGeoCallback = callback;
                    requestPermissions(new String[]{
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_LOCATION);
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                String[] types = params != null ? params.getAcceptTypes() : null;
                intent.setType(types != null && types.length > 0 && !types[0].isEmpty()
                        ? types[0] : "*/*");
                try {
                    startActivityForResult(Intent.createChooser(intent, "Pilih berkas"),
                            REQ_FILE_CHOOSER);
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    toast("Tidak ada aplikasi file di perangkat ini");
                    return false;
                }
                return true;
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog,
                                          boolean isUserGesture, Message resultMsg) {
                // Tautan target="_blank" (berita asli, Papago)
                // dibuka di browser asli, bukan jendela WebView kosong.
                WebView.HitTestResult hit = view.getHitTestResult();
                String url = hit != null ? hit.getExtra() : null;
                if (url != null) {
                    openExternal(url);
                    return false;
                }
                WebView transport = new WebView(MainActivity.this);
                transport.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                        openExternal(req.getUrl().toString());
                        return true;
                    }
                });
                WebView.WebViewTransport t = (WebView.WebViewTransport) resultMsg.obj;
                t.setWebView(transport);
                resultMsg.sendToTarget();
                return true;
            }
        });

        applyBarColors(true);
        /* v3.3: JANGAN restoreState. Sesudah update APK, savedInstanceState
           bisa memulihkan halaman lama file:///android_asset/index.html:
           asetnya baru tetapi origin file:// membuat deteksi APK di JS
           gagal dan jalur native /proxy tidak pernah dicoba, sehingga
           berita kosong padahal web bisa (vonis lapangan 10.04).
           Keadaan aplikasi tersimpan di localStorage, bukan riwayat
           WebView, jadi selalu mulai dari origin appassets yang benar. */
        webView.clearCache(true);
        webView.loadUrl(BASE_URL);
        SaenghwalWidgetProvider.scheduleRefresh(this);
        maybeShowPermissionGuide();
    }


    /** Sajikan berkas dari folder assets pada origin https appassets. */
    private WebResourceResponse serveAsset(String name) {
        if (name == null || name.isEmpty() || name.contains("..")) {
            return textResponse(404, "Tidak ditemukan");
        }
        try {
            InputStream in = getAssets().open(name);
            String mime = "application/octet-stream";
            String encoding = null;
            if (name.endsWith(".html")) { mime = "text/html"; encoding = "UTF-8"; }
            else if (name.endsWith(".css")) { mime = "text/css"; encoding = "UTF-8"; }
            else if (name.endsWith(".js")) { mime = "text/javascript"; encoding = "UTF-8"; }
            else if (name.endsWith(".json")) { mime = "application/json"; encoding = "UTF-8"; }
            else if (name.endsWith(".svg")) { mime = "image/svg+xml"; encoding = "UTF-8"; }
            else if (name.endsWith(".png")) { mime = "image/png"; }
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            return new WebResourceResponse(mime, encoding, 200, "OK", headers, in);
        } catch (IOException e) {
            return textResponse(404, "Tidak ditemukan");
        }
    }

    private WebResourceResponse textResponse(int status, String message) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        return new WebResourceResponse("text/plain", "UTF-8", status,
                status == 404 ? "Not Found" : "Bad Gateway", headers,
                new ByteArrayInputStream(message.getBytes(StandardCharsets.UTF_8)));
    }

    /**
     * Daftar putih proksi native: hanya RSS Google News dan pencarian
     * berita Naver. Bukan proksi umum; domain lain ditolak 502.
     */
    static boolean isAllowedProxyUrl(String raw) {
        if (raw == null) return false;
        try {
            URL u = new URL(raw);
            if (!"https".equals(u.getProtocol()) || u.getPath() == null) return false;
            String host = u.getHost();
            if ("news.google.com".equals(host)) {
                return u.getPath().startsWith("/rss/");
            }
            if ("m.search.naver.com".equals(host) || "search.naver.com".equals(host)) {
                return "/search.naver".equals(u.getPath());
            }
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Daftar putih artikel native: halaman berita dari tautan feed.
     * HTTP dan HTTPS ke host publik (banyak media lokal Korea hanya
     * HTTP, mis. estimes.co.kr; menolaknya membuat isi tidak pernah
     * terambil); localhost, IP privat literal, kredensial di URL,
     * dan host aplikasi sendiri ditolak. Ini bukan proksi umum
     * untuk sembarang skema/host internal.
     */
    static boolean isAllowedArticleUrl(String raw) {
        if (raw == null) return false;
        try {
            URL u = new URL(raw);
            if (!"https".equals(u.getProtocol())
                    && !"http".equals(u.getProtocol())) return false;
            if (u.getUserInfo() != null) return false;
            String host = u.getHost() == null ? "" : u.getHost().toLowerCase();
            if (host.isEmpty() || ASSET_HOST.equals(host)
                    || "localhost".equals(host) || host.endsWith(".local")) {
                return false;
            }
            if (host.matches("\\d+\\.\\d+\\.\\d+\\.\\d+")) {
                String[] parts = host.split("\\.");
                int a = Integer.parseInt(parts[0]);
                int b = Integer.parseInt(parts[1]);
                if (a == 10 || a == 127 || a == 0
                        || (a == 172 && b >= 16 && b <= 31)
                        || (a == 192 && b == 168)
                        || (a == 169 && b == 254)) {
                    return false;
                }
            }
            return host.contains(".");
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Ambil halaman artikel secara native (v3.5, diperkuat v3.7):
     * tautan media dari feed Naver/Google dibuka langsung
     * HttpURLConnection. Pengalihan diikuti manual sampai 5 lompatan
     * (termasuk HTTP->HTTPS yang tidak diikuti HttpURLConnection dan
     * pengalihan JavaScript/meta-refresh media lokal, mis. www
     * estimes.co.kr menjawab skrip location.href ke m.estimes.co.kr
     * untuk UA mobile). UA desktop dipakai agar halaman penuh yang
     * dijawab, bukan skrip pengalih. Badan halaman didekode menurut
     * charset aslinya (media lokal Korea banyak EUC-KR) lalu dikirim
     * ke JS sebagai UTF-8; badan parsial akibat server memutus
     * unduhan di tengah tetap dipakai. JS mengekstrak paragraf isi
     * dan menerjemahkannya Papago per paragraf.
     */
    private WebResourceResponse fetchArticleNative(String rawUrl) {
        String current = rawUrl;
        for (int hop = 0; hop <= 5; hop++) {
            if (!isAllowedArticleUrl(current)) {
                return textResponse(502, "URL artikel tidak diizinkan: " + current);
            }
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(current).openConnection();
                conn.setConnectTimeout(7000);
                conn.setReadTimeout(12000);
                conn.setInstanceFollowRedirects(false);
                conn.setRequestProperty("User-Agent",
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                                + "AppleWebKit/537.36 (KHTML, like Gecko) "
                                + "Chrome/120.0 Safari/537.36");
                conn.setRequestProperty("Accept",
                        "text/html,application/xhtml+xml,*/*");
                conn.setRequestProperty("Accept-Language", "ko-KR,ko;q=0.9,id;q=0.8");
                conn.setRequestProperty("Accept-Encoding", "gzip");
                int code = conn.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = conn.getHeaderField("Location");
                    if (loc == null || loc.isEmpty()) {
                        return textResponse(502, "Artikel mengalihkan tanpa tujuan");
                    }
                    current = new URL(new URL(current), loc).toString();
                    continue;
                }
                if (code < 200 || code >= 300) {
                    return textResponse(502, "Artikel menjawab HTTP " + code
                            + " di " + current);
                }
                byte[] body = readBody(conn);
                if (body.length == 0) return textResponse(502, "Artikel kosong");
                String html = decodeHtmlBytes(body, conn.getContentType());
                String jsRedirect = jsRedirectTarget(html);
                if (jsRedirect != null && hop < 5) {
                    current = new URL(new URL(current), jsRedirect).toString();
                    continue;
                }
                byte[] utf8 = html.getBytes(StandardCharsets.UTF_8);
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "no-store");
                headers.put("Content-Length", String.valueOf(utf8.length));
                headers.put("X-Final-Url", current);
                return new WebResourceResponse("text/html", "UTF-8",
                        200, "OK", headers, new ByteArrayInputStream(utf8));
            } catch (Exception e) {
                return textResponse(502, "Gagal mengambil artikel: "
                        + e.getClass().getSimpleName() + " " + e.getMessage()
                        + " di " + current);
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
        return textResponse(502, "Artikel mengalihkan terlalu banyak");
    }

    /** Tujuan pengalihan JavaScript/meta-refresh pada halaman kecil. */
    static String jsRedirectTarget(String html) {
        if (html == null || html.length() > 20000) return null;
        Matcher m = Pattern.compile(
                "(?:location\\.href|location\\.replace|window\\.location)"
                        + "\\s*(?:=|\\()\\s*['\"]([^'\"]+)['\"]")
                .matcher(html);
        if (m.find()) return m.group(1);
        m = Pattern.compile(
                "(?i)<meta[^>]+http-equiv\\s*=\\s*['\"]?refresh['\"]?[^>]+"
                        + "content\\s*=\\s*['\"][^'\"]*url=([^'\"]+)['\"]")
                .matcher(html);
        if (m.find()) return m.group(1).trim();
        return null;
    }

    /** Dekode badan HTML menurut charset Content-Type/meta ke teks. */
    static String decodeHtmlBytes(byte[] body, String contentType) {
        String charset = null;
        if (contentType != null) {
            Matcher m = Pattern.compile("(?i)charset=([\\w.-]+)")
                    .matcher(contentType);
            if (m.find()) charset = m.group(1);
        }
        if (charset == null) {
            String head = new String(body, 0, Math.min(body.length, 4096),
                    StandardCharsets.ISO_8859_1);
            Matcher m = Pattern.compile("(?i)charset\\s*=\\s*['\"]?([\\w.-]+)")
                    .matcher(head);
            if (m.find()) charset = m.group(1);
        }
        if (charset != null) {
            String cs = charset.toLowerCase();
            if (cs.equals("euc-kr") || cs.equals("ks_c_5601-1987")
                    || cs.equals("ksc5601") || cs.equals("5601")) {
                charset = "EUC-KR";
            } else if (cs.equals("windows-949") || cs.equals("uhc")) {
                charset = "MS949";
            } else if (cs.equals("shift_jis") || cs.equals("shift-jis")
                    || cs.equals("sjis") || cs.equals("x-sjis")) {
                charset = "Shift_JIS";
            }
            try {
                return new String(body, Charset.forName(charset));
            } catch (Exception e) {
                /* charset tidak dikenal: lanjut UTF-8 di bawah */
            }
        }
        return new String(body, StandardCharsets.UTF_8);
    }

    /**
     * Buka tautan pengalih Google News menjadi URL media asli (v3.7).
     * Halaman pengalih memuat token data-n-a-id/ts/sg; POST
     * batchexecute rpcids=Fbv4je (garturlreq) menjawab URL aslinya.
     * Judul yang tidak terindeks Naver (mis. 음성타임즈) hanya bisa
     * dibuka lewat jalur ini atau pencarian situs medianya.
     */
    private WebResourceResponse fetchGoogleUrlNative(
            String id, String ts, String sg) {
        if (id == null || ts == null || sg == null
                || !id.matches("[A-Za-z0-9_-]{20,300}")
                || !ts.matches("\\d{9,12}")
                || !sg.matches("[A-Za-z0-9_-]{10,100}")) {
            return textResponse(502, "Token Google News tidak sah");
        }
        HttpURLConnection conn = null;
        try {
            String inner = "[\"garturlreq\",[[\"X\",\"X\",[\"X\",\"X\"],null,null,"
                    + "1,1,\"US:en\",null,1,null,null,null,null,null,0,1],"
                    + "\"X\",\"X\",1,[1,1,1],1,1,null,0,0,null,0],\""
                    + id + "\"," + ts + ",\"" + sg + "\"]";
            String payload = "[[[\"Fbv4je\","
                    + jsonQuote(inner) + ",null,\"generic\"]]]";
            byte[] form = ("f.req=" + java.net.URLEncoder.encode(payload, "UTF-8"))
                    .getBytes(StandardCharsets.UTF_8);
            conn = (HttpURLConnection) new URL(
                    "https://news.google.com/_/DotsSplashUi/data/batchexecute"
                            + "?rpcids=Fbv4je").openConnection();
            conn.setConnectTimeout(6000);
            conn.setReadTimeout(10000);
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setRequestProperty("User-Agent",
                    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 "
                            + "(KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36");
            conn.setRequestProperty("Referer", "https://news.google.com/");
            conn.setRequestProperty("Content-Type",
                    "application/x-www-form-urlencoded;charset=UTF-8");
            conn.setFixedLengthStreamingMode(form.length);
            OutputStream out = conn.getOutputStream();
            out.write(form);
            out.close();
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                return textResponse(502, "Dekode Google menjawab HTTP " + code);
            }
            byte[] respBody = readBody(conn);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("Content-Length", String.valueOf(respBody.length));
            return new WebResourceResponse("text/plain", "UTF-8",
                    200, "OK", headers, new ByteArrayInputStream(respBody));
        } catch (Exception e) {
            return textResponse(502, "Gagal membuka tautan Google: "
                    + e.getClass().getSimpleName() + " " + e.getMessage());
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String jsonQuote(String value) {
        StringBuilder sb = new StringBuilder("\"");
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '"' || c == '\\') sb.append('\\').append(c);
            else if (c < 0x20) sb.append(String.format("\\u%04x", (int) c));
            else sb.append(c);
        }
        return sb.append('"').toString();
    }

    /** Bahasa Papago yang diizinkan lewat endpoint /papago. */
    static boolean isAllowedPapagoLang(String lang) {
        if (lang == null) return false;
        switch (lang) {
            case "ko": case "en": case "ja": case "zh-CN": case "zh-TW":
            case "vi": case "th": case "id": case "fr": case "es":
            case "ru": case "de": case "it":
                return true;
            default:
                return false;
        }
    }

    /**
     * Ambil berita secara native (tanpa CORS, tanpa kuota proksi publik):
     * RSS Google News atau HTML pencarian berita Naver.
     * Dipanggil dari thread latar WebView, jadi jaringan di sini aman.
     * Kegagalan dijawab 502 cepat agar JS lanjut ke proksi cadangan.
     */
    /** Baca badan respons tuntas (maks 3 MB), buka gzip bila perlu.
     *  Stream jaringan mentah tidak diserahkan ke WebView: koneksi bisa
     *  terputus di tengah dan fetch JS gagal tanpa alasan terbaca. */
    private byte[] readBody(HttpURLConnection conn) throws IOException {
        InputStream in = conn.getInputStream();
        String enc = conn.getContentEncoding();
        if (enc != null && enc.toLowerCase().contains("gzip")) {
            in = new GZIPInputStream(in);
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        try {
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                if (out.size() > 3 * 1024 * 1024) {
                    throw new IOException("respons terlalu besar");
                }
            }
        } catch (IOException e) {
            /* Server media lokal Korea sering memutus unduhan di
               tengah (Content-Length tidak terpenuhi) padahal isi
               artikel sudah terbaca di awal badan. Badan parsial
               tetap dipakai; kosong total baru dianggap gagal. */
            if (out.size() == 0) throw e;
        }
        try { in.close(); } catch (IOException ignored) {}
        return out.toByteArray();
    }

    private WebResourceResponse fetchNewsNative(String rawUrl) {
        if (!isAllowedProxyUrl(rawUrl)) return textResponse(502, "URL tidak diizinkan");
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(rawUrl).openConnection();
            conn.setConnectTimeout(6000);
            conn.setReadTimeout(9000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent",
                    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 "
                            + "(KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36");
            conn.setRequestProperty("Accept",
                    "application/rss+xml, application/xml, text/xml, text/html, */*");
            conn.setRequestProperty("Accept-Language", "ko-KR,ko;q=0.9,id;q=0.8");
            conn.setRequestProperty("Accept-Encoding", "gzip");
            conn.setRequestProperty("Referer", rawUrl.contains("naver.com")
                    ? "https://m.search.naver.com/" : "https://news.google.com/");
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                return textResponse(502, "Sumber menjawab HTTP " + code);
            }
            byte[] body = readBody(conn);
            if (body.length == 0) return textResponse(502, "Sumber menjawab kosong");
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("Content-Length", String.valueOf(body.length));
            String contentType = conn.getContentType();
            if (contentType == null || contentType.isEmpty()) {
                contentType = rawUrl.contains("naver.com")
                        ? "text/html" : "application/rss+xml";
            } else {
                int semi = contentType.indexOf(';');
                if (semi > 0) contentType = contentType.substring(0, semi).trim();
            }
            return new WebResourceResponse(contentType, "UTF-8",
                    200, "OK", headers, new ByteArrayInputStream(body));
        } catch (Exception e) {
            return textResponse(502, "Gagal mengambil berita: "
                    + e.getClass().getSimpleName() + " " + e.getMessage());
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /**
     * Terjemahan Papago (Naver) secara native, tanpa kunci: POST form
     * source/target/text/dict/useGlossary/honorific ke endpoint web
     * Papago, JSON translatedText diteruskan apa adanya ke JS.
     * Endpoint itu tidak mengirim header CORS (preflight 403, terbukti
     * dari sandbox), jadi browser web tidak bisa memanggilnya langsung;
     * di APK jalur native ini yang membuatnya jalan. Bahasa dibatasi
     * daftar putih dan teks maks 5.000 karakter.
     */
    private WebResourceResponse fetchPapagoNative(
            String source, String target, String text) {
        if (!isAllowedPapagoLang(source) || !isAllowedPapagoLang(target)
                || text == null || text.isEmpty() || text.length() > 5000) {
            return textResponse(502, "Permintaan Papago tidak diizinkan");
        }
        HttpURLConnection conn = null;
        try {
            String form = "source=" + java.net.URLEncoder.encode(source, "UTF-8")
                    + "&target=" + java.net.URLEncoder.encode(target, "UTF-8")
                    + "&text=" + java.net.URLEncoder.encode(text, "UTF-8")
                    + "&dict=false&useGlossary=false&honorific=false";
            byte[] body = form.getBytes(StandardCharsets.UTF_8);
            conn = (HttpURLConnection) new URL(
                    "https://papago.naver.com/api/text/translation").openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(10000);
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setRequestProperty("User-Agent",
                    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 "
                            + "(KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36");
            conn.setRequestProperty("Referer", "https://papago.naver.com/");
            conn.setRequestProperty("Origin", "https://papago.naver.com");
            conn.setRequestProperty("Accept-Language", "id");
            conn.setRequestProperty("Content-Type",
                    "application/x-www-form-urlencoded; charset=UTF-8");
            conn.setFixedLengthStreamingMode(body.length);
            OutputStream out = conn.getOutputStream();
            out.write(body);
            out.close();
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                return textResponse(502, "Papago menjawab HTTP " + code);
            }
            byte[] respBody = readBody(conn);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("Content-Length", String.valueOf(respBody.length));
            return new WebResourceResponse("application/json", "UTF-8",
                    200, "OK", headers, new ByteArrayInputStream(respBody));
        } catch (Exception e) {
            return textResponse(502, "Gagal mengambil Papago: "
                    + e.getClass().getSimpleName() + " " + e.getMessage());
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /**
     * Panduan izin sekali tampil (v4.3): menjelaskan izin yang benar
     * dipakai dan jalan membuka pengaturan baterai agar refresh widget
     * latar tidak dibunuh penghemat baterai. Tidak meminta izin lokasi
     * di sini — lokasi hanya diminta saat "Ikuti lokasiku" dipakai.
     */
    private void maybeShowPermissionGuide() {
        SharedPreferences prefs = getSharedPreferences(
                SaenghwalWidgetProvider.PREFS, Context.MODE_PRIVATE);
        if (prefs.getBoolean("panduan_izin_v43", false)) return;
        prefs.edit().putBoolean("panduan_izin_v43", true).apply();
        new AlertDialog.Builder(this)
                .setTitle("Widget & izin Teman Saenghwal")
                .setMessage("Cuaca di widget sekarang disegarkan otomatis "
                        + "di latar sekitar tiap 30 menit untuk wilayah "
                        + "aktifmu, juga sesudah HP menyala ulang.\n\n"
                        + "• Notifikasi hanya untuk cuaca buruk (hujan/salju "
                        + "lebat, badai petir), bukan promosi.\n"
                        + "• Lokasi hanya dipakai saat kamu menekan "
                        + "\"Ikuti lokasiku\".\n"
                        + "• Agar refresh latar tidak dibunuh penghemat "
                        + "baterai, izinkan Teman Saenghwal berjalan di "
                        + "latar di Pengaturan baterai.")
                .setPositiveButton("Izinkan notifikasi",
                        new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface d, int w) {
                                requestNotificationPermission();
                            }
                        })
                .setNeutralButton("Pengaturan baterai",
                        new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface d, int w) {
                                openBatterySettings();
                            }
                        })
                .setNegativeButton("Nanti", null)
                .show();
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT < 33) {
            toast("Notifikasi cuaca buruk sudah aktif di Android ini");
            return;
        }
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) {
            toast("Notifikasi cuaca buruk sudah diizinkan");
            return;
        }
        requestPermissions(new String[]{
                Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFICATIONS);
    }

    private void openBatterySettings() {
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null && pm.isIgnoringBatteryOptimizations(getPackageName())) {
            toast("Teman Saenghwal sudah bebas penghemat baterai");
            return;
        }
        try {
            startActivity(new Intent(
                    android.provider.Settings
                            .ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        } catch (Exception e) {
            try {
                startActivity(new Intent(
                        android.provider.Settings
                                .ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getPackageName())));
            } catch (Exception ignored) {
                toast("Buka Pengaturan > Baterai secara manual ya");
            }
        }
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                        == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
                        == PackageManager.PERMISSION_GRANTED;
    }

    private void enterFullscreen() {
        try {
            Window window = getWindow();
            window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
            if (Build.VERSION.SDK_INT >= 28) {
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.layoutInDisplayCutoutMode =
                        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                window.setAttributes(lp);
            }
            if (Build.VERSION.SDK_INT >= 30) {
                window.setDecorFitsSystemWindows(false);
                WindowInsetsController controller = window.getInsetsController();
                if (controller != null) {
                    controller.hide(WindowInsets.Type.statusBars()
                            | WindowInsets.Type.navigationBars());
                    controller.setSystemBarsBehavior(
                            WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                }
            }
            View decor = window.getDecorView();
            decor.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        } catch (Exception ignored) {}
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) enterFullscreen();
    }

    private boolean handleUrl(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        if (ASSET_HOST.equals(uri.getHost())
                || "data".equals(scheme) || "blob".equals(scheme)
                || "about".equals(scheme)) {
            return false; // aplikasi sendiri (origin appassets)
        }
        openExternal(uri.toString());
        return true;
    }

    /** Buka S.browser_fallback_url dari intent URL, seperti Chrome. */
    private boolean openBrowserFallback(Intent intent) {
        String fallback = null;
        try {
            if (intent != null) {
                fallback = intent.getStringExtra("browser_fallback_url");
            }
        } catch (Exception ignored) {}
        if (fallback != null && (fallback.startsWith("https://")
                || fallback.startsWith("http://"))) {
            try {
                Intent fb = new Intent(Intent.ACTION_VIEW, Uri.parse(fallback));
                fb.addCategory(Intent.CATEGORY_BROWSABLE);
                startActivity(fb);
                return true;
            } catch (Exception ignored) {}
        }
        return false;
    }

    private void openExternal(final String url) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Intent intent = null;
                try {
                    if (url.startsWith("intent:")) {
                        intent = Intent.parseUri(url, Intent.URI_INTENT_SCHEME);
                    } else {
                        intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    }
                    if (!Intent.ACTION_MAIN.equals(intent.getAction())) {
                        intent.addCategory(Intent.CATEGORY_BROWSABLE);
                    }
                    startActivity(intent);
                } catch (Exception e) {
                    if (!openBrowserFallback(intent)) {
                        toast("Tidak bisa membuka tautan: " + url);
                    }
                }
            }
        });
    }

    private void applyBarColors(boolean dark) {
        Window window = getWindow();
        int bg = Color.parseColor(dark ? "#0C1A2B" : "#F3EFE6");
        window.setStatusBarColor(bg);
        window.setNavigationBarColor(bg);
        View decor = window.getDecorView();
        int flags = decor.getSystemUiVisibility();
        if (dark) {
            flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        } else {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        decor.setSystemUiVisibility(flags);
        enterFullscreen();
        if (webView != null) webView.setBackgroundColor(bg);
    }

    private void toast(final String msg) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show();
            }
        });
    }

    /** Simpan berkas ekspor ke folder Download. */
    private void saveToDownloads(String name, String mime, byte[] bytes) {
        String safeName = name.replaceAll("[^A-Za-z0-9._-]", "_");
        if (safeName.isEmpty()) safeName = "teman-saenghwal-export";
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, mime);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                Uri uri = getContentResolver().insert(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IllegalStateException("MediaStore insert gagal");
                OutputStream out = getContentResolver().openOutputStream(uri);
                if (out == null) throw new IllegalStateException("OutputStream kosong");
                out.write(bytes);
                out.close();
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                getContentResolver().update(uri, values, null, null);
            } else {
                if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                        != PackageManager.PERMISSION_GRANTED) {
                    pendingFileName = safeName;
                    pendingMime = mime;
                    pendingBytes = bytes;
                    requestPermissions(
                            new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                            REQ_WRITE_STORAGE);
                    return;
                }
                File dir = Environment.getExternalStoragePublicDirectory(
                        Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) dir.mkdirs();
                File file = new File(dir, safeName);
                FileOutputStream out = new FileOutputStream(file);
                out.write(bytes);
                out.close();
            }
            toast("Tersimpan di folder Download: " + safeName);
        } catch (Exception e) {
            toast("Gagal menyimpan file: " + e.getMessage());
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions,
                                           int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_LOCATION && pendingGeoCallback != null) {
            boolean granted = hasLocationPermission();
            pendingGeoCallback.invoke(pendingGeoOrigin, granted, false);
            if (!granted) {
                toast("Izin lokasi ditolak; pakai wilayah manual saja");
            }
            pendingGeoOrigin = null;
            pendingGeoCallback = null;
        }
        if (requestCode == REQ_WRITE_STORAGE && pendingBytes != null) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                saveToDownloads(pendingFileName, pendingMime, pendingBytes);
            } else {
                toast("Izin penyimpanan ditolak; file tidak disimpan");
            }
            pendingFileName = null;
            pendingMime = null;
            pendingBytes = null;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                results = new Uri[]{data.getData()};
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(window.__androidBack && window.__androidBack()) ? 'handled' : 'exit'",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (value == null || !value.contains("handled")) {
                            finish();
                        }
                    }
                });
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    /** JavaScript bridge used by index.html when running inside the APK. */
    public class Bridge {
        @JavascriptInterface
        public void copyText(String text) {
            final String value = text == null ? "" : text;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    ClipboardManager cm = (ClipboardManager)
                            getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) {
                        cm.setPrimaryClip(ClipData.newPlainText("Teman Saenghwal", value));
                    }
                }
            });
        }

        @JavascriptInterface
        public void openExternal(String url) {
            if (url != null) MainActivity.this.openExternal(url);
        }

        @JavascriptInterface
        public void saveFile(String name, String mime, String base64) {
            try {
                byte[] bytes = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
                saveToDownloads(name == null ? "export" : name,
                        mime == null ? "application/octet-stream" : mime, bytes);
            } catch (Exception e) {
                toast("Gagal menyimpan file: " + e.getMessage());
            }
        }

        /** Data widget layar utama dari aplikasi (v4.3: + koordinat
         *  wilayah aktif untuk refresh cuaca latar). */
        @JavascriptInterface
        public void updateWidget(String region, String weather,
                                 String headline, double updatedAt,
                                 double lat, double lon) {
            SaenghwalWidgetProvider.saveAndUpdate(
                    MainActivity.this, region, weather, headline,
                    (long) updatedAt, lat, lon);
        }

        @JavascriptInterface
        public void setDarkMode(final boolean dark) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    applyBarColors(dark);
                }
            });
        }
    }
}
