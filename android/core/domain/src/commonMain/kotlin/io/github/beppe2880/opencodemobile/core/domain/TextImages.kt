package io.github.beppe2880.opencodemobile.core.domain

/**
 * Images on the server named by path in an assistant reply ("saved it to /root/shot.png"),
 * shown under the reply like the images a tool read. Their cards are fetched through
 * [ChatRepository.toolFileData] with a call id of [callId], read from the server by path.
 */
object TextImages {
    /** Call ids of text images start with this; no tool call id does. */
    const val CALL_PREFIX = "text-images:"

    /** At most this many images per reply. */
    const val MAX_PER_TEXT = 6

    private const val EXT = "png|jpe?g|webp|gif|bmp"

    /** Absolute paths ending in an image extension, delimited by spaces, quotes, brackets or punctuation. */
    private val PATH = Regex(
        """(?:^|[\s"'`(\[=:>*])(/[^\s"'`<>()|;,*\[\]]*?\.(?:$EXT))(?=$|[\s"'`)\],;:!?<*]|\.(?:\s|$))""",
        RegexOption.IGNORE_CASE,
    )

    /** Quoted absolute paths, which may contain spaces: "/root/my photo.png". */
    private val QUOTED = Regex("""(["'`])(/[^"'`\n]*?\.(?:$EXT))\1""", RegexOption.IGNORE_CASE)

    fun callId(partKey: String): String = CALL_PREFIX + partKey

    fun partKey(callId: String): String? = callId.takeIf { it.startsWith(CALL_PREFIX) }?.removePrefix(CALL_PREFIX)

    /** Image paths named in [text], in order, without duplicates. */
    fun paths(text: String): List<String> {
        if (text.isBlank() || !text.contains('/')) return emptyList()
        val out = ArrayList<String>()
        QUOTED.findAll(text).forEach { m -> m.groupValues[2].let { if (it !in out) out += it } }
        PATH.findAll(text).forEach { m ->
            val path = m.groupValues[1]
            if (path.startsWith("//") || out.any { it.startsWith(path) || path.startsWith(it) }) return@forEach
            out += path
        }
        return out.take(MAX_PER_TEXT)
    }

    /** The images named in [text], as files to fetch from the server by path. */
    fun files(text: String): List<ToolFile> = paths(text).map { ToolFile(uri = it, mime = mimeOf(it), name = it) }

    fun mimeOf(path: String): String = when (path.substringAfterLast('.').lowercase()) {
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "gif" -> "image/gif"
        "webp" -> "image/webp"
        "bmp" -> "image/bmp"
        else -> "application/octet-stream"
    }
}
