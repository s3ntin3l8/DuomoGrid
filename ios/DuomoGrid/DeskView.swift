import DuomoShared
import SwiftUI
import UIKit
import WebKit

struct DeskScreen: View {
    let pairing: Pairing
    @Binding var listingId: String?
    let onPaired: (Pairing) -> Void
    let editPairing: () -> Void

    @State private var failure: String?
    @State private var pairNotice: String?
    @State private var reload = 0

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(URL(string: pairing.server)?.host() ?? pairing.server)
                    .font(.footnote)
                    .lineLimit(1)
                Spacer()
                Button("Pairing", action: editPairing)
                    .font(.footnote)
            }
            .padding(.horizontal)
            .padding(.vertical, 6)
            if let pairNotice {
                Text(pairNotice)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal)
                    .padding(.bottom, 6)
            }
            ZStack {
                DeskView(
                    pairing: pairing,
                    listingId: $listingId,
                    failure: $failure,
                    pairNotice: $pairNotice,
                    onPaired: onPaired
                )
                .id(reload)
                if let failure {
                    VStack(spacing: 12) {
                        Text(failure).multilineTextAlignment(.center)
                        Button("Retry") {
                            self.failure = nil
                            reload += 1
                        }
                        .buttonStyle(.borderedProminent)
                    }
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Color(.systemBackground))
                }
            }
        }
        .id(pairing.server + pairing.token)
    }
}

/// The desk from the paired server. It gets the token as `localStorage["duomo.token"]` on that origin only.
private struct DeskView: UIViewRepresentable {
    let pairing: Pairing
    @Binding var listingId: String?
    @Binding var failure: String?
    @Binding var pairNotice: String?
    let onPaired: (Pairing) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(
            server: pairing.server,
            needsToken: pairing.token.isEmpty,
            onPaired: onPaired,
            onPairNotice: { pairNotice = $0 },
            failed: { failure = $0 }
        )
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        if !pairing.token.isEmpty {
            configuration.userContentController.addUserScript(WKUserScript(
                source: DeskToken.script(for: pairing), injectionTime: .atDocumentStart, forMainFrameOnly: true
            ))
        }
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.allowsBackForwardNavigationGestures = true
        if let url = URL(string: pairing.server + "/") { view.load(URLRequest(url: url)) }
        return view
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        guard let listingId else { return }
        // The desk at the address of that listing.
        if let url = DeskLink.deskURL(server: pairing.server, listingId: listingId) {
            uiView.load(URLRequest(url: url))
        }
        DispatchQueue.main.async { self.listingId = nil }
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        private let server: String
        private let needsToken: Bool
        private let onPaired: (Pairing) -> Void
        private let onPairNotice: (String) -> Void
        private let failed: (String) -> Void
        private var pairInFlight = false
        private var pairStopped = false

        init(
            server: String,
            needsToken: Bool,
            onPaired: @escaping (Pairing) -> Void,
            onPairNotice: @escaping (String) -> Void,
            failed: @escaping (String) -> Void
        ) {
            self.server = server
            self.needsToken = needsToken
            self.onPaired = onPaired
            self.onPairNotice = onPairNotice
            self.failed = failed
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            guard needsToken, !pairStopped, !pairInFlight,
                  Origins.origin(of: webView.url) == server
            else { return }
            pairInFlight = true
            Task { @MainActor [weak self, weak webView] in
                defer { self?.pairInFlight = false }
                guard let self, let webView,
                      Origins.origin(of: webView.url) == self.server
                else { return }
                let raw = try? await webView.callAsyncJavaScript(
                    DeskPair.script, arguments: ["server": self.server], in: nil, contentWorld: .page
                )
                switch PairResult(from: raw) {
                case .token(let token):
                    let updated = Pairing(server: self.server, token: token)
                    do {
                        try AppGroup.keychain.save(updated)
                        self.pairStopped = true
                        self.onPaired(updated)
                    } catch {
                        self.pairStopped = true
                        self.onPairNotice(String(
                            localized: "Signed in, but the token could not be stored in the Keychain. Enter the token under Pairing."
                        ))
                    }
                case .failed(let status):
                    self.pairStopped = true
                    if let status {
                        self.onPairNotice(String(
                            localized: "Signed in, but the server did not hand out its token (\(status)). Enter the token under Pairing."
                        ))
                    } else {
                        self.onPairNotice(String(
                            localized: "Signed in, but the server did not hand out its token. Enter the token under Pairing."
                        ))
                    }
                }
            }
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction
        ) async -> WKNavigationActionPolicy {
            guard let url = navigationAction.request.url,
                  navigationAction.targetFrame?.isMainFrame == true
            else { return .allow }
            let scheme = url.scheme?.lowercased()
            // A link on the desk that leaves the server opens outside. Redirects stay here, so a sign-in in front
            // of the server still works; the token script ignores every other origin.
            let leavesDesk = navigationAction.navigationType == .linkActivated
                && Origins.origin(of: webView.url) == server
                && Origins.origin(of: url) != server
            if leavesDesk || (scheme != "http" && scheme != "https" && scheme != "about" && scheme != "blob") {
                await UIApplication.shared.open(url)
                return .cancel
            }
            return .allow
        }

        /// `target="_blank"`: the desk's links to an exposé and to a picture.
        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            if let url = navigationAction.request.url { UIApplication.shared.open(url) }
            return nil
        }

        func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation!,
            withError error: Error
        ) {
            if (error as NSError).code == NSURLErrorCancelled { return }
            let lead = String(localized: "The server cannot be reached.")
            failed("\(lead)\n\(error.localizedDescription)")
        }
    }
}
