package dev.duomogrid.app

import android.content.Context
import android.net.Uri
import androidx.core.content.FileProvider
import java.io.File

/**
 * The files in the app's cache that another app may be handed: camera photos, opened PDFs and exports. The directory names
 * are those in `res/xml/file_paths.xml`.
 */
object SharedCache {
    const val CAMERA = "camera"
    const val PDF = "pdf"
    const val EXPORT = "export"
    private const val MAX_AGE_MS = 24L * 60 * 60 * 1000

    fun newFile(cacheDir: File, directory: String, name: String): File =
        File(File(cacheDir, directory).apply { mkdirs() }, name)

    fun uri(context: Context, file: File): Uri =
        FileProvider.getUriForFile(context, "${context.packageName}.files", file)

    /** Deletes what is older than a day. Run at start. */
    fun prune(cacheDir: File, now: Long = System.currentTimeMillis()) {
        for (directory in listOf(CAMERA, PDF, EXPORT)) {
            File(cacheDir, directory).listFiles()
                ?.filter { now - it.lastModified() > MAX_AGE_MS }
                ?.forEach { it.delete() }
        }
    }
}
