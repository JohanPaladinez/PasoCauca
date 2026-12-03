package co.pasoclinico.demo;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final String LOCAL = "appassets.androidplatform.net";
    private static final String SITE = "https://paso-clinico-demo-cauca.anachaque113.chatgpt.site";
    private static final int PICK_FILE = 10;
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private Uri capture;
    private ConnectivityManager connectivity;
    private final ConnectivityManager.NetworkCallback network = new ConnectivityManager.NetworkCallback() {
        @Override public void onAvailable(Network available) {
            runOnUiThread(() -> resumeSync());
        }
    };

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) && LOCAL.equals(uri.getHost())) return false;
                if (request.isForMainFrame() && "https".equals(uri.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (android.content.ActivityNotFoundException ignored) { }
                }
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!LOCAL.equals(url.getHost()) || !"https".equals(url.getScheme())) return null;
                String path = url.getPath();
                if (path == null || "/".equals(path)) path = "/index.html";
                String name = path.substring(1);
                try {
                    if (!name.matches("[A-Za-z0-9_./-]+") || name.contains("..")) return missing();
                    Map<String, String> headers = new HashMap<>();
                    headers.put("Cache-Control", "no-cache");
                    headers.put("X-Content-Type-Options", "nosniff");
                    headers.put("Content-Security-Policy", "default-src 'self'; base-uri 'none'; object-src 'none'; "
                        + "script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
                        + "media-src 'self' blob: https://multimediaext.sergas.es; connect-src 'self' " + SITE + "; form-action 'self'");
                    String mime = type(name);
                    return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null,
                        200, "OK", headers, getAssets().open("www/" + name));
                } catch (IOException ignored) {
                    return missing();
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                capture = null;
                try {
                    Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    if (params.isCaptureEnabled() && camera.resolveActivity(getPackageManager()) != null) {
                        capture = PhotoProvider.create(MainActivity.this);
                        camera.putExtra(MediaStore.EXTRA_OUTPUT, capture);
                        camera.setClipData(ClipData.newRawUri("Foto de prueba", capture));
                        camera.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivityForResult(camera, PICK_FILE);
                    } else {
                        startActivityForResult(params.createIntent(), PICK_FILE);
                    }
                } catch (android.content.ActivityNotFoundException | IOException error) {
                    picker.onReceiveValue(null);
                    picker = null;
                }
                return true;
            }
        });
        setContentView(web);
        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null)
            web.loadUrl("https://" + LOCAL + "/");
        connectivity = getSystemService(ConnectivityManager.class);
        if (connectivity != null) connectivity.registerDefaultNetworkCallback(network);
    }

    private void resumeSync() {
        if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('paso-foreground'))", null);
    }

    @Override protected void onResume() {
        super.onResume();
        resumeSync();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        if (web != null) web.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_FILE || picker == null) return;
        Uri[] selected = WebChromeClient.FileChooserParams.parseResult(result, data);
        if (result == RESULT_OK && capture != null) selected = new Uri[] { capture };
        if (selected != null) {
            for (Uri uri : selected) {
                if (!"content".equals(uri.getScheme())) { selected = null; break; }
            }
        }
        picker.onReceiveValue(selected);
        picker = null;
        capture = null;
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (connectivity != null) connectivity.unregisterNetworkCallback(network);
        if (picker != null) picker.onReceiveValue(null);
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null,
            new ByteArrayInputStream(new byte[0]));
    }

    private static String type(String name) {
        if (name.endsWith(".html")) return "text/html";
        if (name.endsWith(".js")) return "text/javascript";
        if (name.endsWith(".css")) return "text/css";
        if (name.endsWith(".woff2")) return "font/woff2";
        if (name.endsWith(".woff")) return "font/woff";
        if (name.endsWith(".png")) return "image/png";
        if (name.endsWith(".webmanifest")) return "application/manifest+json";
        return "application/octet-stream";
    }
}
