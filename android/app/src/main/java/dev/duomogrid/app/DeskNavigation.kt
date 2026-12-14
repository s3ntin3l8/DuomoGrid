package dev.duomogrid.app

/** Navigation rules for the desk WebView. */
object DeskNavigation {
    /**
     * Whether a main-frame navigation should open in the system browser instead of staying in the WebView.
     *
     * Non-http(s) schemes (`mailto:`, `tel:`, `intent:`, ...) always open outside. An http(s) navigation opens
     * outside only when the user follows a non-redirect link from the paired server to another origin (such as a
     * portal listing or photo). HTTP redirects (`isRedirect == true`) and navigation on a sign-in site stay in the
     * WebView so a forward-auth flow keeps its cookies and returns to the server's callback; client-side redirects
     * (meta refresh or JS navigation) from the paired server are not marked as `isRedirect` and would open outside.
     */
    fun opensOutside(server: String, current: String?, target: String, isRedirect: Boolean): Boolean {
        if (Origins.of(target) == null) return true
        if (isRedirect) return false
        return Origins.same(current, server) && !Origins.same(target, server)
    }
}
