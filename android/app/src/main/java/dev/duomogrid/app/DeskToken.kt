package dev.duomogrid.app

import org.json.JSONObject

/** The script that hands the token to the desk as `localStorage["duomo.token"]`, so the desk uses bearer mode. */
object DeskToken {
    const val KEY = "duomo.token"

    /** Sets the token before the desk's own scripts run. Only ever registered for the paired origin. */
    fun documentStartScript(token: String): String =
        "try { localStorage.setItem(${JSONObject.quote(KEY)}, ${JSONObject.quote(token)}); } catch (e) {}"

    /**
     * For a WebView without document-start scripts: set the token after load and reload once if it was missing or
     * different, so the desk starts again in bearer mode. Only ever run on the paired origin.
     */
    fun afterLoadScript(token: String): String {
        val key = JSONObject.quote(KEY)
        val value = JSONObject.quote(token)
        return "(function(){try{if(localStorage.getItem($key)!==$value){localStorage.setItem($key,$value);" +
            "location.reload();}}catch(e){}})();"
    }
}
