package com.zhouyueji.expense;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import java.util.Calendar;

public class SavingsReminderReceiver extends BroadcastReceiver {
    public static final String PREFS_NAME = "ZhouYueJiSavingsReminder";
    public static final String CHANNEL_ID = "savings_reminder_channel";
    public static final String ACTION_REMINDER = "com.zhouyueji.expense.ACTION_SAVINGS_REMINDER";
    public static final int ALARM_REQ_CODE = 8801;
    public static final int NOTIF_ID = 8802;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean enabled = prefs.getBoolean("enabled", false);

        if (Intent.ACTION_BOOT_COMPLETED.equals(action)) {
            if (enabled) {
                scheduleNextAlarm(context);
            }
            return;
        }

        if (ACTION_REMINDER.equals(action)) {
            if (enabled) {
                String title = prefs.getString("title", "周月记 · 存钱提醒");
                String body = prefs.getString("body", "今天是约定的存钱日，记得先把存款目标转入小金库哦！");
                showNotification(context, title, body);
                scheduleNextAlarm(context);
            }
        }
    }

    public static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "存钱目标定时提醒",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("按设定的每月或每周时间提醒完成存款目标");
            channel.enableVibration(true);
            nm.createNotificationChannel(channel);
        }
    }

    public static void showNotification(Context context, String title, String body) {
        try {
            ensureChannel(context);
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            Intent openIntent = new Intent(context, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent contentPi = PendingIntent.getActivity(context, 0, openIntent, flags);

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(contentPi);

            nm.notify(NOTIF_ID, builder.build());
        } catch (Exception ignored) {}
    }

    public static long scheduleNextAlarm(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean enabled = prefs.getBoolean("enabled", false);
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return 0L;

        Intent alarmIntent = new Intent(context, SavingsReminderReceiver.class);
        alarmIntent.setAction(ACTION_REMINDER);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getBroadcast(context, ALARM_REQ_CODE, alarmIntent, flags);

        if (!enabled) {
            am.cancel(pi);
            return 0L;
        }

        String mode = prefs.getString("mode", "monthly"); // "monthly" or "weekly"
        int dayOfMonth = prefs.getInt("dayOfMonth", 1); // 1..31
        int dayOfWeek = prefs.getInt("dayOfWeek", 7);   // 1=Mon .. 7=Sun
        int hour = prefs.getInt("hour", 10);
        int minute = prefs.getInt("minute", 0);

        long now = System.currentTimeMillis();
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);

        if ("weekly".equals(mode)) {
            // Map 1=Mon..7=Sun to Calendar.MONDAY..Calendar.SUNDAY
            int targetCalDow = (dayOfWeek == 7) ? Calendar.SUNDAY : (dayOfWeek + 1);
            cal.set(Calendar.HOUR_OF_DAY, hour);
            cal.set(Calendar.MINUTE, minute);
            int guard = 0;
            while ((cal.get(Calendar.DAY_OF_WEEK) != targetCalDow || cal.getTimeInMillis() <= now + 3000) && guard < 14) {
                cal.add(Calendar.DAY_OF_YEAR, 1);
                guard++;
            }
        } else {
            // Monthly mode
            cal.set(Calendar.HOUR_OF_DAY, hour);
            cal.set(Calendar.MINUTE, minute);
            int maxDayThisMonth = cal.getActualMaximum(Calendar.DAY_OF_MONTH);
            cal.set(Calendar.DAY_OF_MONTH, Math.min(dayOfMonth, maxDayThisMonth));
            if (cal.getTimeInMillis() <= now + 3000) {
                cal.set(Calendar.DAY_OF_MONTH, 1);
                cal.add(Calendar.MONTH, 1);
                int maxDayNext = cal.getActualMaximum(Calendar.DAY_OF_MONTH);
                cal.set(Calendar.DAY_OF_MONTH, Math.min(dayOfMonth, maxDayNext));
            }
        }

        long triggerAt = cal.getTimeInMillis();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
        } else {
            am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
        }
        return triggerAt;
    }
}
