// SPDX-License-Identifier: GPL-3.0-only
package uk.onedev.guardiantube;

import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.DialogInterface;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.KeyEvent;
import android.widget.TextView;
import dev.cobalt.coat.javabridge.CobaltJavaScriptAndroidObject;
import dev.cobalt.coat.javabridge.CobaltJavaScriptInterface;
import dev.cobalt.shell.StartupGuard;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Collections;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * The app's side of GuardianTube: hands the packaged script to the page before any of YouTube's own scripts run,
 * and keeps the screen covered, with the remote's keys going nowhere, until the page has shown the filter is on.
 */
public final class Guard implements CobaltJavaScriptAndroidObject {
  private static final String TAG = "GuardianTube";
  private static final String ASSETS = "guardiantube/";
  private static final int SLOW_MS = 60000;
  private static final int MAX_BYTES = 16 * 1024 * 1024;
  private static final String STARTING = "GuardianTube is starting…";
  private static final String SLOW = "GuardianTube is still waiting for YouTube. Check the internet connection, "
      + "or press Back, then open GuardianTube again.";
  private static final String STOPPED = "GuardianTube could not start, so YouTube is not shown. Press Back, then open "
      + "GuardianTube again. If this stays, turn the TV off and on again at the wall.";

  private static volatile Guard current;

  private final Context context;
  private final Handler main = new Handler(Looper.getMainLooper());
  private final ExecutorService network = Executors.newFixedThreadPool(2);
  private final Map<String, String> answers = new ConcurrentHashMap<>();
  private Dialog cover; // main thread only; null = YouTube is showing
  private TextView words;
  private String[] origins;

  private Guard(Context context) {
    this.context = context.getApplicationContext();
  }

  // ---- Called from the upstream activity (tools/build-android puts these calls in) ----

  /**
   * End of onCreate: nothing of YouTube is seen, and no key reaches it, until the filter is on. This is a window of its
   * own because upstream gives the activity's window to the browser, which draws over any view put there.
   */
  public static void cover(final Activity activity) {
    Guard guard = of(activity);
    TextView view = new TextView(activity);
    view.setBackgroundColor(Color.rgb(0x0b, 0x15, 0x13));
    view.setTextColor(Color.WHITE);
    view.setTextSize(24);
    view.setGravity(Gravity.CENTER);
    int side = activity.getResources().getDisplayMetrics().widthPixels / 8;
    view.setPadding(side, 0, side, 0);
    Dialog dialog = new Dialog(activity, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
    dialog.setCancelable(false);
    dialog.setContentView(view);
    dialog.setOnKeyListener(new DialogInterface.OnKeyListener() {
      @Override public boolean onKey(DialogInterface d, int key, KeyEvent event) {
        return swallows(activity, event);
      }
    });
    guard.cover = dialog;
    guard.words = view;
    guard.starting();
    dialog.show();
  }

  /** Where upstream lists the objects the page may call. */
  public static void register(Activity activity, List<Object> objects) {
    objects.add(of(activity));
    // TEST-HOOK
  }

  /** The only pages that may call those objects. */
  public static List<String> pages() {
    return new ArrayList<String>(Collections.singletonList("https://www.youtube.com"));
  }

  /** First thing for every key, in the activity and in the cover: true = the key goes no further. */
  public static boolean swallows(Activity activity, KeyEvent event) {
    Guard guard = current;
    if (guard != null && guard.cover == null) return false;
    int key = event.getKeyCode();
    if (key == KeyEvent.KEYCODE_VOLUME_UP || key == KeyEvent.KEYCODE_VOLUME_DOWN || key == KeyEvent.KEYCODE_VOLUME_MUTE) return false;
    if (key == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP) activity.finish();
    return true;
  }

  private static synchronized Guard of(Activity activity) {
    if (current == null) current = new Guard(activity);
    return current;
  }

  private final Runnable slow = new Runnable() {
    @Override public void run() {
      if (cover == null) return;
      StartupGuard.getInstance().disarm(); // upstream would crash the app here, taking the message with it
      words.setText(SLOW);
    }
  };

  private void starting() {
    words.setText(STARTING);
    main.removeCallbacks(slow);
    main.postDelayed(slow, SLOW_MS);
  }

  // ---- Called from the page ----

  @Override
  public String getJavaScriptInterfaceName() {
    return "GuardianTubeApp";
  }

  /** The filter and TizenTube, from inside the package. */
  @CobaltJavaScriptInterface
  public String script() throws IOException {
    return asset("script.js");
  }

  /** boot.js found the filter in place. `error` is "undefined" or what stopped a later part of the script. */
  @CobaltJavaScriptInterface
  public void running(String error) {
    Log.i(TAG, "filter on; script error: " + error);
    main.post(new Runnable() {
      @Override public void run() {
        main.removeCallbacks(slow);
        if (cover == null) return;
        cover.dismiss();
        cover = null;
      }
    });
  }

  /** boot.js did not find the filter: it has already emptied the page. */
  @CobaltJavaScriptInterface
  public void failed(String error) {
    Log.e(TAG, "filter NOT on, YouTube stopped: " + error);
    main.post(new Runnable() {
      @Override public void run() {
        main.removeCallbacks(slow);
        StartupGuard.getInstance().disarm();
        if (cover != null) words.setText(STOPPED);
        else System.exit(1); // a page that had the filter was replaced by one that has not: end the app
      }
    });
  }

  @CobaltJavaScriptInterface
  public void log(String text) {
    Log.w(TAG, text);
  }

  /**
   * YouTube's page may only talk to YouTube, so requests to GuardianTube's own two addresses go through here.
   * The answer is collected with fetched(id).
   */
  @CobaltJavaScriptInterface
  public void fetch(final String id, final String url, final String method, final String type, final String body) {
    network.execute(new Runnable() {
      @Override public void run() {
        String answer;
        try {
          answer = request(url, method, type, body);
        } catch (Exception e) {
          Log.w(TAG, "request failed: " + e.getClass().getSimpleName());
          answer = "{\"status\":0}";
        }
        answers.put(id, answer);
      }
    });
  }

  /** {status, retryAfter, type, body} as JSON once it is there, else null. Given out once. */
  @CobaltJavaScriptInterface
  public String fetched(String id) {
    return answers.remove(id);
  }

  private String request(String address, String method, String type, String body) throws Exception {
    URL url = new URL(address);
    if (!allowed(url)) throw new SecurityException("not a GuardianTube address");
    HttpURLConnection connection = (HttpURLConnection) url.openConnection();
    try {
      connection.setInstanceFollowRedirects(false);
      connection.setConnectTimeout(15000);
      connection.setReadTimeout(20000);
      connection.setRequestProperty("User-Agent", "GuardianTube-Android");
      connection.setRequestMethod("POST".equals(method) ? "POST" : "GET");
      if ("POST".equals(method)) {
        connection.setDoOutput(true);
        connection.setRequestProperty("Content-Type", type);
        connection.getOutputStream().write(body.getBytes("UTF-8"));
      }
      int status = connection.getResponseCode();
      InputStream in = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
      JSONObject answer = new JSONObject();
      answer.put("status", status);
      answer.put("retryAfter", connection.getHeaderField("Retry-After"));
      answer.put("type", connection.getContentType());
      answer.put("body", in == null ? "" : read(in));
      return answer.toString();
    } finally {
      connection.disconnect();
    }
  }

  private synchronized boolean allowed(URL url) throws IOException {
    if (origins == null) origins = asset("origins.txt").trim().split("\\s+");
    if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null) return false;
    for (String origin : origins) {
      if (origin.equals("https://" + url.getAuthority())) return true;
    }
    return false;
  }

  private String asset(String name) throws IOException {
    try (InputStream in = context.getAssets().open(ASSETS + name)) {
      return read(in);
    }
  }

  private static String read(InputStream in) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] block = new byte[65536];
    for (int n; (n = in.read(block)) > 0; ) {
      out.write(block, 0, n);
      if (out.size() > MAX_BYTES) throw new IOException("too large");
    }
    return out.toString("UTF-8");
  }
}
