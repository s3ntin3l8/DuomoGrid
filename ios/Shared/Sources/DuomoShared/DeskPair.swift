import Foundation

/// Fetches the ingest token from a signed-in desk page on the paired origin and parses the result.
public enum DeskPair {
    /// Runs inside the desk page on the paired origin via `callAsyncJavaScript`.
    /// Never sends an `Authorization` header in proxy mode, because any `Authorization` header
    /// routes `/auth/pair` through the token path instead of the forward-auth proxy.
    public static let script = """
        if (window.location.origin !== server) return { ok: false };
        const sessionResponse = await fetch("/auth/session", { signal: AbortSignal.timeout(3000) });
        const session = sessionResponse.ok ? await sessionResponse.json() : { mode: "token" };
        const token = localStorage.getItem(\(DeskToken.literal(DeskToken.key))) || "";
        const headers = session.mode === "proxy" || !token ? {} : { authorization: `Bearer ${token}` };
        const response = await fetch("/auth/pair", { method: "POST", headers, signal: AbortSignal.timeout(3000) });
        if (!response.ok) return { ok: false, status: response.status };
        const body = await response.json();
        const ingestToken = String(body.ingestToken ?? "");
        if (!ingestToken) return { ok: false, status: response.status };
        return { ok: true, ingestToken };
        """
}

public enum PairResult: Equatable, Sendable {
    case token(String)
    case failed(status: Int?)

    public init(from value: Any?) {
        guard let dict = value as? [String: Any],
              let ok = dict["ok"] as? Bool
        else {
            self = .failed(status: nil)
            return
        }
        if ok {
            if let token = dict["ingestToken"] as? String, !token.isEmpty {
                self = .token(token)
            } else {
                self = .failed(status: nil)
            }
        } else {
            self = .failed(status: dict["status"] as? Int)
        }
    }
}
