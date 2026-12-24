package com.zhouyueji.expense;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private volatile boolean isDownloading = false;
    private File pendingInstallFile = null;
    private static final int REQ_NOTIF_PERM = 9901;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, windowInsets) -> {
                Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime()
                );
                v.setPadding(insets.left, insets.top, insets.right, insets.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new NativeUpdaterBridge(), "ZhouYueJiNative");
        }

        SavingsReminderReceiver.ensureChannel(this);

        // Intercept system back button / edge-swipe back gesture and delegate to React layer stack
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    moveTaskToBack(true);
                    return;
                }
                WebView wv = getBridge().getWebView();
                wv.evaluateJavascript(
                    "(function(){ return (window.__handleAndroidBack ? window.__handleAndroidBack() : 'exit'); })()",
                    result -> {
                        if (result == null || "\"exit\"".equals(result) || "null".equals(result)) {
                            moveTaskToBack(true);
                        }
                    }
                );
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        if (pendingInstallFile != null && pendingInstallFile.exists() && canInstallUnknownApps()) {
            File target = pendingInstallFile;
            pendingInstallFile = null;
            launchPackageInstaller(target);
        }
    }

    private void ensureNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                    this,
                    new String[] { Manifest.permission.POST_NOTIFICATIONS },
                    REQ_NOTIF_PERM
                );
            }
        }
    }

    private int dp(int val) {
        return (int) TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            val,
            getResources().getDisplayMetrics()
        );
    }

    private int getSystemStatusBarHeight() {
        int result = dp(36); // Safe minimum fallback for punch-hole status bars
        int resourceId = getResources().getIdentifier("status_bar_height", "dimen", "android");
        if (resourceId > 0) {
            int dim = getResources().getDimensionPixelSize(resourceId);
            if (dim > result) result = dim;
        }
        return result;
    }

    private int getSystemNavBarHeight() {
        int resourceId = getResources().getIdentifier("navigation_bar_height", "dimen", "android");
        if (resourceId > 0) {
            return getResources().getDimensionPixelSize(resourceId);
        }
        return dp(16);
    }

    private GradientDrawable makePillBg(String hexColor, int radiusDp) {
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(Color.parseColor(hexColor));
        gd.setCornerRadius(dp(radiusDp));
        return gd;
    }

    /**
     * JavaScript snippet injected into SCU Ruijie SAM+ WebView (traverses main document + all frames/iframes)
     * to scrape "我的套餐" / account balance / used hours / used traffic / package details.
     */
    private static final String SCU_SCRAPE_JS =
        "(function() {" +
        "  function collectText(win, depth) {" +
        "    if (!win || depth > 4) return '';" +
        "    var txt = '';" +
        "    try {" +
        "      if (win.document && win.document.body) {" +
        "        txt += '\\n' + (win.document.body.innerText || win.document.body.textContent || '');" +
        "      }" +
        "    } catch(e) {}" +
        "    try {" +
        "      var frames = win.frames;" +
        "      for (var i = 0; i < frames.length; i++) {" +
        "        txt += '\\n' + collectText(frames[i], depth + 1);" +
        "      }" +
        "    } catch(e) {}" +
        "    return txt;" +
        "  }" +
        "  var all = collectText(window, 0).replace(/\\u00a0/g, ' ');" +
        "  var res = { rawPreview: all.trim().slice(0, 600), balance: null, usedHours: null, leftHours: null, usedFlowMB: null };" +
        "  var balM = all.match(/(?:账户余额|现金余额|可用余额|当前余额|余额)[\\s:：]*([0-9]+(?:\\.[0-9]+)?)/);" +
        "  if (balM) res.balance = parseFloat(balM[1]);" +
        "  var usedHM = all.match(/(?:已用时长|使用时长|累计时长|本月时长|在线时长)[\\s:：]*([0-9]+(?:\\.[0-9]+)?)\\s*(小时|时|分钟|分)?/);" +
        "  if (usedHM) {" +
        "    var v = parseFloat(usedHM[1]);" +
        "    var u = usedHM[2] || '小时';" +
        "    res.usedHours = (u.indexOf('分') >= 0) ? Math.round((v / 60) * 100) / 100 : v;" +
        "  } else {" +
        "    var hmCombo = all.match(/(?:已用时长|使用时长|累计时长|本月时长)[\\s:：]*([0-9]+)\\s*(?:小时|时)\\s*([0-9]+)\\s*(?:分钟|分)/);" +
        "    if (hmCombo) res.usedHours = Math.round((parseInt(hmCombo[1],10) + parseInt(hmCombo[2],10)/60)*100)/100;" +
        "  }" +
        "  var leftHM = all.match(/(?:剩余时长|可用时长|免费剩余)[\\s:：]*([0-9]+(?:\\.[0-9]+)?)\\s*(小时|时|分钟|分)?/);" +
        "  if (leftHM) {" +
        "    var lv = parseFloat(leftHM[1]);" +
        "    var lu = leftHM[2] || '小时';" +
        "    res.leftHours = (lu.indexOf('分') >= 0) ? Math.round((lv / 60) * 100) / 100 : lv;" +
        "  }" +
        "  var flowM = all.match(/(?:已用流量|使用流量|本月流量)[\\s:：]*([0-9]+(?:\\.[0-9]+)?)\\s*(GB|G|MB|M)/i);" +
        "  if (flowM) {" +
        "    var fv = parseFloat(flowM[1]);" +
        "    var fu = flowM[2].toUpperCase();" +
        "    res.usedFlowMB = (fu.indexOf('G') >= 0) ? Math.round(fv * 1024 * 100) / 100 : fv;" +
        "  }" +
        "  return res;" +
        "})();";

    @SuppressLint("SetJavaScriptEnabled")
    private void showEmbeddedPortalDialog(String targetUrl, String titleText) {
        Dialog dialog = new Dialog(this, android.R.style.Theme_DeviceDefault_Light_NoActionBar);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);
        root.setLayoutParams(new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        int initialTopInset = getSystemStatusBarHeight() + dp(6);
        int initialBottomInset = getSystemNavBarHeight();

        // Top Bar (Explicitly padded BELOW Android status bar so battery/5G icons NEVER cover buttons!)
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setBackgroundColor(Color.parseColor("#5B6EE1"));
        header.setPadding(dp(14), initialTopInset, dp(14), dp(10));

        TextView titleView = new TextView(this);
        titleView.setText(titleText != null && !titleText.isEmpty() ? titleText : "川大校园网查账");
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        titleView.setTypeface(null, Typeface.BOLD);
        titleView.setSingleLine(true);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        titleLp.setMarginEnd(dp(8));
        header.addView(titleView, titleLp);

        TextView browserBtn = new TextView(this);
        browserBtn.setText("浏览器打开");
        browserBtn.setTextColor(Color.WHITE);
        browserBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        browserBtn.setBackground(makePillBg("#7686EB", 10));
        browserBtn.setPadding(dp(10), dp(6), dp(10), dp(6));
        LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        bLp.setMarginEnd(dp(8));
        browserBtn.setOnClickListener(v -> {
            try {
                Intent ext = new Intent(Intent.ACTION_VIEW, Uri.parse(targetUrl));
                startActivity(ext);
            } catch (Exception ignored) {}
        });
        header.addView(browserBtn, bLp);

        TextView closeBtn = new TextView(this);
        closeBtn.setText("关闭返回 ✕");
        closeBtn.setTextColor(Color.parseColor("#5B6EE1"));
        closeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        closeBtn.setTypeface(null, Typeface.BOLD);
        closeBtn.setBackground(makePillBg("#FFFFFF", 10));
        closeBtn.setPadding(dp(12), dp(6), dp(12), dp(6));
        closeBtn.setOnClickListener(v -> dialog.dismiss());
        header.addView(closeBtn);

        root.addView(header, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        ProgressBar progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        root.addView(progressBar, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            dp(3)
        ));

        WebView portalWv = new WebView(this);
        WebSettings ws = portalWv.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setSupportZoom(true);
        ws.setBuiltInZoomControls(true);
        ws.setDisplayZoomControls(false);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            CookieManager.getInstance().setAcceptThirdPartyCookies(portalWv, true);
        }
        CookieManager.getInstance().setAcceptCookie(true);

        portalWv.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progressBar.setProgress(newProgress);
                progressBar.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
            }
        });

        portalWv.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                if (error != null && error.getUrl() != null && error.getUrl().contains("scu.edu.cn")) {
                    handler.proceed();
                } else {
                    super.onReceivedSslError(view, handler, error);
                }
            }
        });

        root.addView(portalWv, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0,
            1f
        ));

        // Bottom Scraper Action Bar (1-tap scrape "我的套餐" data & return to app!)
        LinearLayout bottomBar = new LinearLayout(this);
        bottomBar.setOrientation(LinearLayout.VERTICAL);
        bottomBar.setBackgroundColor(Color.parseColor("#F6F7FB"));
        bottomBar.setPadding(dp(14), dp(10), dp(14), dp(10) + initialBottomInset);

        TextView hintTv = new TextView(this);
        hintTv.setText("提示：登录后点击页面上的「我的套餐」，再点下方按钮即可自动提取时长与余额");
        hintTv.setTextColor(Color.parseColor("#647087"));
        hintTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        hintTv.setPadding(0, 0, 0, dp(6));
        bottomBar.addView(hintTv);

        TextView scrapeBtn = new TextView(this);
        scrapeBtn.setText("⚡ 一键抓取当前页「我的套餐」时长与余额并带回");
        scrapeBtn.setTextColor(Color.WHITE);
        scrapeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        scrapeBtn.setTypeface(null, Typeface.BOLD);
        scrapeBtn.setGravity(Gravity.CENTER);
        scrapeBtn.setBackground(makePillBg("#10B981", 14));
        scrapeBtn.setPadding(dp(14), dp(11), dp(14), dp(11));
        scrapeBtn.setOnClickListener(v -> {
            portalWv.evaluateJavascript(SCU_SCRAPE_JS, rawJson -> {
                try {
                    if (rawJson == null || "null".equals(rawJson)) {
                        Toast.makeText(MainActivity.this, "当前页面尚未加载完成，请先点进「我的套餐」", Toast.LENGTH_SHORT).show();
                        return;
                    }
                    JSONObject obj = new JSONObject(rawJson);
                    boolean hasData = !obj.isNull("usedHours") || !obj.isNull("balance") || !obj.isNull("leftHours") || !obj.isNull("usedFlowMB");
                    if (!hasData) {
                        Toast.makeText(MainActivity.this, "未在当前画面检测到时长或余额数字，请先点击页面中的「我的套餐」图标", Toast.LENGTH_LONG).show();
                        return;
                    }
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        String cb = "window.__onCampusPortalScraped && window.__onCampusPortalScraped(" + obj.toString() + ");";
                        getBridge().getWebView().evaluateJavascript(cb, null);
                    }
                    Toast.makeText(MainActivity.this, "抓取成功！已自动带回账单结算页", Toast.LENGTH_SHORT).show();
                    dialog.dismiss();
                } catch (Exception ex) {
                    Toast.makeText(MainActivity.this, "解析页面数据失败，请确认已进入我的套餐页", Toast.LENGTH_SHORT).show();
                }
            });
        });
        bottomBar.addView(scrapeBtn, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        root.addView(bottomBar, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        dialog.setContentView(root);
        Window dlgWin = dialog.getWindow();
        if (dlgWin != null) {
            dlgWin.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
            dlgWin.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            dlgWin.setStatusBarColor(Color.parseColor("#5B6EE1"));
            WindowCompat.setDecorFitsSystemWindows(dlgWin, false);
            dlgWin.setLayout(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            );
            ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
                Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
                int topPad = Math.max(bars.top, getSystemStatusBarHeight()) + dp(6);
                int botPad = Math.max(bars.bottom, dp(10));
                header.setPadding(dp(14), topPad, dp(14), dp(10));
                bottomBar.setPadding(dp(14), dp(10), dp(14), dp(10) + botPad);
                return WindowInsetsCompat.CONSUMED;
            });
        }

        dialog.setOnKeyListener((d, keyCode, event) -> {
            if (keyCode == android.view.KeyEvent.KEYCODE_BACK && event.getAction() == android.view.KeyEvent.ACTION_UP) {
                if (portalWv.canGoBack()) {
                    portalWv.goBack();
                } else {
                    dialog.dismiss();
                }
                return true;
            }
            return false;
        });

        dialog.setOnDismissListener(d -> {
            try {
                CookieManager.getInstance().flush();
                portalWv.destroy();
            } catch (Exception ignored) {}
        });

        dialog.show();
        portalWv.loadUrl(targetUrl);
    }

    private boolean canInstallUnknownApps() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) deleteRecursive(c);
            }
        }
        f.delete();
    }

    private void launchPackageInstaller(File apkFile) {
        try {
            if (!canInstallUnknownApps()) {
                pendingInstallFile = apkFile;
                emitUpdateEvent("permission_required", 100, apkFile.length(), apkFile.length(), "请开启「允许安装此来源应用」开关，返回即可自动覆盖升级");
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Intent permIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())
                    );
                    permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(permIntent);
                }
                return;
            }

            Uri apkUri = FileProvider.getUriForFile(
                this,
                getPackageName() + ".fileprovider",
                apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(installIntent);
            emitUpdateEvent("installer_launched", 100, apkFile.length(), apkFile.length(), "已调起系统安装器，请点击覆盖安装（账单数据完整保留）");
        } catch (Exception e) {
            emitUpdateEvent("error", 0, 0, 0, "调起系统安装器失败: " + e.getMessage());
        }
    }

    private void emitUpdateEvent(String state, int percent, long downloaded, long total, String message) {
        runOnUiThread(() -> {
            try {
                if (getBridge() == null || getBridge().getWebView() == null) return;
                WebView wv = getBridge().getWebView();
                JSONObject payload = new JSONObject();
                payload.put("state", state);
                payload.put("percent", percent);
                payload.put("downloaded", downloaded);
                payload.put("total", total);
                payload.put("message", message);
                String js = "window.__onZhouYueJiUpdate && window.__onZhouYueJiUpdate(" + payload.toString() + ");";
                wv.evaluateJavascript(js, null);
            } catch (Exception ignored) {}
        });
    }

    private HttpURLConnection openWithRedirects(String startUrl) throws Exception {
        String currentUrl = startUrl;
        for (int hop = 0; hop < 8; hop++) {
            URL url = new URL(currentUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(9000);
            conn.setReadTimeout(20000);
            conn.setRequestProperty("User-Agent", "ZhouYueJi-Android-OTA/1.5");
            conn.setRequestProperty("Accept", "application/octet-stream,*/*");
            conn.connect();

            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new Exception("Redirect missing Location header");
                }
                URL next = new URL(url, location);
                currentUrl = next.toString();
                continue;
            }
            if (code >= 200 && code < 300) {
                return conn;
            }
            conn.disconnect();
            throw new Exception("HTTP " + code);
        }
        throw new Exception("Too many redirects");
    }

    public class NativeUpdaterBridge {
        @JavascriptInterface
        public String getVersionName() {
            try {
                PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
                return pInfo.versionName != null ? pInfo.versionName : "1.5.0";
            } catch (Exception e) {
                return "1.5.0";
            }
        }

        @JavascriptInterface
        public int getNativeVersionCode() {
            try {
                PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
                return (int) PackageInfoCompat.getLongVersionCode(pInfo);
            } catch (Exception e) {
                return 6;
            }
        }

        /**
         * Native keyboard tap haptic feedback strictly obeying Android system haptics toggle & intensity
         */
        @JavascriptInterface
        public void keyTapHaptic() {
            runOnUiThread(() -> {
                try {
                    View target = (getBridge() != null && getBridge().getWebView() != null)
                        ? getBridge().getWebView()
                        : getWindow().getDecorView();
                    if (target != null) {
                        target.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public long configureSavingsReminder(String configJson) {
            try {
                JSONObject cfg = new JSONObject(configJson);
                boolean enabled = cfg.optBoolean("enabled", false);
                if (enabled) {
                    runOnUiThread(MainActivity.this::ensureNotificationPermission);
                }
                SharedPreferences prefs = getSharedPreferences(
                    SavingsReminderReceiver.PREFS_NAME,
                    Activity.MODE_PRIVATE
                );
                prefs.edit()
                    .putBoolean("enabled", enabled)
                    .putString("mode", cfg.optString("mode", "monthly"))
                    .putInt("dayOfMonth", cfg.optInt("dayOfMonth", 1))
                    .putInt("dayOfWeek", cfg.optInt("dayOfWeek", 7))
                    .putInt("hour", cfg.optInt("hour", 10))
                    .putInt("minute", cfg.optInt("minute", 0))
                    .putString("title", cfg.optString("title", "周月记 · 存钱提醒"))
                    .putString("body", cfg.optString("body", "今天是约定的存钱日，记得先把存款目标转入小金库哦！"))
                    .commit();
                return SavingsReminderReceiver.scheduleNextAlarm(MainActivity.this);
            } catch (Exception e) {
                return 0L;
            }
        }

        @JavascriptInterface
        public void sendTestNotification(String title, String body) {
            runOnUiThread(() -> {
                ensureNotificationPermission();
                SavingsReminderReceiver.showNotification(MainActivity.this, title, body);
            });
        }

        @JavascriptInterface
        public void openEmbeddedPortal(String url, String title) {
            runOnUiThread(() -> showEmbeddedPortalDialog(url, title));
        }

        @JavascriptInterface
        public void downloadAndApplyHotBundle(String urlsJson, String targetVersion) {
            if (isDownloading) return;
            isDownloading = true;

            new Thread(() -> {
                String lastError = "下载热更包失败";
                try {
                    JSONArray arr = new JSONArray(urlsJson);
                    File hotRoot = new File(getFilesDir(), "hot_updates");
                    if (!hotRoot.exists()) hotRoot.mkdirs();

                    String safeVer = targetVersion.replaceAll("[^0-9A-Za-z._-]", "_");
                    File stagingDir = new File(hotRoot, "staging_" + safeVer);
                    File finalDir = new File(hotRoot, "v_" + safeVer);

                    for (int i = 0; i < arr.length(); i++) {
                        String candidateUrl = arr.getString(i);
                        String nodeLabel = (i == arr.length() - 1) ? "GitHub 官方源" : ("国内高速源 " + (i + 1));
                        emitUpdateEvent("connecting", 5, 0, 0, "正在通过 " + nodeLabel + " 拉取免安装热更包...");

                        HttpURLConnection conn = null;
                        InputStream in = null;
                        try {
                            conn = openWithRedirects(candidateUrl);
                            long total = conn.getContentLengthLong();
                            in = conn.getInputStream();

                            ByteArrayOutputStream memOut = new ByteArrayOutputStream();
                            byte[] buf = new byte[16384];
                            long downloaded = 0;
                            int r;
                            while ((r = in.read(buf)) != -1) {
                                memOut.write(buf, 0, r);
                                downloaded += r;
                                int pct = total > 0 ? (int) Math.min(85, 10 + (downloaded * 75L) / total) : 50;
                                emitUpdateEvent("downloading", pct, downloaded, total, "正在下载热更资源 (" + nodeLabel + ")...");
                            }
                            in.close();
                            in = null;
                            conn.disconnect();
                            conn = null;

                            byte[] zipBytes = memOut.toByteArray();
                            if (zipBytes.length < 512 || zipBytes[0] != 0x50 || zipBytes[1] != 0x4B) {
                                throw new Exception(nodeLabel + " 返回的不是有效 ZIP 热更包");
                            }

                            emitUpdateEvent("downloading", 90, downloaded, downloaded, "正在应用新版本界面...");

                            deleteRecursive(stagingDir);
                            stagingDir.mkdirs();
                            String canonicalRoot = stagingDir.getCanonicalPath() + File.separator;

                            try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(zipBytes))) {
                                ZipEntry entry;
                                while ((entry = zis.getNextEntry()) != null) {
                                    String cleanName = entry.getName().replace('\\', '/');
                                    while (cleanName.startsWith("/")) cleanName = cleanName.substring(1);
                                    if (cleanName.isEmpty()) continue;

                                    File outFile = new File(stagingDir, cleanName);
                                    if (!outFile.getCanonicalPath().startsWith(canonicalRoot)) {
                                        throw new Exception("非法压缩包路径");
                                    }
                                    if (entry.isDirectory()) {
                                        outFile.mkdirs();
                                    } else {
                                        File parent = outFile.getParentFile();
                                        if (parent != null && !parent.exists()) parent.mkdirs();
                                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                                            int len;
                                            while ((len = zis.read(buf)) != -1) {
                                                fos.write(buf, 0, len);
                                            }
                                        }
                                    }
                                    zis.closeEntry();
                                }
                            }

                            File indexHtml = new File(stagingDir, "index.html");
                            if (!indexHtml.exists() || indexHtml.length() < 100) {
                                deleteRecursive(stagingDir);
                                throw new Exception("热更包缺少 index.html");
                            }

                            deleteRecursive(finalDir);
                            if (!stagingDir.renameTo(finalDir)) {
                                throw new Exception("热更目录切换失败");
                            }

                            File[] existing = hotRoot.listFiles();
                            if (existing != null) {
                                for (File f : existing) {
                                    if (!f.getName().equals(finalDir.getName())) {
                                        deleteRecursive(f);
                                    }
                                }
                            }

                            final String newBasePath = finalDir.getAbsolutePath();
                            SharedPreferences prefs = getSharedPreferences(
                                com.getcapacitor.plugin.WebView.WEBVIEW_PREFS_NAME,
                                Activity.MODE_PRIVATE
                            );
                            prefs.edit()
                                .putString(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH, newBasePath)
                                .commit();

                            emitUpdateEvent("hot_applied", 100, downloaded, downloaded, "热更新完成！正在无缝刷新...");
                            isDownloading = false;

                            runOnUiThread(() -> {
                                if (getBridge() != null) {
                                    if (getBridge().getWebView() != null) {
                                        getBridge().getWebView().clearCache(true);
                                    }
                                    getBridge().setServerBasePath(newBasePath);
                                }
                            });
                            return;
                        } catch (Exception nodeEx) {
                            lastError = nodeEx.getMessage();
                            deleteRecursive(stagingDir);
                            try { if (in != null) in.close(); } catch (Exception ignored) {}
                            try { if (conn != null) conn.disconnect(); } catch (Exception ignored) {}
                        }
                    }

                    emitUpdateEvent("error", 0, 0, 0, "热更包拉取失败 (" + lastError + ")，请稍后重试");
                } catch (Exception e) {
                    emitUpdateEvent("error", 0, 0, 0, "热更新异常: " + e.getMessage());
                } finally {
                    isDownloading = false;
                }
            }).start();
        }

        @JavascriptInterface
        public void downloadAndInstall(String urlsJson) {
            if (isDownloading) return;
            isDownloading = true;

            new Thread(() -> {
                String lastError = "下载失败";
                try {
                    JSONArray arr = new JSONArray(urlsJson);
                    File outFile = new File(getCacheDir(), "zhouyueji_update.apk");

                    for (int i = 0; i < arr.length(); i++) {
                        String candidateUrl = arr.getString(i);
                        String nodeLabel = (i == arr.length() - 1) ? "GitHub 官方源" : ("国内加速源 " + (i + 1));
                        emitUpdateEvent("connecting", 0, 0, 0, "正在连接 " + nodeLabel + " ...");

                        HttpURLConnection conn = null;
                        InputStream in = null;
                        FileOutputStream out = null;
                        try {
                            conn = openWithRedirects(candidateUrl);
                            long total = conn.getContentLengthLong();
                            in = conn.getInputStream();

                            byte[] header = new byte[4];
                            int hRead = 0;
                            while (hRead < 4) {
                                int r = in.read(header, hRead, 4 - hRead);
                                if (r == -1) break;
                                hRead += r;
                            }
                            if (hRead < 4 || header[0] != 0x50 || header[1] != 0x4B || header[2] != 0x03 || header[3] != 0x04) {
                                throw new Exception(nodeLabel + " 未返回有效安装包");
                            }

                            if (outFile.exists()) outFile.delete();
                            out = new FileOutputStream(outFile);
                            out.write(header, 0, 4);

                            byte[] buffer = new byte[16384];
                            long downloaded = 4;
                            long lastEmit = 0;
                            int count;
                            while ((count = in.read(buffer)) != -1) {
                                out.write(buffer, 0, count);
                                downloaded += count;
                                long now = System.currentTimeMillis();
                                if (now - lastEmit >= 120) {
                                    int pct = total > 0 ? (int) Math.min(99, (downloaded * 100L) / total) : 50;
                                    emitUpdateEvent("downloading", pct, downloaded, total, "正在通过 " + nodeLabel + " 下载更新...");
                                    lastEmit = now;
                                }
                            }
                            out.flush();
                            out.close();
                            out = null;
                            in.close();
                            in = null;
                            conn.disconnect();
                            conn = null;

                            if (outFile.length() < 100 * 1024) {
                                throw new Exception("安装包体积异常");
                            }

                            emitUpdateEvent("downloaded", 100, downloaded, downloaded, "下载完成，正在启动覆盖安装...");
                            isDownloading = false;
                            runOnUiThread(() -> launchPackageInstaller(outFile));
                            return;
                        } catch (Exception nodeEx) {
                            lastError = nodeEx.getMessage();
                            try { if (out != null) out.close(); } catch (Exception ignored) {}
                            try { if (in != null) in.close(); } catch (Exception ignored) {}
                            try { if (conn != null) conn.disconnect(); } catch (Exception ignored) {}
                        }
                    }
                    emitUpdateEvent("error", 0, 0, 0, "所有下载线路均连接失败 (" + lastError + ")，请切换网络或点击浏览器下载");
                } catch (Exception e) {
                    emitUpdateEvent("error", 0, 0, 0, "更新异常: " + e.getMessage());
                } finally {
                    isDownloading = false;
                }
            }).start();
        }
    }
}
