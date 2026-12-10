package io.github.beppe2880.opencodemobile.feature.chat

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable

/**
 * The system photo and file pickers. Picked files become `data:` URI attachments, which the
 * server accepts inline; large photos are downscaled and other files are capped in size.
 */
@Stable
internal interface AttachmentPicker {
    fun pickPhotos()

    fun pickFiles()

    /** True when [takePhoto] can open a camera on this device. */
    val canTakePhoto: Boolean get() = false

    /** Takes a photo with the system camera app and attaches it like a picked one. */
    fun takePhoto() {}
}

/** [onRead] gets one result per read: the files it could take, and how many it could not. */
@Composable
internal expect fun rememberAttachmentPicker(onRead: (AttachmentReadResult) -> Unit): AttachmentPicker

internal object AttachmentLimits {
    const val MAX_BYTES = 10 * 1024 * 1024
    const val MAX_IMAGE_SIDE = 2048
    const val KEEP_IMAGE_BYTES = 1536 * 1024
    const val JPEG_QUALITY = 85
    const val MAX_PICKED = 5
}
