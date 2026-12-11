@file:Suppress("UNCHECKED_CAST", "USELESS_CAST", "INAPPLICABLE_JVM_NAME", "UNUSED_ANONYMOUS_PARAMETER", "SENSELESS_COMPARISON", "NAME_SHADOWING", "UNNECESSARY_NOT_NULL_ASSERTION")
package uts.sdk.modules.utsExportDownload

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.provider.MediaStore
import java.io.File
import java.io.FileInputStream
import java.io.OutputStream
import io.dcloud.uniapp.*
import io.dcloud.uniapp.extapi.*
import io.dcloud.uniappxv.runtime.*
import io.dcloud.uts.*
import io.dcloud.uts.Map
import io.dcloud.uts.Set
import io.dcloud.uts.UTSAndroid
import io.dcloud.uts.autoregister.UTSAutoRegister

typealias ExportFileToDownloads = (sourcePath: String, displayName: String, subDir: String) -> String

/**
 * 把应用私有目录下的文件复制到公共 Download 子目录。
 * Android 10+ 使用 MediaStore.Downloads，无需「所有文件访问权限」。
 * Android 9 及以下返回空字符串，由调用方回退到应用私有目录。
 */
val exportFileToDownloads: ExportFileToDownloads = fun(sourcePath: String, displayName: String, subDir: String): String {
    if (Build.VERSION.SDK_INT < 29) {
        return ""
    }
    try {
        val context = UTSAndroid.getAppContext() as Context
        val resolver = context.contentResolver
        val values = ContentValues()
        values.put(MediaStore.Downloads.DISPLAY_NAME, displayName)
        values.put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream")
        val relative = if (subDir.length > 0) "Download/$subDir" else "Download"
        values.put(MediaStore.Downloads.RELATIVE_PATH, relative)
        values.put(MediaStore.Downloads.IS_PENDING, 1)

        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
        if (uri == null) {
            console.error("[uts-export-download] MediaStore insert failed")
            return ""
        }

        var input: FileInputStream? = null
        var output: OutputStream? = null
        try {
            output = resolver.openOutputStream(uri)
            if (output == null) {
                resolver.delete(uri, null, null)
                return ""
            }
            input = FileInputStream(File(sourcePath))
            val buffer = ByteArray(8192)
            var count = input.read(buffer)
            while (count > 0) {
                output.write(buffer, 0, count)
                count = input.read(buffer)
            }
            output.flush()

            values.clear()
            values.put(MediaStore.Downloads.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            return uri.toString()
        } catch (e: Throwable) {
            resolver.delete(uri, null, null)
            console.error("[uts-export-download] copy failed", e)
            return ""
        } finally {
            input?.close()
            output?.close()
        }
    } catch (e: Throwable) {
        console.error("[uts-export-download] unexpected error", e)
        return ""
    }
}

open class UniUTSMethodRegister {
    companion object {
        @UTSAutoRegister
        fun registerUTSMethod(): Unit {
            UTSBridge.registerUTSMethod("uts-export-download", fun(methodId: Number, params: kotlin.Array<Any?>): Any? {
                when (methodId) {
                    0 -> {
                        when (params.size) {
                            3 -> return exportFileToDownloads(params[0] as String, params[1] as String, params[2] as String)
                            else -> throw UTSError("exportFileToDownloads parameters length error, got " + params.size + " parameters")
                        }
                    }
                    else -> throw UTSError("methodId " + methodId + " not found in module uts-export-download")
                }
            })
        }
    }
}
