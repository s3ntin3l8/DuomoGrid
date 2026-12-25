package dev.duomogrid.app

/** The desk address of one listing, opened by the share sheet through [MainActivity]. */
object DeskLink {
    /** The intent extra [MainActivity] reads. */
    const val EXTRA_LISTING_ID = "dev.duomogrid.app.LISTING_ID"

    private val ID = Regex("""[A-Za-z0-9_-]{1,64}""")

    /** The URL to load: the listing's when [listingId] is a plain id, the desk otherwise. Other apps can set the extra. */
    fun url(server: String, listingId: String?): String {
        val base = server.trimEnd('/') + "/"
        return if (listingId != null && ID.matches(listingId)) "$base#/listing/$listingId" else base
    }
}
