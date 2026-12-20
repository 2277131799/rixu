package com.rixu.android;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.MediaDataSource;
import android.media.MediaPlayer;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebView;
import java.util.ArrayList;
import org.json.JSONObject;

public final class SecretaryVoice {
    static final int REQUEST_MICROPHONE = 710;
    private static final int MAX_BASE64 = 14 * 1024 * 1024;
    private final Activity activity;
    private final WebView web;
    private final String page;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable speechTimeout = () -> finishRecognition("", "没有收到识别结果，请重试。");
    private SpeechRecognizer recognizer;
    private int recognitionId;
    private PermissionRequest webPermission;
    private MediaPlayer player;
    private int playbackId;
    private boolean closed;

    SecretaryVoice(Activity activity, WebView web, String page) {
        this.activity = activity;
        this.web = web;
        this.page = page;
    }

    private boolean active() { return !closed && page.equals(web.getUrl()); }
    private boolean microphone() { return activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED; }

    void askWebMicrophone(PermissionRequest request) {
        if (!active() || webPermission != null || recognitionId != 0) { request.deny(); return; }
        if (microphone()) { request.grant(new String[]{ PermissionRequest.RESOURCE_AUDIO_CAPTURE }); return; }
        webPermission = request;
        requestMicrophone();
    }

    void cancelWebMicrophone(PermissionRequest request) { if (webPermission == request) webPermission = null; }

    private void requestMicrophone() {
        activity.requestPermissions(new String[]{ Manifest.permission.RECORD_AUDIO }, REQUEST_MICROPHONE);
    }

    void permissionResult() {
        if (webPermission != null) {
            PermissionRequest request = webPermission;
            webPermission = null;
            if (active() && microphone()) request.grant(new String[]{ PermissionRequest.RESOURCE_AUDIO_CAPTURE });
            else request.deny();
        } else if (recognitionId != 0) {
            if (microphone() && active()) listen();
            else finishRecognition("", "日序未获得麦克风权限，请在手机设置中允许。");
        }
    }

    @JavascriptInterface public void recognize(int id) {
        activity.runOnUiThread(() -> {
            if (!active() || id <= 0) return;
            if (webPermission != null || recognitionId != 0) { event("recognition", id, "error", "麦克风正在使用中。"); return; }
            recognitionId = id;
            if (microphone()) listen();
            else requestMicrophone();
        });
    }

    @JavascriptInterface public void endRecognition(int id, boolean cancel) {
        activity.runOnUiThread(() -> {
            if (recognitionId != id || id <= 0) return;
            if (cancel) finishRecognition("", "");
            else if (recognizer != null) recognizer.stopListening();
        });
    }

    private void listen() {
        try {
            if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
                finishRecognition("", "手机没有可用的系统语音识别服务。可在秘书设置中连接百炼语音，或使用键盘的语音输入。");
                return;
            }
            final SpeechRecognizer session = SpeechRecognizer.createSpeechRecognizer(activity);
            recognizer = session;
            session.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle parameters) { if (recognizer == session) event("recognition", recognitionId, "ready", ""); }
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float value) {}
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() { if (recognizer == session) event("recognition", recognitionId, "processing", ""); }
                @Override public void onPartialResults(Bundle result) {}
                @Override public void onEvent(int event, Bundle data) {}
                @Override public void onResults(Bundle result) {
                    if (recognizer != session) return;
                    ArrayList<String> matches = result.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    String text = matches == null || matches.isEmpty() ? "" : matches.get(0).trim();
                    finishRecognition(text, text.isEmpty() ? "没有识别到语音，请重试。" : "");
                }
                @Override public void onError(int code) {
                    if (recognizer != session) return;
                    String message;
                    switch (code) {
                        case SpeechRecognizer.ERROR_AUDIO:
                        case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                            message = "无法读取麦克风，请检查日序的麦克风权限。"; break;
                        case SpeechRecognizer.ERROR_NO_MATCH:
                        case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                            message = "没有识别到语音，请重试。"; break;
                        default: message = "系统暂时无法识别普通话。可在秘书设置中连接百炼语音。";
                    }
                    finishRecognition("", message);
                }
            });
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN");
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            session.startListening(intent);
            handler.postDelayed(speechTimeout, 30000);
        } catch (RuntimeException failure) { finishRecognition("", "无法启动系统语音识别。可在秘书设置中连接百炼语音。"); }
    }

    private void finishRecognition(String text, String error) {
        int id = recognitionId;
        recognitionId = 0;
        handler.removeCallbacks(speechTimeout);
        SpeechRecognizer session = recognizer;
        recognizer = null;
        if (session != null) session.destroy();
        if (id != 0) event("recognition", id, error.isEmpty() ? "result" : "error", error.isEmpty() ? text : error);
    }

    @JavascriptInterface public void play(int id, String wave) {
        activity.runOnUiThread(() -> {
            if (!active() || id <= 0) return;
            finishPlayback("");
            playbackId = id;
            try {
                if (wave == null || wave.length() > MAX_BASE64) throw new IllegalArgumentException();
                final byte[] bytes = Base64.decode(wave, Base64.NO_WRAP);
                MediaPlayer media = new MediaPlayer();
                player = media;
                media.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
                media.setDataSource(new MediaDataSource() {
                    @Override public long getSize() { return bytes.length; }
                    @Override public int readAt(long position, byte[] buffer, int offset, int size) {
                        if (size == 0) return 0;
                        if (position < 0 || position >= bytes.length) return -1;
                        int count = Math.min(size, bytes.length - (int) position);
                        System.arraycopy(bytes, (int) position, buffer, offset, count);
                        return count;
                    }
                    @Override public void close() {}
                });
                media.setOnPreparedListener((prepared) -> {
                    if (player != prepared) return;
                    try { prepared.start(); event("playback", id, "started", ""); }
                    catch (RuntimeException failed) { finishPlayback("Serena 无法开始播放。"); }
                });
                media.setOnCompletionListener((ended) -> { if (player == ended) finishPlayback(""); });
                media.setOnErrorListener((failed, what, extra) -> {
                    if (player == failed) finishPlayback("安卓无法播放这段 Serena 语音。");
                    return true;
                });
                media.prepareAsync();
            } catch (Exception failure) { finishPlayback("无法加载 Serena 语音。"); }
        });
    }

    @JavascriptInterface public void stopPlayback(int id) {
        activity.runOnUiThread(() -> { if (id != 0 && playbackId == id) finishPlayback(""); });
    }

    private void finishPlayback(String error) {
        int id = playbackId;
        playbackId = 0;
        MediaPlayer media = player;
        player = null;
        if (media != null) media.release();
        if (id != 0) event("playback", id, error.isEmpty() ? "ended" : "error", error);
    }

    private void event(String channel, int id, String state, String text) {
        if (!active()) return;
        web.evaluateJavascript("window.rixuAndroidVoiceEvent?.(" + JSONObject.quote(channel) + "," + id + "," + JSONObject.quote(state) + "," + JSONObject.quote(text) + ")", null);
    }

    void pause() {
        finishRecognition("", "");
        finishPlayback("");
    }

    void close() {
        closed = true;
        pause();
        if (webPermission != null) { webPermission.deny(); webPermission = null; }
    }
}
