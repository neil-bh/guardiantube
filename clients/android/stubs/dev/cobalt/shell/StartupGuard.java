// SPDX-License-Identifier: GPL-3.0-only
// Compile-time stand-in for the class of the same name in the upstream package. Not packed.
package dev.cobalt.shell;

public class StartupGuard {
  public static StartupGuard getInstance() { return null; }
  public void disarm() {}
}
