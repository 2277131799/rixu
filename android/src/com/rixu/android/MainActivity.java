package com.rixu.android;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;
import android.view.Gravity;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Collections;
import java.util.concurrent.CompletableFuture;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public final class MainActivity extends Activity {
    private static final int CHOOSE_FILE = 709;
    private static final SecureRandom RANDOM = new SecureRandom();
    private static CompletableFuture<String> startup;
    private FrameLayout container;
    private TextView progress;
    private WebView web;
    private ValueCallback<Uri[]> upload;
    private SecretaryVoice voice;

    private static native int runNode(String script, String data, String token, String key, String ready, String cache);

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        container = new FrameLayout(this);
        container.setBackgroundColor(Color.rgb(238, 246, 253));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            container.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        }
        progress = new TextView(this);
        progress.setText("正在启动日序…");
        progress.setTextColor(Color.rgb(22, 63, 104));
        progress.setTextSize(17);
        progress.setGravity(Gravity.CENTER);
        container.addView(progress, new FrameLayout.LayoutParams(-1, -1));
        setContentView(container);
        runtime(getApplicationContext()).whenComplete((endpoint, error) -> runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) return;
            if (error == null) showWorkbench(endpoint);
            else progress.setText("日序启动失败。请关闭应用后重试。");
        }));
    }

    private static synchronized CompletableFuture<String> runtime(Context context) {
        if (startup != null) return startup;
        startup = new CompletableFuture<>();
        final CompletableFuture<String> result = startup;
        new Thread(() -> {
            try {
                File base = context.getNoBackupFilesDir();
                File bundle = installBundle(context, base);
                File ready = new File(base, "service-port");
                Files.deleteIfExists(ready.toPath());
                String token = randomHex();
                String key = Base64.encodeToString(deviceKey(base), Base64.NO_WRAP);
                System.loadLibrary("node");
                System.loadLibrary("rixu");
                new Thread(() -> {
                    try {
                        runNode(new File(bundle, "start.mjs").getAbsolutePath(), new File(base, "workspace.json").getAbsolutePath(),
                            token, key, ready.getAbsolutePath(), context.getCacheDir().getAbsolutePath());
                        result.completeExceptionally(new IOException("Local service exited"));
                    } catch (Throwable failure) { result.completeExceptionally(failure); }
                }, "Rixu Node").start();
                for (int attempt = 0; attempt < 200 && !result.isDone(); attempt++) {
                    if (ready.isFile()) {
                        String port = new String(Files.readAllBytes(ready.toPath()), StandardCharsets.US_ASCII).trim();
                        if (port.matches("[1-9][0-9]{0,4}")) {
                            result.complete("http://127.0.0.1:" + port + "/" + token + "/");
                            return;
                        }
                    }
                    SystemClock.sleep(100);
                }
                result.completeExceptionally(new IOException("Local service timed out"));
            } catch (Throwable failure) { result.completeExceptionally(failure); }
        }, "Rixu startup").start();
        return startup;
    }

    private static File installBundle(Context context, File base) throws Exception {
        int version = context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionCode;
        File destination = new File(base, "runtime-" + version);
        File marker = new File(destination, ".installed");
        if (marker.isFile()) return destination;
        if (!destination.isDirectory() && !destination.mkdirs()) throw new IOException("Unable to create bundle directory");
        String root = destination.getCanonicalPath() + File.separator;
        try (InputStream asset = context.getAssets().open("workbench.zip"); ZipInputStream zip = new ZipInputStream(asset)) {
            ZipEntry entry;
            byte[] buffer = new byte[32768];
            while ((entry = zip.getNextEntry()) != null) {
                File output = new File(destination, entry.getName());
                if (!output.getCanonicalPath().startsWith(root)) throw new IOException("Invalid bundle path");
                if (entry.isDirectory()) {
                    if (!output.isDirectory() && !output.mkdirs()) throw new IOException("Unable to create directory");
                    continue;
                }
                File directory = output.getParentFile();
                if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Unable to create directory");
                try (FileOutputStream stream = new FileOutputStream(output)) {
                    int size;
                    while ((size = zip.read(buffer)) != -1) stream.write(buffer, 0, size);
                }
            }
        }
        if (!marker.createNewFile() && !marker.isFile()) throw new IOException("Unable to finalize bundle");
        return destination;
    }

    private static byte[] deviceKey(File base) throws Exception {
        final String alias = "rixu.device.wrap.v1";
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (!store.containsAlias(alias)) {
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
            generator.generateKey();
        }
        SecretKey master = (SecretKey) store.getKey(alias, null);
        AtomicFile wrapped = new AtomicFile(new File(base, "device-key.android"));
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        if (wrapped.getBaseFile().isFile()) {
            byte[] envelope = wrapped.readFully();
            if (envelope.length != 60) throw new IOException("Invalid wrapped key");
            cipher.init(Cipher.DECRYPT_MODE, master, new GCMParameterSpec(128, Arrays.copyOfRange(envelope, 0, 12)));
            return cipher.doFinal(envelope, 12, envelope.length - 12);
        }
        byte[] key = new byte[32];
        RANDOM.nextBytes(key);
        cipher.init(Cipher.ENCRYPT_MODE, master);
        FileOutputStream stream = wrapped.startWrite();
        try {
            stream.write(cipher.getIV());
            stream.write(cipher.doFinal(key));
            wrapped.finishWrite(stream);
        } catch (Exception failure) {
            wrapped.failWrite(stream);
            throw failure;
        }
        return key;
    }

    private static String randomHex() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        StringBuilder output = new StringBuilder(64);
        for (byte value : bytes) { output.append(Character.forDigit((value >> 4) & 15, 16)).append(Character.forDigit(value & 15, 16)); }
        return output.toString();
    }

    private void showWorkbench(String endpoint) {
        web = new WebView(this);
        voice = new SecretaryVoice(this, web, endpoint);
        web.addJavascriptInterface(voice, "rixuAndroidVoice");
        Uri origin = Uri.parse(endpoint);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.getUrl().toString().startsWith(endpoint);
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!"http".equals(uri.getScheme()) && !"https".equals(uri.getScheme())) return null;
                return uri.toString().startsWith(endpoint) ? null : new WebResourceResponse("text/plain", "utf-8", 403,
                    "Blocked", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                Uri requested = request.getOrigin();
                String[] resources = request.getResources();
                if (origin.getScheme().equals(requested.getScheme()) && origin.getHost().equals(requested.getHost())
                        && origin.getPort() == requested.getPort() && resources.length == 1
                        && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0])) voice.askWebMicrophone(request);
                else request.deny();
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) { voice.cancelWebMicrophone(request); }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams parameters) {
                if (upload != null) upload.onReceiveValue(null);
                upload = callback;
                try { startActivityForResult(parameters.createIntent(), CHOOSE_FILE); }
                catch (RuntimeException unavailable) { upload.onReceiveValue(null); upload = null; }
                return true;
            }
        });
        container.removeAllViews();
        container.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(endpoint);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != CHOOSE_FILE || upload == null) return;
        upload.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
        upload = null;
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == SecretaryVoice.REQUEST_MICROPHONE && voice != null) voice.permissionResult();
    }

    @Override protected void onStop() {
        if (voice != null) voice.pause();
        super.onStop();
    }

    @Override public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("(() => { const dialog = (document.querySelector('#completion[open]') || Array.from(document.querySelectorAll('dialog[open]')).pop()); if (!dialog) return false; dialog.close(); return true })()",
            (closed) -> { if (!"true".equals(closed)) moveTaskToBack(true); });
    }

    @Override protected void onDestroy() {
        if (voice != null) voice.close();
        if (upload != null) upload.onReceiveValue(null);
        if (web != null) { container.removeView(web); web.destroy(); }
        super.onDestroy();
    }
}
