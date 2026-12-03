import UIKit
import UniformTypeIdentifiers

/// Share → DuomoGrid.
/// - From Safari: the attachment carries the NSExtensionJavaScriptPreprocessingFile result
///   (extract.js already ran on the open page) — item 1, nothing is reloaded.
/// - With only a URL (a portal app, Notes, our host app's share button): load it in a VISIBLE
///   web view inside the extension and run extract.js there — item 2.
final class ShareViewController: UIViewController {
    private let meter = PeakMeter()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        meter.start()
        let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        Duomo.log.notice("DUOMO share opened with \(providers.count) attachments: \(providers.map { $0.registeredTypeIdentifiers.joined(separator: ",") }.joined(separator: " | "), privacy: .public)")
        if let plist = providers.first(where: { $0.hasItemConformingToTypeIdentifier(UTType.propertyList.identifier) }) {
            plist.loadItem(forTypeIdentifier: UTType.propertyList.identifier) { item, _ in
                let dict = (item as? NSDictionary)?[NSExtensionJavaScriptPreprocessingResultsKey] as? [String: Any]
                DispatchQueue.main.async { self.showSafariResult(dict) }
            }
        } else if let urlProvider = providers.first(where: { $0.hasItemConformingToTypeIdentifier(UTType.url.identifier) }) {
            urlProvider.loadItem(forTypeIdentifier: UTType.url.identifier) { item, _ in
                let url = (item as? URL) ?? (item as? String).flatMap(URL.init(string:))
                DispatchQueue.main.async { self.showWebView(url) }
            }
        } else if let textProvider = providers.first(where: { $0.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) }) {
            // Some apps share the link as text.
            textProvider.loadItem(forTypeIdentifier: UTType.plainText.identifier) { item, _ in
                let text = item as? String ?? ""
                let url = text.split(whereSeparator: \.isWhitespace).compactMap { URL(string: String($0)) }
                    .first { $0.scheme?.hasPrefix("http") == true }
                DispatchQueue.main.async { self.showWebView(url) }
            }
        } else {
            showSafariResult(nil)
        }
    }

    private func embed(_ child: ResultViewController) {
        child.onDone = { [weak self] in
            guard let self else { return }
            Duomo.log.notice("DUOMO share extension peak footprint \(self.meter.peakMB, privacy: .public) MB")
            self.meter.stop()
            self.extensionContext?.completeRequest(returningItems: nil)
        }
        addChild(child)
        child.view.frame = view.bounds
        child.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(child.view)
        child.didMove(toParent: self)
    }

    private func showSafariResult(_ dict: [String: Any]?) {
        let screen = ResultViewController()
        embed(screen)
        guard let dict, let json = dict["result"] as? String else {
            screen.append("No preprocessing result and no URL in the share payload.")
            return
        }
        let parsed = Duomo.parse(json)
        screen.append("[safari-preprocessing] \(dict["href"] as? String ?? "?")")
        screen.append("extract.js ran in Safari in \(dict["ms"] ?? "?") ms, no reload")
        screen.append(parsed.summary)
        var saving = false
        let save: () -> Void = {
            guard let listing = parsed.listing, !saving else { return }
            saving = true
            Task { @MainActor in
                defer { saving = false }
                do {
                    let s = try await Duomo.post(listing)
                    screen.append("POST /listings → \(s.status) created=\(s.created.map { "\($0)" } ?? "nil") id=\(s.id ?? "?") (\(s.ms) ms)")
                } catch {
                    screen.append("POST failed: \(error.localizedDescription)")
                }
                screen.append("extension footprint: now \(String(format: "%.1f", Duomo.footprintMB())) MB, peak \(String(format: "%.1f", self.meter.peakMB)) MB")
            }
        }
        screen.addButton("Save again", save)
        if parsed.ok && parsed.looksLoaded {
            save()
        } else if parsed.ok {
            screen.append("Not saved: ok but no price or area — an interstitial, not the exposé.")
        }
    }

    private func showWebView(_ url: URL?) {
        guard let url else {
            let screen = ResultViewController()
            embed(screen)
            screen.append("The shared item has no usable URL.")
            return
        }
        embed(CaptureViewController(url: url, label: "share-url-webview"))
    }
}
