package dev.duomogrid.app

import org.json.JSONObject

/** What the desk says to the app. */
enum class DeskMessage(val type: String) {
    /** The desk itself is on screen, past every sign-in card. */
    READY("ready"),

    /** A sign-in card of the desk is on screen instead. */
    GATE("gate"),

    /** The user wants another server or token. */
    CHANGE_CONNECTION("changeConnection"),
}

/** The desk's bridge: it posts to [LISTENER_NAME], and the app answers with a `duomo:app` event. */
object DeskApp {
    const val LISTENER_NAME = "duomoApp"

    /** Null for anything that is not one of the messages. */
    fun parse(message: String?): DeskMessage? {
        val type = try {
            JSONObject(message ?: return null).opt("type") as? String
        } catch (e: Exception) {
            null
        }
        return DeskMessage.entries.firstOrNull { it.type == type }
    }

    /**
     * The answer. It does nothing on another origin than [server]'s, should the page have changed since the app
     * looked. It never holds the token.
     */
    fun script(server: String, version: String, waiting: Int): String {
        val detail = JSONObject()
            .put("platform", "android")
            .put("version", version)
            .put("server", server)
            .put("waiting", waiting)
        val origin = JSONObject.quote(Origins.of(server).orEmpty())
        return "(function(){if(location.origin!==$origin)return;" +
            "window.dispatchEvent(new CustomEvent(\"duomo:app\",{detail:$detail}));})();"
    }
}
