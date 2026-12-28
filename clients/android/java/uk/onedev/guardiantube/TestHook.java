// SPDX-License-Identifier: GPL-3.0-only
package uk.onedev.guardiantube;

import android.content.Context;
import android.util.Log;
import dev.cobalt.coat.javabridge.CobaltJavaScriptAndroidObject;
import dev.cobalt.coat.javabridge.CobaltJavaScriptInterface;
import java.io.File;
import java.io.FileInputStream;

/** Only in builds made with tools/build-android --test: lets tools/android-run evaluate a script in the page. */
public final class TestHook implements CobaltJavaScriptAndroidObject {
  private final File command;

  TestHook(Context context) {
    command = new File(context.getFilesDir(), "gt-test.js");
  }

  @Override
  public String getJavaScriptInterfaceName() {
    return "GuardianTubeTest";
  }

  /** The script waiting in files/gt-test.js, once, else null. */
  @CobaltJavaScriptInterface
  public String next() throws Exception {
    if (!command.exists()) return null;
    byte[] bytes = new byte[(int) command.length()];
    try (FileInputStream in = new FileInputStream(command)) {
      int at = 0;
      for (int n; at < bytes.length && (n = in.read(bytes, at, bytes.length - at)) > 0; ) at += n;
    }
    command.delete();
    return new String(bytes, "UTF-8");
  }

  @CobaltJavaScriptInterface
  public void answer(String text) {
    for (int at = 0, part = 0; at < text.length() || part == 0; at += 3000, part++) {
      Log.i("GuardianTubeTest", part + (at + 3000 >= text.length() ? " end " : " more ") + text.substring(at, Math.min(text.length(), at + 3000)));
    }
  }
}
