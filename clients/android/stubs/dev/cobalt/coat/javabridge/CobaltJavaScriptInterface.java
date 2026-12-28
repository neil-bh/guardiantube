// SPDX-License-Identifier: GPL-3.0-only
// Compile-time stand-in for the annotation of the same name in the upstream package. Not packed.
package dev.cobalt.coat.javabridge;

import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;

@Retention(RetentionPolicy.RUNTIME)
public @interface CobaltJavaScriptInterface {}
