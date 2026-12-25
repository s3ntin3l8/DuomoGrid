package dev.duomogrid.app

/** What a file input asks for, as the MIME types the system picker understands. */
data class AcceptedTypes(val mimeTypes: List<String>) {
    /** The one type of the picker intent; with several, they also go into `EXTRA_MIME_TYPES`. */
    val intentType: String
        get() = mimeTypes.singleOrNull()
            ?: mimeTypes.map { it.substringBefore('/') }.distinct().singleOrNull()?.let { "$it/*" }
            ?: "*/*"

    /** The camera app writes a JPEG, so it is offered only when the input takes one. */
    val takesPhoto: Boolean get() = mimeTypes.any { it == "image/jpeg" || it == "image/*" || it == "*/*" }

    companion object {
        private val EXTENSIONS = mapOf(
            ".pdf" to "application/pdf",
            ".jpg" to "image/jpeg",
            ".jpeg" to "image/jpeg",
            ".png" to "image/png",
            ".webp" to "image/webp",
        )

        /**
         * [accept] is `FileChooserParams.acceptTypes`: the `accept` attribute, which a WebView hands over split or
         * whole, holding MIME types or extensions. Nothing usable means any file.
         */
        fun of(accept: Array<String>?): AcceptedTypes {
            val types = accept.orEmpty()
                .flatMap { it.split(',') }
                .map { it.trim().lowercase() }
                .mapNotNull { if (it.startsWith(".")) EXTENSIONS[it] else it.takeIf { type -> '/' in type } }
                .distinct()
            return AcceptedTypes(types.ifEmpty { listOf("*/*") })
        }
    }
}
