package com.wahyurizki.temansaenghwal;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Refresh widget di latar (v4.3), dijadwalkan JobScheduler berkala
 * 30 menit oleh SaenghwalWidgetProvider.scheduleRefresh.
 *
 * Yang benar-benar dilakukan job ini: mengambil cuaca sekarang dari
 * Open-Meteo (sumber yang sama dengan aplikasi) untuk koordinat
 * wilayah aktif terakhir yang diteruskan aplikasi, lalu memperbarui
 * baris cuaca + jam pembaruan widget. Judul berita TIDAK diambil di
 * latar (jalur beritanya kompleks: banyak wilayah, terjemahan), jadi
 * judul tetap dari terakhir aplikasi dibuka — widget tidak mengarang.
 * Tanpa koordinat tersimpan job diam saja.
 *
 * Notifikasi hanya untuk cuaca buruk yang benar terdeteksi fetch ini
 * (hujan/salju lebat, badai petir), sekali per kode per hari, dan
 * hanya bila izin POST_NOTIFICATIONS diberikan (Android 13+).
 */
public class WidgetRefreshJob extends JobService {
    private volatile Thread worker;
    private volatile boolean stopped;

    @Override
    public boolean onStartJob(final JobParameters params) {
        stopped = false;
        worker = new Thread(new Runnable() {
            @Override
            public void run() {
                boolean retry = false;
                try {
                    retry = refresh();
                } catch (Exception ignored) {
                    retry = true;
                }
                if (!stopped) {
                    jobFinished(params, retry);
                }
            }
        }, "widget-refresh");
        worker.start();
        return true; /* kerja async di thread sendiri */
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        stopped = true;
        Thread t = worker;
        if (t != null) t.interrupt();
        return true; /* coba lagi nanti bila dihentikan sistem */
    }

    /** @return true bila layak dicoba ulang (jaringan gagal). */
    private boolean refresh() throws Exception {
        SharedPreferences prefs = getSharedPreferences(
                SaenghwalWidgetProvider.PREFS, Context.MODE_PRIVATE);
        String lat = prefs.getString(SaenghwalWidgetProvider.KEY_LAT, "");
        String lon = prefs.getString(SaenghwalWidgetProvider.KEY_LON, "");
        if (lat.isEmpty() || lon.isEmpty()) return false;

        String url = "https://api.open-meteo.com/v1/forecast?latitude=" + lat
                + "&longitude=" + lon
                + "&current=temperature_2m,apparent_temperature,weather_code"
                + "&timezone=auto&forecast_days=1";
        HttpURLConnection conn =
                (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(10000);
        conn.setRequestProperty("User-Agent", "TemanSaenghwalApp/4.3");
        try {
            if (conn.getResponseCode() != 200) return true;
            StringBuilder body = new StringBuilder();
            InputStream in = conn.getInputStream();
            BufferedReader reader = new BufferedReader(
                    new InputStreamReader(in, StandardCharsets.UTF_8));
            String line;
            while ((line = reader.readLine()) != null) body.append(line);
            reader.close();

            JSONObject current =
                    new JSONObject(body.toString()).optJSONObject("current");
            if (current == null) return true;
            double temp = current.optDouble("temperature_2m", Double.NaN);
            double feels = current.optDouble("apparent_temperature", Double.NaN);
            int code = current.optInt("weather_code", -1);
            if (Double.isNaN(temp) || code < 0) return true;

            String weather = Math.round(temp) + "°C · " + wmoLabel(code)
                    + (Double.isNaN(feels)
                            ? "" : " · terasa " + Math.round(feels) + "°C");

            /* Wilayah bisa berganti selagi fetch berjalan: jangan timpa
               data wilayah baru dengan cuaca wilayah lama. */
            SharedPreferences now = getSharedPreferences(
                    SaenghwalWidgetProvider.PREFS, Context.MODE_PRIVATE);
            if (!lat.equals(now.getString(SaenghwalWidgetProvider.KEY_LAT, ""))
                    || !lon.equals(now.getString(
                            SaenghwalWidgetProvider.KEY_LON, ""))) {
                return false;
            }
            now.edit()
                    .putString(SaenghwalWidgetProvider.KEY_WEATHER, weather)
                    .putLong(SaenghwalWidgetProvider.KEY_UPDATED_AT,
                            System.currentTimeMillis())
                    .apply();
            SaenghwalWidgetProvider.updateAll(this);
            maybeNotifySevere(now, code, weather);
            return false;
        } finally {
            conn.disconnect();
        }
    }

    private void maybeNotifySevere(SharedPreferences prefs, int code,
                                   String weather) {
        boolean severe = code == 65 || code == 67 || code == 75
                || code == 82 || code == 86
                || code == 95 || code == 96 || code == 99;
        if (!severe) {
            prefs.edit().remove(SaenghwalWidgetProvider.KEY_NOTIFIED).apply();
            return;
        }
        String today = new SimpleDateFormat("yyyyMMdd", Locale.US)
                .format(new Date());
        String marker = code + "|" + today;
        if (marker.equals(prefs.getString(
                SaenghwalWidgetProvider.KEY_NOTIFIED, ""))) {
            return; /* sudah dinotifikasi hari ini untuk kode ini */
        }
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                        != PackageManager.PERMISSION_GRANTED) {
            return; /* tanpa izin: diam, jangan tandai agar bisa menyusul */
        }
        NotificationManager manager = (NotificationManager)
                getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        manager.createNotificationChannel(new NotificationChannel(
                "cuaca_buruk", "Peringatan cuaca buruk",
                NotificationManager.IMPORTANCE_DEFAULT));
        String region = prefs.getString(SaenghwalWidgetProvider.KEY_REGION, "");
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(
                this, 4301, open,
                PendingIntent.FLAG_UPDATE_CURRENT
                        | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(this, "cuaca_buruk")
                .setSmallIcon(R.drawable.ic_stat_weather)
                .setContentTitle("Cuaca buruk"
                        + (region.isEmpty() ? "" : " di " + region))
                .setContentText(weather + " — hati-hati di jalan.")
                .setContentIntent(pending)
                .setAutoCancel(true)
                .build();
        manager.notify(4301, notification);
        prefs.edit().putString(SaenghwalWidgetProvider.KEY_NOTIFIED, marker)
                .apply();
    }

    /** Label WMO sama persis dengan peta WMO di app.js. */
    static String wmoLabel(int code) {
        switch (code) {
            case 0: return "cerah";
            case 1: return "sebagian cerah";
            case 2: return "berawan sebagian";
            case 3: return "berawan";
            case 45: return "berkabut";
            case 48: return "kabut membeku";
            case 51: return "gerimis ringan";
            case 53: return "gerimis";
            case 55: return "gerimis lebat";
            case 61: return "hujan ringan";
            case 63: return "hujan";
            case 65: return "hujan lebat";
            case 66: return "hujan membeku";
            case 67: return "hujan membeku lebat";
            case 71: return "salju ringan";
            case 73: return "salju";
            case 75: return "salju lebat";
            case 77: return "butiran salju";
            case 80: return "hujan sesaat ringan";
            case 81: return "hujan sesaat";
            case 82: return "hujan sesaat lebat";
            case 85: return "salju sesaat";
            case 86: return "salju sesaat lebat";
            case 95: return "badai petir";
            case 96: return "badai petir beres";
            case 99: return "badai petir beres lebat";
            default: return "cuaca tidak dikenal";
        }
    }
}
