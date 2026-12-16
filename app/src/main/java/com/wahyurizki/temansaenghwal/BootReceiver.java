package com.wahyurizki.temansaenghwal;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Sesudah HP menyala ulang atau aplikasi diperbarui: pasang lagi
 * jadwal refresh widget latar dan gambar ulang widget dari data
 * tersimpan, agar widget tidak basi menunggu aplikasi dibuka.
 * Inilah pemakai izin RECEIVE_BOOT_COMPLETED.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        SaenghwalWidgetProvider.scheduleRefresh(context);
        SaenghwalWidgetProvider.updateAll(context);
    }
}
