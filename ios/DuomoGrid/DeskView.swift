import DuomoShared
import SwiftUI
import UIKit
import WebKit

struct DeskScreen: View {
    let pairing: Pairing
    let editPairing: () -> Void

    @State private var failure: String?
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
            ZStack {
                DeskView(pairing: pairing, failure: $failure)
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
    @Binding var failure: String?

    func makeCoordinator() -> Coordinator {
        Coordinator(server: pairing.server) { failure = $0 }
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.addUserScript(WKUserScript(
            source: DeskToken.script(for: pairing), injectionTime: .atDocumentStart, forMainFrameOnly: true
        ))
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.allowsBackForwardNavigationGestures = true
        if let url = URL(string: pairing.server + "/") { view.load(URLRequest(url: url)) }
        return view
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        private let server: String
        private let failed: (String) -> Void

        init(server: String, failed: @escaping (String) -> Void) {
            self.server = server
            self.failed = failed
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
            failed("The server cannot be reached.\n\(error.localizedDescription)")
        }
    }
}
