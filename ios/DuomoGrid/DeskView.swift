import DuomoShared
import QuickLook
import SwiftUI
import UIKit
import WebKit

struct DeskScreen: View {
    let pairing: Pairing
    @Binding var listingId: String?
    let onPaired: (Pairing) -> Void
    let editPairing: () -> Void

    @State private var failed = false
    @State private var pairNotice: String?
    @State private var reload = 0
    /// What the desk and its page say about the bar, and the time it was last looked at.
    @State private var bar = DeskBar(now: ProcessInfo.processInfo.systemUptime)
    @State private var now = ProcessInfo.processInfo.systemUptime
    /// The desk's `theme-color`, nil while the page has none or is not the paired server's.
    @State private var themeColor: UIColor?
    /// The PDF that Quick Look shows. It sets this back to nil when it closes.
    @State private var preview: URL?
    @State private var pdfFailure: String?

    var body: some View {
        ZStack {
            desk
            if failed {
                DeskUnreachable(host: host, retry: retry, editPairing: editPairing)
            }
        }
        .background(background)
        .background(StatusBarStyle(style: statusBarStyle))
        // Shows the bar when the page has stayed silent for too long.
        .task(id: bar) {
            now = ProcessInfo.processInfo.systemUptime
            while let due = bar.dueIn(now: now) {
                do { try await Task.sleep(for: .seconds(due)) } catch { return }
                now = ProcessInfo.processInfo.systemUptime
            }
        }
        .quickLookPreview($preview)
        .onChange(of: preview) { closed, _ in
            if let closed { TemporaryFiles.pdfs.remove(closed) }
        }
        .alert(
            pdfFailure ?? "",
            isPresented: Binding(get: { pdfFailure != nil }, set: { if !$0 { pdfFailure = nil } })
        ) {
            Button("OK", role: .cancel) {}
        }
    }

    private var host: String {
        URL(string: pairing.server)?.host() ?? pairing.server
    }

    private var background: Color {
        themeColor.map { Color(uiColor: $0) } ?? Theme.sheet
    }

    /// Nil follows the phone.
    private var scheme: ColorScheme? {
        themeColor.map { DeskTheme.needsDarkContent(on: $0) ? .light : .dark }
    }

    private var statusBarStyle: UIStatusBarStyle {
        guard !failed, let scheme else { return .default }
        return scheme == .light ? .darkContent : .lightContent
    }

    private func retry() {
        failed = false
        reload += 1
    }

    private var desk: some View {
        VStack(spacing: 0) {
            if bar.visible(now: now, notice: pairNotice != nil) {
                DeskHeader(host: host, editPairing: editPairing)
                    .transformEnvironment(\.colorScheme) { current in current = scheme ?? current }
            }
            if let pairNotice {
                Text(pairNotice)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal)
                    .padding(.vertical, 6)
                    .transformEnvironment(\.colorScheme) { current in current = scheme ?? current }
            }
            DeskView(
                pairing: pairing,
                listingId: $listingId,
                failed: $failed,
                bar: $bar,
                pairNotice: $pairNotice,
                preview: $preview,
                pdfFailure: $pdfFailure,
                editPairing: editPairing,
                onPaired: onPaired,
                onThemeColor: { themeColor = $0 }
            )
            .id(pairing.server + pairing.token + String(reload))
        }
    }
}

/// The desk from the paired server. It gets the token as `localStorage["duomo.token"]` on that origin only.
private struct DeskView: UIViewRepresentable {
    let pairing: Pairing
    @Binding var listingId: String?
    @Binding var failed: Bool
    @Binding var bar: DeskBar
    @Binding var pairNotice: String?
    @Binding var preview: URL?
    @Binding var pdfFailure: String?
    let editPairing: () -> Void
    let onPaired: (Pairing) -> Void
    let onThemeColor: (UIColor?) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(
            pairing: pairing,
            showPdf: { preview = $0 },
            pdfFailed: { pdfFailure = $0 },
            onPaired: onPaired,
            onPairNotice: { pairNotice = $0 },
            onThemeColor: onThemeColor,
            onBar: { change in change(&bar) },
            editPairing: editPairing,
            failed: { failed = true }
        )
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        if !pairing.token.isEmpty {
            configuration.userContentController.addUserScript(WKUserScript(
                source: DeskToken.script(for: pairing), injectionTime: .atDocumentStart, forMainFrameOnly: true
            ))
        }
        // The handler holds the coordinator weakly and the coordinator does not hold the view, so nothing leaks.
        let pdf = PdfMessageHandler(server: pairing.server) { [weak coordinator = context.coordinator] path, id in
            coordinator?.openPdf(path: path, attachmentId: id)
        }
        configuration.userContentController.add(pdf, name: PdfRequest.handlerName)
        let export = ExportMessageHandler(server: pairing.server) { [weak coordinator = context.coordinator] format in
            coordinator?.shareExport(format)
        }
        configuration.userContentController.add(export, name: ExportRequest.handlerName)
        let desk = DeskAppMessageHandler(server: pairing.server) { [weak coordinator = context.coordinator] said in
            coordinator?.heard(said)
        }
        configuration.userContentController.add(desk, name: DeskApp.handlerName)
        let view = WKWebView(frame: .zero, configuration: configuration)
        context.coordinator.view = view
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.allowsBackForwardNavigationGestures = true
        context.coordinator.watchTheme(of: view)
        context.coordinator.watchOutbox()
        context.coordinator.restartBar()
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
        weak var view: WKWebView?
        private let pairing: Pairing
        private var server: String { pairing.server }
        private var needsToken: Bool { pairing.token.isEmpty }
        private let showPdf: (URL) -> Void
        private let pdfFailed: (String) -> Void
        /// Paths being downloaded, so that a second tap does not open the file twice.
        private var loadingPdfs: Set<String> = []
        /// Formats being downloaded, so that a second tap does not open a second sheet.
        private var loadingExports: Set<ExportFormat> = []
        private let onPaired: (Pairing) -> Void
        private let onPairNotice: (String) -> Void
        private let onThemeColor: (UIColor?) -> Void
        private var themeObservations: [NSKeyValueObservation] = []
        private let onBar: (@escaping (inout DeskBar) -> Void) -> Void
        private let editPairing: () -> Void
        /// The page last said `ready`, so it listens for the answer.
        private var deskReady = false
        private var observers: [NSObjectProtocol] = []
        private let failed: () -> Void
        private var pairInFlight = false
        private var pairStopped = false

        init(
            pairing: Pairing,
            showPdf: @escaping (URL) -> Void,
            pdfFailed: @escaping (String) -> Void,
            onPaired: @escaping (Pairing) -> Void,
            onPairNotice: @escaping (String) -> Void,
            onThemeColor: @escaping (UIColor?) -> Void,
            onBar: @escaping (@escaping (inout DeskBar) -> Void) -> Void,
            editPairing: @escaping () -> Void,
            failed: @escaping () -> Void
        ) {
            self.pairing = pairing
            self.showPdf = showPdf
            self.pdfFailed = pdfFailed
            self.onPaired = onPaired
            self.onPairNotice = onPairNotice
            self.onThemeColor = onThemeColor
            self.onBar = onBar
            self.editPairing = editPairing
            self.failed = failed
        }

        deinit {
            observers.forEach { NotificationCenter.default.removeObserver($0) }
        }

        private static var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

        /// Not during a view update, where SwiftUI ignores a change of state. The order of the changes is kept.
        private func changeBar(_ change: @escaping (inout DeskBar) -> Void) {
            DispatchQueue.main.async { [onBar] in onBar(change) }
        }

        /// A new web view: nothing an earlier one said counts.
        func restartBar() {
            let now = Self.now
            changeBar { $0 = DeskBar(now: now) }
        }

        private func isPaired(_ webView: WKWebView) -> Bool {
            Origins.origin(of: webView.url) == server
        }

        @MainActor
        func heard(_ said: DeskMessage) {
            changeBar { $0.heard(said) }
            switch said {
            case .ready:
                deskReady = true
                answerDesk()
            case .gate:
                deskReady = false
            case .changeConnection:
                // Not from within the callback of the web view this removes.
                DispatchQueue.main.async { [editPairing] in editPairing() }
            }
        }

        /// The desk is told again when the outbox changes. The share extension is another process, so coming to the
        /// front counts too.
        func watchOutbox() {
            observers = [Outbox.didChange, UIApplication.didBecomeActiveNotification].map { name in
                NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                    MainActor.assumeIsolated { self?.answerDesk() }
                }
            }
        }

        @MainActor
        private func answerDesk() {
            guard deskReady else { return }
            Task { @MainActor [weak self] in
                let waiting = await AppGroup.outbox.count()
                // Left, or on another page, while counting.
                guard let self, self.deskReady, let view = self.view, self.isPaired(view) else { return }
                let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
                _ = try? await view.evaluateJavaScript(
                    DeskApp.script(server: self.server, version: version, waiting: waiting)
                )
            }
        }

        func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
            deskReady = false
            let paired = isPaired(webView)
            let now = Self.now
            changeBar { $0.committed(paired: paired, now: now) }
        }

        /// A page that stopped loading half way counts as loaded: it may never say `ready`.
        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            loaded(webView)
        }

        /// The page is gone and the web view blank, so it is loaded again.
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            deskReady = false
            restartBar()
            webView.reload()
        }

        private func loaded(_ webView: WKWebView) {
            let paired = isPaired(webView)
            let now = Self.now
            changeBar { $0.finished(paired: paired, now: now) }
        }

        /// Follows the page's `theme-color`, for the paired origin only. The address is watched too, so leaving the
        /// desk drops its colour.
        func watchTheme(of webView: WKWebView) {
            let report: (WKWebView) -> Void = { [weak self] view in
                guard let self else { return }
                let color = DeskTheme.color(view.themeColor, pageURL: view.url, server: self.server)
                // Not during a view update, where SwiftUI ignores a change of state.
                DispatchQueue.main.async { self.onThemeColor(color) }
            }
            themeObservations = [
                webView.observe(\.themeColor, options: [.initial]) { view, _ in report(view) },
                webView.observe(\.url) { view, _ in report(view) },
            ]
        }

        @MainActor
        func openPdf(path: String, attachmentId: String) {
            guard !pairing.token.isEmpty else {
                pdfFailed(String(localized: "DuomoGrid is not signed in yet."))
                return
            }
            guard loadingPdfs.insert(path).inserted else { return }
            Task { @MainActor [weak self, pairing] in
                let file = await PdfDownload(pairing: pairing).fetch(path: path, attachmentId: attachmentId)
                self?.loadingPdfs.remove(path)
                // Left or paired anew while it was loading.
                guard let self, self.view?.window != nil else {
                    if let file { TemporaryFiles.pdfs.remove(file) }
                    return
                }
                if let file {
                    self.showPdf(file)
                } else {
                    self.pdfFailed(String(localized: "The PDF could not be opened."))
                }
            }
        }

        @MainActor
        func shareExport(_ format: ExportFormat) {
            guard !pairing.token.isEmpty else {
                // The alert of the PDFs; it shows whatever sentence it is given.
                pdfFailed(String(localized: "DuomoGrid is not signed in yet."))
                return
            }
            guard loadingExports.insert(format).inserted else { return }
            Task { @MainActor [weak self, pairing] in
                let file = await ExportDownload(pairing: pairing).fetch(format)
                self?.loadingExports.remove(format)
                // Left or paired anew while it was loading.
                guard let self, let view = self.view, view.window != nil else {
                    if let file { TemporaryFiles.exports.remove(file) }
                    return
                }
                if let file {
                    self.share(file, over: view)
                } else {
                    self.pdfFailed(String(localized: "The export could not be loaded."))
                }
            }
        }

        /// The system's share sheet. The file is deleted when it closes.
        @MainActor
        private func share(_ file: URL, over view: UIView) {
            var top = view.window?.rootViewController
            while let presented = top?.presentedViewController { top = presented }
            guard let top else {
                TemporaryFiles.exports.remove(file)
                return
            }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, _, _, _ in TemporaryFiles.exports.remove(file) }
            // An iPad shows the sheet as a popover, which needs a place.
            sheet.popoverPresentationController?.sourceView = view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0)
            sheet.popoverPresentationController?.permittedArrowDirections = []
            top.present(sheet, animated: true)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            loaded(webView)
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
                            localized: "Signed in, but the token could not be stored in the Keychain. Enter the token: Settings, “This phone”, “Change connection”."
                        ))
                    }
                case .failed(let status):
                    self.pairStopped = true
                    if let status {
                        self.onPairNotice(String(
                            localized: "Signed in, but the server did not hand out its token (\(status)). Enter the token: Settings, “This phone”, “Change connection”."
                        ))
                    } else {
                        self.onPairNotice(String(
                            localized: "Signed in, but the server did not hand out its token. Enter the token: Settings, “This phone”, “Change connection”."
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
            failed()
        }
    }
}
