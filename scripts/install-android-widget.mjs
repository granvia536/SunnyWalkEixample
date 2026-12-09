import fs from 'node:fs';
import path from 'node:path';

const appDir = path.resolve('android/app');
const manifestPath = path.join(appDir, 'src/main/AndroidManifest.xml');
const javaDir = path.join(appDir, 'src/main/java/com/granvia536/sunnywalk');
const resDir = path.join(appDir, 'src/main/res');

if (!fs.existsSync(manifestPath)) {
  throw new Error('AndroidManifest.xml not found. Capacitor Android project was not generated.');
}

fs.mkdirSync(javaDir, { recursive: true });
fs.mkdirSync(path.join(resDir, 'layout'), { recursive: true });
fs.mkdirSync(path.join(resDir, 'xml'), { recursive: true });
fs.mkdirSync(path.join(resDir, 'drawable'), { recursive: true });

fs.writeFileSync(path.join(javaDir, 'SunnyWalkWidgetProvider.java'), `package com.granvia536.sunnywalk;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.widget.RemoteViews;
import java.util.Calendar;
import java.util.TimeZone;

public final class SunnyWalkWidgetProvider extends AppWidgetProvider {
    private static final double LAT = 41.3879;
    private static final double LON = 2.1600;
    private static final double STREET_BEARING = 45.1;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) updateOne(context, manager, id);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (Intent.ACTION_TIME_CHANGED.equals(intent.getAction())
                || Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction())
                || Intent.ACTION_DATE_CHANGED.equals(intent.getAction())) {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, SunnyWalkWidgetProvider.class));
            onUpdate(context, manager, ids);
        }
    }

    private static void updateOne(Context context, AppWidgetManager manager, int id) {
        Calendar now = Calendar.getInstance(TimeZone.getTimeZone("Europe/Madrid"));
        int hour = now.get(Calendar.HOUR_OF_DAY);
        int minute = now.get(Calendar.MINUTE);
        String time = String.format(java.util.Locale.getDefault(), "%02d:%02d", hour, minute);
        double[] sun = solarPosition(now);
        double altitude = sun[0];
        double azimuth = sun[1];
        double relative = Math.toRadians(azimuth - STREET_BEARING);
        double sideFactor = Math.abs(Math.sin(relative));
        double sunlitPercent = 0.0;
        String status;
        if (altitude <= 0.5) {
            status = "Sun below horizon";
        } else {
            double shadowDepth = (21.5 * sideFactor) / Math.max(Math.tan(Math.toRadians(altitude)), 0.01);
            sunlitPercent = Math.max(0.0, Math.min(100.0, ((20.0 - Math.min(20.0, shadowDepth)) / 20.0) * 100.0));
            if (sunlitPercent >= 48.0) status = "Good street-level sun";
            else if (sunlitPercent >= 18.0) status = "Some street-level sun";
            else status = "Mostly building shade";
        }

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.sunnywalk_widget);
        int titleColor;
        if (altitude <= 0.5) {
            titleColor = Color.rgb(148, 163, 184); // night: muted slate
        } else if (sunlitPercent >= 48.0) {
            titleColor = Color.rgb(251, 191, 36); // direct sun: gold
        } else if (sunlitPercent >= 18.0) {
            titleColor = Color.rgb(253, 186, 116); // partial sun: apricot
        } else {
            titleColor = Color.rgb(83, 107, 122); // building shade: blue-grey
        }
        views.setTextColor(R.id.widget_title, titleColor);
        views.setTextViewText(R.id.widget_time, time + " · Barcelona");
        views.setTextViewText(R.id.widget_status, status);
        views.setTextViewText(R.id.widget_percentage, altitude <= 0.5 ? "—" : Math.round(sunlitPercent) + "%");
        views.setTextViewText(R.id.widget_detail,
                altitude <= 0.5 ? "Sunset · Tap for full forecast"
                        : "Estimated street width in sun · Tap for full map");
        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pending = PendingIntent.getActivity(context, 0, launch,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            views.setOnClickPendingIntent(R.id.widget_root, pending);
        }
        manager.updateAppWidget(id, views);
    }

    // NOAA-style solar position for Barcelona. The widget shows a cross-section estimate;
    // the full app retains its detailed ray-traced corridor calculation.
    private static double[] solarPosition(Calendar local) {
        Calendar utc = (Calendar) local.clone();
        utc.setTimeZone(TimeZone.getTimeZone("UTC"));
        double jd = utc.getTimeInMillis() / 86400000.0 + 2440587.5;
        double jc = (jd - 2451545.0) / 36525.0;
        double gml = normalize(280.46646 + jc * (36000.76983 + jc * 0.0003032));
        double gma = 357.52911 + jc * (35999.05029 - 0.0001537 * jc);
        double ecc = 0.016708634 - jc * (0.000042037 + 0.0000001267 * jc);
        double c = Math.sin(rad(gma)) * (1.914602 - jc * (0.004817 + 0.000014 * jc))
                + Math.sin(rad(2 * gma)) * (0.019993 - 0.000101 * jc)
                + Math.sin(rad(3 * gma)) * 0.000289;
        double trueLong = gml + c;
        double appLong = trueLong - 0.00569 - 0.00478 * Math.sin(rad(125.04 - 1934.136 * jc));
        double meanObliq = 23 + (26 + (21.448 - jc * (46.815 + jc * (0.00059 - jc * 0.001813))) / 60) / 60;
        double obliq = meanObliq + 0.00256 * Math.cos(rad(125.04 - 1934.136 * jc));
        double decl = Math.asin(Math.sin(rad(obliq)) * Math.sin(rad(appLong)));
        double y = Math.pow(Math.tan(rad(obliq / 2)), 2);
        double eq = 4 * deg(y * Math.sin(2 * rad(gml)) - 2 * ecc * Math.sin(rad(gma))
                + 4 * ecc * y * Math.sin(rad(gma)) * Math.cos(2 * rad(gml))
                - 0.5 * y * y * Math.sin(4 * rad(gml))
                - 1.25 * ecc * ecc * Math.sin(2 * rad(gma)));
        int utcMinutes = utc.get(Calendar.HOUR_OF_DAY) * 60 + utc.get(Calendar.MINUTE);
        double solarTime = modulo(utcMinutes + eq + 4 * LON, 1440);
        double hourAngle = solarTime / 4 - 180;
        double lat = rad(LAT);
        double ha = rad(hourAngle);
        double cosZenith = clamp(Math.sin(lat) * Math.sin(decl)
                + Math.cos(lat) * Math.cos(decl) * Math.cos(ha), -1, 1);
        double zenith = Math.acos(cosZenith);
        double altitude = 90 - deg(zenith);
        double sinZenith = Math.sin(zenith);
        double azimuth = 180;
        if (sinZenith > 1e-6) {
            double cosAz = clamp((Math.sin(lat) * cosZenith - Math.sin(decl))
                    / (Math.cos(lat) * sinZenith), -1, 1);
            double base = deg(Math.acos(cosAz));
            azimuth = hourAngle > 0 ? modulo(base + 180, 360) : modulo(540 - base, 360);
        }
        return new double[] { altitude, azimuth };
    }

    private static double rad(double value) { return Math.toRadians(value); }
    private static double deg(double value) { return Math.toDegrees(value); }
    private static double normalize(double value) { return modulo(value, 360); }
    private static double modulo(double value, double divisor) { return ((value % divisor) + divisor) % divisor; }
    private static double clamp(double value, double min, double max) { return Math.max(min, Math.min(max, value)); }
}
`, 'utf8');

fs.writeFileSync(path.join(resDir, 'layout/sunnywalk_widget.xml'), `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="16dp"
    android:background="@drawable/sunnywalk_widget_background">

    <TextView
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:id="@+id/widget_title"
        android:text="SUNNYWALK · BARCELONA"
        android:textColor="#FBBF24"
        android:textSize="11sp"
        android:textStyle="bold"
        android:letterSpacing="0.08" />

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="horizontal"
        android:gravity="center_vertical"
        android:layout_marginTop="6dp">

        <TextView
            android:id="@+id/widget_percentage"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="—"
            android:textColor="#FFFFFF"
            android:textSize="32sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/widget_status"
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:layout_marginStart="12dp"
            android:text="Checking sunlight"
            android:textColor="#FFFFFF"
            android:textSize="15sp"
            android:textStyle="bold" />
    </LinearLayout>

    <TextView
        android:id="@+id/widget_time"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="4dp"
        android:text="--:-- · Barcelona"
        android:textColor="#CBD5E1"
        android:textSize="12sp" />

    <TextView
        android:id="@+id/widget_detail"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="3dp"
        android:text="Tap for full street map"
        android:textColor="#94A3B8"
        android:textSize="10sp" />
</LinearLayout>
`, 'utf8');

fs.writeFileSync(path.join(resDir, 'drawable/sunnywalk_widget_background.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android">
    <solid android:color="#172033" />
    <corners android:radius="18dp" />
</shape>
`, 'utf8');

fs.writeFileSync(path.join(resDir, 'xml/sunnywalk_widget_info.xml'), `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp"
    android:minHeight="120dp"
    android:initialLayout="@layout/sunnywalk_widget"
    android:updatePeriodMillis="1800000"
    android:resizeMode="horizontal|vertical"
    android:widgetCategory="home_screen"
    android:description="@string/sunnywalk_widget_description" />
`, 'utf8');

const stringsPath = path.join(resDir, 'values/strings.xml');
if (!fs.existsSync(stringsPath)) {
  throw new Error('Android values/strings.xml not found.');
}
let strings = fs.readFileSync(stringsPath, 'utf8');
if (!strings.includes('name="sunnywalk_widget_description"')) {
  strings = strings.replace('</resources>', '    <string name="sunnywalk_widget_description">Barcelona street sunlight at a glance</string>\n</resources>');
  fs.writeFileSync(stringsPath, strings, 'utf8');
}

let manifest = fs.readFileSync(manifestPath, 'utf8');
if (!manifest.includes('SunnyWalkWidgetProvider')) {
  const receiver = `
        <receiver
            android:name="com.granvia536.sunnywalk.SunnyWalkWidgetProvider"
            android:exported="true"
            android:label="SunnyWalk Sunlight">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
                <action android:name="android.intent.action.DATE_CHANGED" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/sunnywalk_widget_info" />
        </receiver>
`;
  manifest = manifest.replace('</application>', receiver + '\n    </application>');
  if (!manifest.includes('SunnyWalkWidgetProvider')) {
    throw new Error('Could not register SunnyWalk widget in AndroidManifest.xml.');
  }
  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

console.log('Native SunnyWalk home-screen widget installed into generated Android project.');
