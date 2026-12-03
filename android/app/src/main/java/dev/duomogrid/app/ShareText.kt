package dev.duomogrid.app

/**
 * The portal apps and Chrome share only `ACTION_SEND` / `text/plain`. ImmoScout24 wraps the URL in prose, Immowelt
 * and Chrome send it bare. The first `http(s)://` URL in `EXTRA_TEXT` is the exposé; `EXTRA_SUBJECT`, `EXTRA_TITLE`
 * and `ClipData` are ignored (Chrome's title can be a bot-check page's title, its ClipData a preview image).
 */
object ShareText {
    private val URL = Regex("""https?://[^\s<>"']+""", RegexOption.IGNORE_CASE)

    fun firstUrl(text: String?): String? {
        if (text.isNullOrBlank()) return null
        val match = URL.find(text)?.value ?: return null
        // Prose may end a sentence right after the link.
        return match.trimEnd('.', ',', ';', ':', '!', '?', ')', ']').ifEmpty { null }
    }
}
