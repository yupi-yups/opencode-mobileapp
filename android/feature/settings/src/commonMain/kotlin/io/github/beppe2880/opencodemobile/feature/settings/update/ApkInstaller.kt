package io.github.beppe2880.opencodemobile.feature.settings.update

import androidx.compose.runtime.Composable

/**
 * Downloads and installs an APK update inside the app; returns false when it does not handle
 * the link (not an APK, or a platform without installs), so it opens in the browser instead.
 */
@Composable
internal expect fun rememberApkInstaller(): (String) -> Boolean
