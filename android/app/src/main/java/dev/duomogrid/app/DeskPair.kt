package dev.duomogrid.app

import org.json.JSONObject

/**
 * Runs the `pairFromPage` logic inside the desk page and posts the JSON result back to [LISTENER_NAME].
 * Only ever evaluated on the paired origin when the stored token is empty.
 */
object DeskPair {
    const val LISTENER_NAME = "duomoPair"

    val SCRIPT: String = """
        (async function() {
          try {
            const sessionResponse = await fetch("/auth/session", { signal: AbortSignal.timeout(3000) });
            const session = sessionResponse.ok ? await sessionResponse.json() : { mode: "token" };
            const token = localStorage.getItem(${JSONObject.quote(DeskToken.KEY)}) || "";
            const headers = session.mode === "proxy" || !token ? {} : { authorization: `Bearer ${'$'}{token}` };
            const response = await fetch("/auth/pair", { method: "POST", headers, signal: AbortSignal.timeout(3000) });
            let result;
            if (!response.ok) {
              result = { ok: false, status: response.status };
            } else {
              const body = await response.json();
              const ingestToken = String(body.ingestToken ?? "");
              result = ingestToken ? { ok: true, ingestToken } : { ok: false, status: response.status };
            }
            $LISTENER_NAME.postMessage(JSON.stringify(result));
          } catch (e) {
            try {
              $LISTENER_NAME.postMessage(JSON.stringify({ ok: false }));
            } catch (_) {}
          }
        })();
    """.trimIndent()
}
