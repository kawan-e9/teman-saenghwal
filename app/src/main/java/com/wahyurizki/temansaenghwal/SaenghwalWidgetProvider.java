package com.wahyurizki.temansaenghwal;

import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.widget.RemoteViews;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Widget layar utama Teman Saenghwal (v4.3).
 *
 * Aplikasi WebView meneruskan wilayah aktif, cuaca sekarang, judul
 * berita teratas, jam pembaruan, dan koordinat wilayah aktif lewat
 * jembatan native (Bridge.updateWidget) ke SharedPreferences setiap
 * berita/cuaca/wilayah berubah dan aplikasi dibuka.
 *
 * v4.3: cuaca widget kini juga disegarkan di latar oleh
 * WidgetRefreshJob (JobScheduler berkala 30 menit, hanya saat ada
 * jaringan) yang mengambil Open-Meteo untuk koordinat tersimpan itu.
 * Judul berita tetap dari terakhir aplikasi dibuka. Jadwal dipasang
 * saat widget ditambah, aplikasi dibuka, HP menyala ulang, dan
 * aplikasi diperbarui; dicabut saat widget terakhir dilepas.
 * Ketuk widget membuka aplikasi.
 */
public class SaenghwalWidgetProvider extends AppWidgetProvider {
    static final String PREFS = "teman_saenghwal_widget";
    static final String KEY_REGION = "region";
    static final String KEY_WEATHER = "weather";
    static final String KEY_HEADLINE = "headline";
    static final String KEY_UPDATED_AT = "updated_at";
    static final String KEY_LAT = "lat";
    static final String KEY_LON = "lon";
    static final String KEY_NOTIFIED = "notified_severe";
    private static final int JOB_ID = 4301;
    private static final long REFRESH_MS = 30L * 60L * 1000L;

    private static String clean(String value, int max) {
        if (value == null) return "";
        String out = value.trim();
        return out.length() > max ? out.substring(0, max) : out;
    }

    /** Simpan data dari aplikasi lalu perbarui semua widget terpasang. */
    static void saveAndUpdate(Context context, String region, String weather,
                              String headline, long updatedAt,
                              double lat, double lon) {
        SharedPreferences prefs =
                context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit()
                .putString(KEY_REGION, clean(region, 120))
                .putString(KEY_WEATHER, clean(weather, 160))
                .putString(KEY_HEADLINE, clean(headline, 300))
                .putLong(KEY_UPDATED_AT, Math.max(0L, updatedAt));
        if (lat >= -90.0 && lat <= 90.0 && lon >= -180.0 && lon <= 180.0) {
            editor.putString(KEY_LAT, String.valueOf(lat))
                    .putString(KEY_LON, String.valueOf(lon));
        } else {
            /* Koordinat belum sah: job latar diam, tidak menebak tempat. */
            editor.remove(KEY_LAT).remove(KEY_LON);
        }
        editor.apply();
        updateAll(context);
        scheduleRefresh(context);
    }

    /** Pasang/segarkan jadwal refresh cuaca widget di latar. */
    static void scheduleRefresh(Context context) {
        JobScheduler scheduler = (JobScheduler)
                context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (scheduler == null) return;
        JobInfo job = new JobInfo.Builder(JOB_ID,
                new ComponentName(context, WidgetRefreshJob.class))
                .setPeriodic(REFRESH_MS, 10L * 60L * 1000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build();
        scheduler.schedule(job);
    }

    @Override
    public void onEnabled(Context context) {
        scheduleRefresh(context);
    }

    @Override
    public void onDisabled(Context context) {
        JobScheduler scheduler = (JobScheduler)
                context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (scheduler != null) scheduler.cancel(JOB_ID);
    }

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(
                new ComponentName(context, SaenghwalWidgetProvider.class));
        for (int id : ids) {
            updateWidget(context, manager, id);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) {
            updateWidget(context, manager, id);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager,
                                          int appWidgetId, Bundle newOptions) {
        updateWidget(context, manager, appWidgetId);
    }

    private static void updateWidget(Context context, AppWidgetManager manager,
                                     int appWidgetId) {
        SharedPreferences prefs =
                context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String region = clean(prefs.getString(KEY_REGION, ""), 120);
        String weather = clean(prefs.getString(KEY_WEATHER, ""), 160);
        String headline = clean(prefs.getString(KEY_HEADLINE, ""), 300);
        long updatedAt = prefs.getLong(KEY_UPDATED_AT, 0L);
        boolean hasData = !region.isEmpty() || !weather.isEmpty()
                || !headline.isEmpty() || updatedAt > 0L;

        RemoteViews views = new RemoteViews(context.getPackageName(),
                R.layout.widget_saenghwal);
        if (!hasData) {
            /* Belum pernah ada data: petunjuk jujur, bukan berita palsu. */
            views.setTextViewText(R.id.widget_region, "Teman Saenghwal");
            views.setTextViewText(R.id.widget_weather,
                    "Cuaca wilayah aktif tampil di sini");
            views.setTextViewText(R.id.widget_headline,
                    "Buka aplikasi sekali agar berita dan cuaca sekitar "
                            + "wilayahmu tampil di widget ini.");
            views.setTextViewText(R.id.widget_updated, "Ketuk untuk membuka");
        } else {
            views.setTextViewText(R.id.widget_region,
                    region.isEmpty() ? "Teman Saenghwal" : region);
            views.setTextViewText(R.id.widget_weather,
                    weather.isEmpty() ? "Cuaca belum terambil" : weather);
            views.setTextViewText(R.id.widget_headline,
                    headline.isEmpty()
                            ? "Berita teratas belum terambil. Ketuk untuk membuka aplikasi."
                            : headline);
            views.setTextViewText(R.id.widget_updated, updatedAt > 0L
                    ? "Diperbarui " + new SimpleDateFormat(
                            "HH.mm · d MMM", new Locale("id", "ID"))
                            .format(new Date(updatedAt))
                    : "Ketuk untuk membuka");
        }

        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(
                context, appWidgetId, open,
                PendingIntent.FLAG_UPDATE_CURRENT
                        | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, pending);
        manager.updateAppWidget(appWidgetId, views);
    }
}
