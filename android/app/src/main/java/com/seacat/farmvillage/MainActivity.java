package com.seacat.farmvillage;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

/**
 * 🌾 팜 월드 전용 앱 — 앱 안에 담아 둔 웹 게임(assets/www)을 전체 화면 웹뷰로 띄웁니다.
 *
 * 카메라(손 제스처)가 폰에서 바로 되도록 두 가지를 함께 해요.
 *  1) 앱 권한: 실행할 때 Android 런타임 CAMERA 권한을 요청해 허용을 받아 둡니다.
 *  2) 웹뷰 권한: 페이지가 getUserMedia 를 부르면 onPermissionRequest 에서
 *     RESOURCE_VIDEO_CAPTURE 를 그대로 승인합니다(이게 없으면 웹뷰가 조용히 막아요).
 *
 * 🔄 그리고 이제 앱 안에서 바로 최신 코드를 받아 적용해요(핫패치).
 *    페이지의 [🔄 최신 패치 적용] 이 window.FarmAndroid.applyPatch() 를 부르면
 *    PatchManager 가 바뀐 웹 파일만 내려받아 www_patch/ 에 넣고,
 *    AssetServer 가 그 폴더를 먼저 서빙한 뒤 웹뷰를 새로 고칩니다.
 */
public class MainActivity extends Activity {

    private static final String TAG = "FarmWorld";
    private static final int REQ_CAMERA = 4101;
    private static final String LOCAL_HOST = "127.0.0.1";
    /** 핫패치가 안 될 때 마지막 수단 — 새 APK 직접 받기 */
    private static final String APK_URL = "https://github.com/aa7230-max/farm-village/releases/download/apk-latest/farm-world.apk";

    private FrameLayout root;
    private WebView web;
    private View splash;
    private View errorBox;
    private AssetServer server;
    private PatchManager patch;
    private String startUrl;
    private PermissionRequest pendingPermission;
    private long lastBackAt = 0L;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private volatile String latestRemote = "";   // 서버의 최신 버전(조용히 확인해 둔 것)
    /** 지금 웹뷰가 열고 있는 주소 — WebViewClient 콜백(UI 스레드)에서만 갱신해요.
     *  ⚠️ @JavascriptInterface 는 JavaBridge 백그라운드 스레드에서 불리므로,
     *     거기서 web.getUrl() 같은 WebView(View) 메서드를 부르면
     *     "Calling View methods on another thread than the UI thread" 로 터져요.
     *     그래서 주소는 미리 복사해 두고(currentUrl) 다리에서는 이것만 읽어요. */
    private volatile String currentUrl = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.activity_main);

        root = findViewById(R.id.root);
        splash = findViewById(R.id.splash);
        errorBox = findViewById(R.id.errorBox);
        findViewById(R.id.retry).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                hideError();
                showSplash();
                if (web != null) web.loadUrl(startUrl);
            }
        });

        try {
            patch = new PatchManager(this);
            server = new AssetServer(getAssets(), "www", patch.getPatchDir());
            int port = server.start();
            startUrl = "http://" + LOCAL_HOST + ":" + port + "/index.html?src=apk";
        } catch (Exception e) {
            Log.e(TAG, "웹 파일 서버를 못 켰어요", e);
            showError();
            return;
        }

        createWebView(web == null ? savedInstanceState : null);

        // 손 제스처를 바로 쓸 수 있게 앱을 켤 때 카메라 권한을 먼저 물어봐요
        askCamera();
        // 🔄 앱을 켜자마자 새 패치가 있는지 조용히 확인 (인터넷 없으면 그냥 넘어가요)
        checkPatchQuietly();
    }

    private void createWebView(Bundle state) {
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        // 🛡️ 방어 정리 — root 안에 웹뷰(id=web)가 이미 남아 있으면 지워요.
        //    예전 레이아웃(activity_main.xml)에 빈 WebView 가 id=web 으로 있어서,
        //    여기서 새로 만든 게임 웹뷰(0번)를 덮어 버려 실행하면 검정 화면만 보였어요.
        //    이제 root 에는 MainActivity 가 만든 웹뷰 딱 하나만 있어요.
        for (int i = root.getChildCount() - 1; i >= 0; i--) {
            View child = root.getChildAt(i);
            if (child == null) continue;
            if (child instanceof WebView || child.getId() == R.id.web) {
                root.removeView(child);
                if (child instanceof WebView) {
                    try {
                        ((WebView) child).destroy();
                    } catch (Exception ignored) {
                    }
                }
                Log.i(TAG, "남아 있던 웹뷰를 지웠어요 (자리 " + i + ")");
            }
        }
        currentUrl = startUrl == null ? "" : startUrl;
        web = new WebView(this);
        web.setId(R.id.web);
        web.setLayoutParams(new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        // 0번(맨 아래)에 넣어요 — 로딩 화면(splash)과 오류 화면(errorBox)이 그 위에 남습니다.
        root.addView(web, 0);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);   // 배틀 효과음·영상이 손짓 없이도 재생되게
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setSupportMultipleWindows(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setTextZoom(100);                              // 폰 글자 크기 설정에 게임 화면이 깨지지 않게
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) s.setSafeBrowsingEnabled(false);

        web.setBackgroundColor(getResources().getColor(R.color.farm_green));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setWebViewClient(new FarmClient());
        web.setWebChromeClient(new FarmChrome());
        // 🔄 페이지의 [최신 패치 적용] 버튼이 이 다리로 앱에 요청해요
        web.addJavascriptInterface(new FarmBridge(), "FarmAndroid");

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            WebView.setWebContentsDebuggingEnabled(true);   // 크롬 원격 디버깅(문제 생겼을 때 확인용)
        }
        web.loadUrl(startUrl);
    }

    // ───────────────────────── 🔄 핫패치(앱 안 업데이트) ─────────────────────────

    /** 앱을 켤 때 한 번, 조용히 최신 버전을 확인해 둬요. 새 판이면 페이지가 뜰 때 띠를 보여 줘요. */
    private void checkPatchQuietly() {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    String remote = patch.fetchLatestVersion();
                    if (remote == null || remote.isEmpty()) return;
                    latestRemote = remote;
                    Log.i(TAG, "버전 확인 — 앱 " + patch.activeVersion() + " / 웹 " + remote);
                } catch (Exception e) {
                    Log.i(TAG, "패치 확인 실패(무시): " + e);
                }
            }
        }, "farm-patch-check").start();
    }

    /** 페이지(JS)로 진행 상황을 보내요 — window.__farmPatch({...}) */
    private void emit(final JSONObject o) {
        if (o == null) return;
        final String js = "window.__farmPatch&&window.__farmPatch(" + o.toString() + ");";
        ui.post(new Runnable() {
            @Override
            public void run() {
                if (web == null) return;
                try {
                    web.evaluateJavascript(js, null);
                } catch (Exception ignored) {
                }
            }
        });
    }

    private void reloadWithCacheClear(long delayMs) {
        ui.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (web == null) return;
                try {
                    web.clearCache(true);   // 예전 파일이 남아 있지 않게 (게임 진행 저장소는 그대로 둠)
                } catch (Exception ignored) {
                }
                hideError();
                web.loadUrl(startUrl);
            }
        }, delayMs);
    }

    /** 우리 게임(127.0.0.1) 페이지에서만 앱 기능을 쓰게 해요.
     *  WebView 를 건드리지 않고, UI 스레드가 미리 복사해 둔 currentUrl 만 봐요(백그라운드 스레드에서 안전). */
    private boolean trustedCaller() {
        String u = currentUrl;
        if (u == null || u.isEmpty()) return false;
        return u.startsWith("http://" + LOCAL_HOST + ":") || u.startsWith("http://localhost:");
    }

    /** 주소 복사 — UI 스레드(WebViewClient 콜백)에서만 불러요. */
    private void rememberUrl(String url) {
        if (url != null && !url.isEmpty()) currentUrl = url;
    }

    /** 📲 웹 페이지가 window.FarmAndroid.* 로 부르는 앱 기능 */
    private final class FarmBridge {

        @JavascriptInterface
        public boolean isApp() {
            return true;
        }

        /** {builtin, active, patched, busy} */
        @JavascriptInterface
        public String versionInfo() {
            JSONObject o = new JSONObject();
            if (patch == null) return o.toString();
            try {
                o.put("builtin", patch.builtinVersion());
                o.put("active", patch.activeVersion());
                o.put("patched", patch.isPatched());
                o.put("busy", patch.isBusy());
            } catch (Exception ignored) {
            }
            return o.toString();
        }

        /** 최신 패치를 내려받아 적용해요. 진행 상황은 window.__farmPatch 로 흘러요. */
        @JavascriptInterface
        public void applyPatch() {
            try {
                if (!trustedCaller() || patch == null) {
                    emit(PatchManager.state("error", "", "게임 화면에서 다시 눌러 주세요", 0));
                    return;
                }
                if (patch.isBusy()) {
                    emit(PatchManager.state("busy", patch.activeVersion(), "이미 패치를 받는 중이에요", 0));
                    return;
                }
                final String remote = latestRemote;
                emit(PatchManager.state("checking", remote == null ? "" : remote, "새 패치가 있는지 확인하는 중...", 0));
                new Thread(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            PatchManager.Result r = patch.apply(remote, new PatchManager.Emit() {
                                @Override
                                public void send(JSONObject event) {
                                    emit(event);
                                }
                            });
                            if (r.updated) {
                                latestRemote = "";
                                reloadWithCacheClear(700);
                            } else if (r.error != null && r.error.length() > 0 && !r.upToDate) {
                                Log.w(TAG, "패치 실패: " + r.error);
                            }
                        } catch (Throwable t) {
                            Log.e(TAG, "패치 적용 중 예외", t);
                            emit(PatchManager.state("error", "", "패치를 적용하지 못했어요: " + t, 0));
                        }
                    }
                }, "farm-patch-apply").start();
            } catch (Throwable t) {
                Log.e(TAG, "applyPatch 예외", t);
                emit(PatchManager.state("error", "", "패치를 요청하지 못했어요: " + t, 0));
            }
        }

        @JavascriptInterface
        public void cancelPatch() {
            try {
                if (!trustedCaller() || patch == null) return;
                patch.cancel();
                emit(PatchManager.state("canceled", patch.activeVersion(), "패치를 그만뒀어요", 0));
            } catch (Throwable t) {
                Log.e(TAG, "cancelPatch 예외", t);
            }
        }

        /** 문제가 생겼을 때 APK 안의 원래 웹 파일로 되돌려요. */
        @JavascriptInterface
        public void clearPatch() {
            try {
                if (!trustedCaller() || patch == null) return;
                boolean ok = patch.clearPatch();
                emit(PatchManager.state(ok ? "cleared" : "error", patch.activeVersion(),
                        ok ? "내장본으로 되돌렸어요 · 새로 여는 중..." : "패치를 지우지 못했어요", 100));
                if (ok) reloadWithCacheClear(700);
            } catch (Throwable t) {
                Log.e(TAG, "clearPatch 예외", t);
                emit(PatchManager.state("error", "", "패치를 지우지 못했어요: " + t, 0));
            }
        }

        /** 핫패치가 안 될 때 — 새 APK 를 받아 덮어 설치(같은 서명 키라 진행 유지) */
        @JavascriptInterface
        public void openApkDownload() {
            try {
                if (!trustedCaller()) return;
                // Activity.startActivity 는 UI 스레드에서 (백그라운드에서 부르면 기기·버전에 따라 터져요)
                ui.post(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(APK_URL)));
                        } catch (Exception e) {
                            Log.w(TAG, "APK 내려받기 열기 실패", e);
                            Toast.makeText(MainActivity.this, "릴리스에서 새 APK 를 받아 주세요", Toast.LENGTH_LONG).show();
                        }
                    }
                });
            } catch (Throwable t) {
                Log.e(TAG, "openApkDownload 예외", t);
            }
        }

        @JavascriptInterface
        public void reloadPage() {
            try {
                if (!trustedCaller()) return;
                reloadWithCacheClear(0);   // 안에서 UI 스레드로 넘겨요
            } catch (Throwable t) {
                Log.e(TAG, "reloadPage 예외", t);
            }
        }
    }

    // ───────────────────────── 📷 카메라 권한 ─────────────────────────

    // ───────────────────────── 📷 카메라 권한 ─────────────────────────

    private boolean cameraGranted() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private void askCamera() {
        if (cameraGranted()) return;
        try {
            requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
        } catch (Exception e) {
            Log.w(TAG, "카메라 권한 요청 실패: " + e);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_CAMERA) return;
        boolean ok = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        Log.i(TAG, "카메라 권한 " + (ok ? "허용" : "거절"));
        PermissionRequest waiting = pendingPermission;
        pendingPermission = null;
        if (waiting == null) return;
        if (ok) {
            try {
                waiting.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } catch (Exception e) {
                Log.w(TAG, "웹뷰 카메라 승인 실패", e);
            }
        } else {
            try {
                waiting.deny();
            } catch (Exception ignored) {
            }
        }
    }

    /** 웹뷰가 카메라를 쓰려 할 때 — 허용돼 있으면 바로 승인, 아니면 시스템 권한부터 받아요. */
    private final class FarmChrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    boolean wantsVideo = false;
                    for (String r : request.getResources()) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) wantsVideo = true;
                    }
                    if (!wantsVideo) {
                        try {
                            request.deny();
                        } catch (Exception ignored) {
                        }
                        return;
                    }
                    if (cameraGranted()) {
                        try {
                            request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                            Log.i(TAG, "웹뷰 카메라 승인");
                        } catch (Exception e) {
                            Log.w(TAG, "웹뷰 카메라 승인 실패", e);
                        }
                    } else {
                        pendingPermission = request;
                        askCamera();
                    }
                }
            });
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage cm) {
            Log.d(TAG + "/JS", cm.message() + " (" + cm.sourceId() + ":" + cm.lineNumber() + ")");
            return true;
        }
    }

    // ───────────────────────── 🌐 페이지 이동 ─────────────────────────

    private final class FarmClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (url == null) return false;
            String host = url.getHost();
            if (LOCAL_HOST.equals(host) || "localhost".equals(host)) return false;   // 게임 안쪽 이동
            String scheme = url.getScheme() == null ? "" : url.getScheme();
            if (scheme.startsWith("http")) {                                          // 바깥 링크는 기본 브라우저로
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (ActivityNotFoundException ignored) {
                }
                return true;
            }
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, url));
            } catch (Exception ignored) {
            }
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            rememberUrl(url);
            super.onPageStarted(view, url, favicon);
        }

        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
            rememberUrl(url);
            super.doUpdateVisitedHistory(view, url, isReload);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            rememberUrl(url);
            hideSplash();
            // 🔄 조용히 확인해 둔 새 판이 있으면, 페이지가 뜰 때 '받기' 띠를 띄워 달라고 알려 줘요
            String remote = latestRemote;
            if (remote != null && !remote.isEmpty() && patch != null
                    && PatchManager.cmpVersion(remote, patch.activeVersion()) > 0) {
                emit(PatchManager.state("available", remote, "\uD83C\uDD95 새 판 " + remote + "이 있어요", 0));
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request != null && request.isForMainFrame()) {
                Log.e(TAG, "페이지 오류: " + error.getDescription());
                showError();
            }
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, android.webkit.WebResourceResponse response) {
            if (request != null && request.isForMainFrame()) {
                Log.e(TAG, "페이지 HTTP 오류: " + response.getStatusCode());
                showError();
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            Log.e(TAG, "웹뷰 프로세스가 끝났어요(crash=" + detail.didCrash() + ")");
            if (web != null) {
                root.removeView(web);
                web.destroy();
                web = null;
            }
            if (detail.didCrash()) {
                showError();
            } else {
                showSplash();
                createWebView(null);
            }
            return true;   // 앱 전체가 죽지 않게 우리가 처리
        }
    }

    // ───────────────────────── 🖥️ 화면 ─────────────────────────

    private void showSplash() {
        splash.setVisibility(View.VISIBLE);
        errorBox.setVisibility(View.GONE);
    }

    private void hideSplash() {
        splash.setVisibility(View.GONE);
    }

    private void showError() {
        splash.setVisibility(View.GONE);
        errorBox.setVisibility(View.VISIBLE);
    }

    private void hideError() {
        errorBox.setVisibility(View.GONE);
    }

    private void applyImmersive() {
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersive();
    }

    // ───────────────────────── 🔁 생명주기 ─────────────────────────

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackAt < 2000L) {
            super.onBackPressed();
            return;
        }
        lastBackAt = now;
        Toast.makeText(this, R.string.exit_hint, Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (patch != null) patch.cancel();
        if (server != null) {
            server.stop();
            server = null;
        }
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
