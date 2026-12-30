package com.sassomar.app;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {
  private static final String HOST = "appassets.androidplatform.net";
  private static final String BASE = "https://" + HOST + "/";
  private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  private static final String DL_SHIM =
    "(function(){if(window.__sassDlShim)return;window.__sassDlShim=true;"
    + "document.addEventListener('click',function(e){var t=e.target;var a=t&&t.closest?t.closest('a[download]'):null;if(!a)return;"
    + "var href=a.href||'';if(href.indexOf('blob:')!==0&&href.indexOf('data:')!==0)return;"
    + "e.preventDefault();e.stopPropagation();var name=a.getAttribute('download')||'fichier';"
    + "fetch(href).then(function(r){return r.blob();}).then(function(b){var fr=new FileReader();"
    + "fr.onload=function(){try{SassNative.saveBase64(name,String(fr.result));}catch(x){}};fr.readAsDataURL(b);}).catch(function(){});"
    + "},true);})();";

  private WebView web;
  private String summary = null;
  private String deviceCode = null;
  private String entry = "index.html";

  private AssetManager assets() {
    return getAssets();
  }

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    entry = readEntry();
    web = new WebView(this);
    setContentView(web);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setSupportZoom(false);
    web.addJavascriptInterface(new Bridge(), "SassNative");
    web.setWebViewClient(new Client());
    web.setWebChromeClient(new WebChromeClient());
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
      getWindow().setStatusBarColor(0xFF14201A);
    }
    web.loadUrl(BASE + "gate.html");
  }

  private String readEntry() {
    try {
      String json = new String(readAsset("www/manifest.json"), "UTF-8");
      String e = new JSONObject(json).optString("entry", "index.html");
      if (e != null && e.length() > 0) return e;
    } catch (Exception ignored) {
    }
    return "index.html";
  }

  private byte[] readAsset(String path) throws IOException {
    InputStream in = assets().open(path);
    try {
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] buf = new byte[16384];
      int n;
      while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
      return out.toByteArray();
    } finally {
      try { in.close(); } catch (Exception ignored) { }
    }
  }

  private static String mimeOf(String path) {
    String p = path.toLowerCase(Locale.ROOT);
    if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
    if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript";
    if (p.endsWith(".css")) return "text/css";
    if (p.endsWith(".json")) return "application/json";
    if (p.endsWith(".svg")) return "image/svg+xml";
    if (p.endsWith(".png")) return "image/png";
    if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
    if (p.endsWith(".gif")) return "image/gif";
    if (p.endsWith(".ico")) return "image/x-icon";
    if (p.endsWith(".woff2")) return "font/woff2";
    if (p.endsWith(".woff")) return "font/woff";
    if (p.endsWith(".ttf")) return "font/ttf";
    if (p.endsWith(".mp3")) return "audio/mpeg";
    if (p.endsWith(".ogg")) return "audio/ogg";
    if (p.endsWith(".wav")) return "audio/wav";
    if (p.endsWith(".mp4")) return "video/mp4";
    if (p.endsWith(".webm")) return "video/webm";
    if (p.endsWith(".txt")) return "text/plain";
    return "application/octet-stream";
  }

  private WebResourceResponse serve(Uri uri) {
    if (uri == null || !HOST.equals(uri.getHost())) return null;
    String path = uri.getPath();
    if (path == null) return null;
    while (path.startsWith("/")) path = path.substring(1);
    if (path.length() == 0) path = "gate.html";
    String asset;
    if (path.startsWith("www/")) asset = path;
    else if (path.equals("gate.html") || path.equals("gate.js") || path.equals("gate.css") || path.equals("nacl.js") || path.equals("pub.js")) asset = "gate/" + path;
    else asset = null;
    Map<String, String> headers = new HashMap<String, String>();
    headers.put("Cache-Control", "no-cache");
    try {
      if (asset == null) throw new IOException("not found");
      byte[] body = readAsset(asset);
      return new WebResourceResponse(mimeOf(asset), "utf-8", 200, "OK", headers, new ByteArrayInputStream(body));
    } catch (Exception e) {
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers, new ByteArrayInputStream(new byte[0]));
    }
  }

  private void openExternal(String url) {
    try {
      Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
      i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      startActivity(i);
    } catch (Exception ignored) {
    }
  }

  private class Client extends WebViewClient {
    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
      return serve(request.getUrl());
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
      Uri u = request.getUrl();
      if (u == null) return true;
      String scheme = u.getScheme() == null ? "" : u.getScheme();
      if (("https".equals(scheme) || "http".equals(scheme)) && HOST.equals(u.getHost())) return false;
      if ("https".equals(scheme) || "http".equals(scheme)) {
        openExternal(u.toString());
        return true;
      }
      if ("blob".equals(scheme) || "data".equals(scheme) || "about".equals(scheme)) return false;
      return true;
    }

    @Override
    public void onPageFinished(WebView view, String url) {
      super.onPageFinished(view, url);
      if (summary != null && url != null && url.contains("/www/")) {
        String js = "window.__sassLicence=" + summary
          + ";try{window.dispatchEvent(new Event('sass:licence'));}catch(e){}" + DL_SHIM;
        view.evaluateJavascript(js, null);
      }
    }
  }

  private String computeDeviceCode() {
    if (deviceCode != null) return deviceCode;
    String guid = "";
    try {
      guid = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
    } catch (Exception ignored) {
    }
    String bios = Build.FINGERPRINT;
    String board = Build.BOARD;
    String cpu = Build.HARDWARE;
    String disk = Build.PRODUCT;
    String hex = sha256(join(guid, bios, board, cpu, disk)) + sha256(join(bios, board, cpu));
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < 16; i += 1) {
      int v = Integer.parseInt(hex.substring(i * 5, i * 5 + 5), 16) % ALPHABET.length();
      sb.append(ALPHABET.charAt(v));
    }
    String c = sb.toString();
    deviceCode = c.substring(0, 4) + "-" + c.substring(4, 8) + "-" + c.substring(8, 12) + "-" + c.substring(12, 16);
    return deviceCode;
  }

  private static String norm(String v) {
    if (v == null) return "";
    return v.toUpperCase(Locale.ROOT).replaceAll("[^0-9A-Z]", "");
  }

  private static String join(String... vals) {
    StringBuilder sb = new StringBuilder();
    for (String v : vals) {
      String n = norm(v);
      if (n.length() == 0) continue;
      if (sb.length() > 0) sb.append('|');
      sb.append(n);
    }
    return sb.toString();
  }

  private static String sha256(String text) {
    try {
      MessageDigest md = MessageDigest.getInstance("SHA-256");
      byte[] d = md.digest(text.getBytes("UTF-8"));
      StringBuilder sb = new StringBuilder();
      for (byte b : d) sb.append(String.format("%02x", b & 0xff));
      return sb.toString();
    } catch (Exception e) {
      throw new RuntimeException(e);
    }
  }

  private File stateFile() {
    return new File(getFilesDir(), "state.json");
  }

  private class Bridge {
    @JavascriptInterface
    public String appInfo() {
      String product = "";
      try {
        product = getString(getApplicationInfo().labelRes);
      } catch (Exception ignored) {
      }
      String version = "1.0.0";
      try {
        version = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
      } catch (Exception ignored) {
      }
      try {
        JSONObject o = new JSONObject();
        o.put("product", product);
        o.put("version", version);
        return o.toString();
      } catch (Exception e) {
        return "{\"product\":\"Application\",\"version\":\"1.0.0\"}";
      }
    }

    @JavascriptInterface
    public String deviceCode() {
      return computeDeviceCode();
    }

    @JavascriptInterface
    public String readState() {
      try {
        File f = stateFile();
        if (!f.exists()) return "{}";
        byte[] data = new byte[(int) f.length()];
        InputStream in = new java.io.FileInputStream(f);
        try {
          int off = 0;
          while (off < data.length) {
            int n = in.read(data, off, data.length - off);
            if (n < 0) break;
            off += n;
          }
        } finally {
          try { in.close(); } catch (Exception ignored) { }
        }
        return new String(data, "UTF-8");
      } catch (Exception e) {
        return "{}";
      }
    }

    @JavascriptInterface
    public void writeState(String json) {
      try {
        File tmp = new File(getFilesDir(), "state.json.tmp");
        OutputStream out = new FileOutputStream(tmp);
        try {
          out.write(String.valueOf(json).getBytes("UTF-8"));
        } finally {
          try { out.close(); } catch (Exception ignored) { }
        }
        File dst = stateFile();
        if (dst.exists()) dst.delete();
        tmp.renameTo(dst);
      } catch (Exception ignored) {
      }
    }

    @JavascriptInterface
    public void openApp(final String summaryJson) {
      runOnUiThread(new Runnable() {
        public void run() {
          summary = summaryJson;
          web.loadUrl(BASE + "www/" + entry);
        }
      });
    }

    @JavascriptInterface
    public void saveBase64(final String rawName, final String dataUrl) {
      final String result = doSave(rawName, dataUrl);
      runOnUiThread(new Runnable() {
        public void run() {
          Toast.makeText(MainActivity.this, result, Toast.LENGTH_LONG).show();
        }
      });
    }
  }

  private String doSave(String rawName, String dataUrl) {
    try {
      String name = String.valueOf(rawName).replace('\\', '_').replace('/', '_').replace("..", "_");
      if (name.length() == 0) name = "fichier";
      int comma = dataUrl.indexOf(',');
      if (comma < 0) return "Échec de l'enregistrement";
      String meta = dataUrl.substring(0, comma);
      String mime = "application/octet-stream";
      int c = meta.indexOf(':');
      int sc = meta.indexOf(';');
      if (c >= 0 && sc > c) mime = meta.substring(c + 1, sc);
      byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
      if (Build.VERSION.SDK_INT >= 29) {
        ContentValues cv = new ContentValues();
        cv.put(MediaStore.Downloads.DISPLAY_NAME, name);
        cv.put(MediaStore.Downloads.MIME_TYPE, mime);
        cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        cv.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
        if (uri == null) return "Échec de l'enregistrement";
        OutputStream out = getContentResolver().openOutputStream(uri);
        try {
          out.write(bytes);
        } finally {
          try { out.close(); } catch (Exception ignored) { }
        }
        cv.clear();
        cv.put(MediaStore.Downloads.IS_PENDING, 0);
        getContentResolver().update(uri, cv, null, null);
        return "Enregistré dans Téléchargements : " + name;
      }
      File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
      if (dir == null) dir = new File(getFilesDir(), "downloads");
      if (!dir.exists()) dir.mkdirs();
      File outFile = new File(dir, name);
      OutputStream out = new FileOutputStream(outFile);
      try {
        out.write(bytes);
      } finally {
        try { out.close(); } catch (Exception ignored) { }
      }
      return "Enregistré : " + outFile.getAbsolutePath();
    } catch (Exception e) {
      return "Échec de l'enregistrement : " + e.getMessage();
    }
  }
}
