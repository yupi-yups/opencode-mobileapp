package io.github.beppe2880.opencodemobile.feature.settings.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.widget.Toast
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.FileProvider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Serves downloaded updates to the system installer. */
internal class AppUpdateFileProvider : FileProvider()

// Outlives the update sheet, which may close while the APK downloads.
private val updateScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
private var downloading = false

@Composable
internal actual fun rememberApkInstaller(): (String) -> Boolean {
    val context = LocalContext.current.applicationContext
    return remember(context) {
        { url ->
            if (!url.substringBefore('?').endsWith(".apk")) {
                false
            } else {
                install(context, url)
                true
            }
        }
    }
}

private fun install(context: Context, url: String) {
    // Android asks once per app before it may install others; send the person to that switch.
    if (!context.packageManager.canRequestPackageInstalls()) {
        Toast.makeText(context, "Permite instalar apps desde OpenCode Mobile+ y vuelve a tocar Actualizar", Toast.LENGTH_LONG).show()
        val settings = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { context.startActivity(settings) }
        return
    }
    if (downloading) return
    downloading = true
    Toast.makeText(context, "Descargando actualización…", Toast.LENGTH_SHORT).show()
    updateScope.launch {
        try {
            val apk = withContext(Dispatchers.IO) { download(context, url) }
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.app-updates", apk)
            val intent = Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
        } catch (e: IOException) {
            Toast.makeText(context, "No se pudo descargar la actualización", Toast.LENGTH_LONG).show()
        } catch (e: RuntimeException) {
            Toast.makeText(context, "No se pudo abrir el instalador", Toast.LENGTH_LONG).show()
        } finally {
            downloading = false
        }
    }
}

/** Downloads [url] (GitHub redirects to its file host) into the cache folder the provider serves. */
private fun download(context: Context, url: String): File {
    val dir = File(context.cacheDir, "app-updates").apply { mkdirs() }
    dir.listFiles()?.forEach { it.delete() }
    val target = File(dir, "update.apk")
    var address = URL(url)
    repeat(5) {
        val connection = address.openConnection() as HttpURLConnection
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 20_000
        connection.readTimeout = 60_000
        connection.setRequestProperty("User-Agent", "opencode-mobile")
        try {
            when (val code = connection.responseCode) {
                in 300..399 -> {
                    val next = connection.getHeaderField("Location") ?: throw IOException("Redirect without location")
                    address = URL(address, next)
                }
                in 200..299 -> {
                    connection.inputStream.use { input -> target.outputStream().use { input.copyTo(it) } }
                    if (target.length() == 0L) throw IOException("Empty download")
                    return target
                }
                else -> throw IOException("HTTP $code")
            }
        } finally {
            connection.disconnect()
        }
    }
    throw IOException("Too many redirects")
}
