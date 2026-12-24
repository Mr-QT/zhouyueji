package com.zhouyueji.expense;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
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
            conn.setRequestProperty("User-Agent", "ZhouYueJi-Android-OTA/1.3");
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
                return pInfo.versionName != null ? pInfo.versionName : "1.3.0";
            } catch (Exception e) {
                return "1.3.0";
            }
        }

        @JavascriptInterface
        public int getNativeVersionCode() {
            try {
                PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
                return (int) PackageInfoCompat.getLongVersionCode(pInfo);
            } catch (Exception e) {
                return 4;
            }
        }

        /**
         * Zero-Popup In-App Hot Update:
         * Downloads ~90KB web-bundle.zip into app-private storage, validates index.html,
         * persists Capacitor's CapWebViewSettings.serverBasePath, and reloads WebView immediately!
         * Never touches Android System Package Installer!
         */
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

                            // Clean up older hot_updates folders to keep storage tidy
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
