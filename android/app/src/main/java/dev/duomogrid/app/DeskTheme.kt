package dev.duomogrid.app

/**
 * Tells the app the desk's theme: posts the `theme-color` of the page to [LISTENER_NAME] whenever the desk sets its
 * `data-theme` or that colour, and an empty string while the page has no theme. Only ever run on the paired origin.
 */
object DeskTheme {
    const val LISTENER_NAME = "duomoTheme"

    val SCRIPT: String = """
        (function() {
          if (window.duomoThemeWatched) return;
          window.duomoThemeWatched = true;
          function report() {
            try {
              var meta = document.querySelector('meta[name="theme-color"]');
              var themed = document.documentElement && document.documentElement.getAttribute("data-theme");
              $LISTENER_NAME.postMessage((themed && meta && meta.getAttribute("content")) || "");
            } catch (e) {}
          }
          new MutationObserver(report).observe(document, {
            subtree: true, attributes: true, attributeFilter: ["data-theme", "content"]
          });
          if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", report);
          else report();
        })();
    """.trimIndent()
}
