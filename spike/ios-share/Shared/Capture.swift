import Foundation
import UIKit
import WebKit
import os

/// Shared by the host app and the share extension. Spike code: no error UI polish, no outbox.
enum Duomo {
    static let log = Logger(subsystem: "dev.duomogrid.spike", category: "capture")

    static var serverBase: String {
        let host = Bundle.main.object(forInfoDictionaryKey: "DuomoServer") as? String ?? "localhost:3100"
        return "http://\(host)"
    }

    static var token: String {
        Bundle.main.object(forInfoDictionaryKey: "DuomoToken") as? String ?? ""
    }

    /// The repo's unchanged extension/extract.js, copied in at build time.
    static let extractSource: String = {
        guard let url = Bundle.main.url(forResource: "extract", withExtension: "js"),
              let text = try? String(contentsOf: url, encoding: .utf8) else { return "" }
        return text
    }()

    /// Current physical footprint of this process in MB (what Xcode's memory gauge shows).
    static func footprintMB() -> Double {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
        let kr = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
            }
        }
        return kr == KERN_SUCCESS ? Double(info.phys_footprint) / 1_048_576 : -1
    }

    struct Extracted {
        let ok: Bool
        let reason: String?
        let listing: [String: Any]?
        /// The exposé data is on the page, not an interstitial that only shares its URL.
        var looksLoaded: Bool {
            guard let l = listing else { return false }
            return [l["priceEur"], l["livingAreaM2"]].contains { $0 != nil && !($0 is NSNull) }
        }
        var summary: String {
            guard ok, let l = listing else { return "ok: false — \(reason ?? "?")" }
            let keys = ["source", "externalId", "listingKind", "title", "priceEur", "livingAreaM2", "rooms",
                        "postalCode", "city", "street", "latitude", "yearBuilt", "energyClass", "hausgeldEur"]
            let parts = keys.map { k -> String in
                let v = l[k]
                if v == nil || v is NSNull { return "\(k)=null" }
                let s = "\(v!)"
                return "\(k)=\(s.count > 50 ? String(s.prefix(50)) + "…" : s)"
            }
            let images = (l["images"] as? [Any])?.count ?? 0
            let details = (l["details"] as? [Any])?.count ?? 0
            return "ok: true\n" + parts.joined(separator: "\n") + "\nimages=\(images) details=\(details) keys=\(l.count)"
        }
    }

    static func parse(_ json: String) -> Extracted {
        guard let data = json.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return Extracted(ok: false, reason: "result is not JSON", listing: nil)
        }
        return Extracted(ok: obj["ok"] as? Bool ?? false, reason: obj["reason"] as? String,
                         listing: obj["listing"] as? [String: Any])
    }

    struct Saved { let status: Int; let created: Bool?; let id: String?; let ms: Int }

    /// POST /listings with the bearer token, exactly what extension/popup.js sends (`result.listing`).
    static func post(_ listing: [String: Any]) async throws -> Saved {
        var request = URLRequest(url: URL(string: "\(serverBase)/listings")!)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "authorization")
        request.httpBody = try JSONSerialization.data(withJSONObject: listing)
        let started = Date()
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? -1
        let body = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        let id = (body?["listing"] as? [String: Any])?["id"].map { "\($0)" }
        return Saved(status: status, created: body?["created"] as? Bool, id: id,
                     ms: Int(Date().timeIntervalSince(started) * 1000))
    }
}

/// Peak-footprint sampler for this process.
final class PeakMeter {
    private(set) var peakMB: Double = 0
    private var timer: Timer?
    func start() {
        peakMB = Duomo.footprintMB()
        timer = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in
            guard let self else { return }
            self.peakMB = max(self.peakMB, Duomo.footprintMB())
        }
    }
    func stop() { timer?.invalidate() }
}

/// A plain result screen with a status text and buttons. Used for the Safari path (no web view).
class ResultViewController: UIViewController {
    let textView = UITextView()
    let buttons = UIStackView()
    var onDone: (() -> Void)?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        textView.isEditable = false
        textView.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
        textView.translatesAutoresizingMaskIntoConstraints = false
        buttons.axis = .horizontal
        buttons.distribution = .fillEqually
        buttons.spacing = 8
        buttons.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(buttons)
        view.addSubview(textView)
        NSLayoutConstraint.activate([
            buttons.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 8),
            buttons.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
            buttons.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
            buttons.heightAnchor.constraint(equalToConstant: 36),
            textView.topAnchor.constraint(equalTo: buttons.bottomAnchor, constant: 8),
            textView.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 8),
            textView.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -8),
            textView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        addButton("Done") { [weak self] in self?.onDone?() }
    }

    func addButton(_ title: String, _ action: @escaping () -> Void) {
        var config = UIButton.Configuration.filled()
        config.title = title
        let button = UIButton(configuration: config, primaryAction: UIAction { _ in action() })
        buttons.addArrangedSubview(button)
    }

    func append(_ line: String) {
        Duomo.log.notice("DUOMO \(line, privacy: .public)")
        textView.text = (textView.text.isEmpty ? "" : textView.text + "\n") + line
    }
}

/// Item 2 (and the in-app check of item 1's script): a VISIBLE web view that loads the exposé,
/// lets the user get past any wall, then runs the unchanged extract.js on the loaded page.
final class CaptureViewController: ResultViewController, WKNavigationDelegate {
    let url: URL
    let label: String
    private var webView: WKWebView!
    private let meter = PeakMeter()
    private var requestedAt = Date()
    private var firstFinishAt: Date?
    private var extracted: Duomo.Extracted?
    private var attempts = 0
    private var saving = false

    init(url: URL, label: String) {
        self.url = url
        self.label = label
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError() }

    override func viewDidLoad() {
        super.viewDidLoad()
        meter.start()
        addButton("Capture") { [weak self] in self?.tryExtract(manual: true) }
        addButton("Save again") { [weak self] in self?.save() }
        // Web view on top, log below it.
        textView.removeFromSuperview()
        webView = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
        webView.navigationDelegate = self
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        view.addSubview(textView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: buttons.bottomAnchor, constant: 8),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.heightAnchor.constraint(equalTo: view.heightAnchor, multiplier: 0.6),
            textView.topAnchor.constraint(equalTo: webView.bottomAnchor, constant: 4),
            textView.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 8),
            textView.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -8),
            textView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        append("[\(label)] visible load \(url.absoluteString)")
        append("footprint at start: \(String(format: "%.1f", Duomo.footprintMB())) MB")
        requestedAt = Date()
        webView.load(URLRequest(url: url))
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let ms = Int(Date().timeIntervalSince(requestedAt) * 1000)
        if firstFinishAt == nil { firstFinishAt = Date() }
        append("didFinish after \(ms) ms: \(webView.url?.absoluteString ?? "?")")
        if extracted?.ok != true { scheduleRetries() }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        append("didFail: \(error.localizedDescription)")
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        append("didFailProvisional: \(error.localizedDescription)")
    }

    /// Try at didFinish and then once a second for 15 s (client-rendered data may come later).
    /// After that only the Capture button tries again, e.g. once the user got past a wall.
    private func scheduleRetries() {
        attempts = 0
        tick()
    }

    private func tick() {
        guard extracted?.ok != true, attempts < 15 else { return }
        attempts += 1
        tryExtract(manual: false)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in self?.tick() }
    }

    private func tryExtract(manual: Bool) {
        // Same isolation as a Chrome content script: the page's own JS cannot see or override it.
        let script = Duomo.extractSource + "\n;JSON.stringify(globalThis.duomoExtract(document, location.href));"
        let started = Date()
        webView.evaluateJavaScript(script, in: nil, in: .defaultClient) { [weak self] result in
            guard let self else { return }
            switch result {
            case .failure(let error):
                self.append("extract error: \(error.localizedDescription)")
            case .success(let value):
                let parsed = Duomo.parse(value as? String ?? "")
                let evalMs = Int(Date().timeIntervalSince(started) * 1000)
                // `ok: true` alone is not enough: extract.js decides `ok` from the URL, so IS24's
                // "Gleich geht's weiter" bot-check interstitial also returns ok with every field null.
                // Saving that blanks the stored row, so wait until the exposé itself is in the view.
                if parsed.ok && !parsed.looksLoaded {
                    if manual || self.attempts == 1 || self.attempts == 15 {
                        self.append("attempt \(self.attempts): ok but no price/area yet (title \"\(parsed.listing?["title"] ?? "?")\"), waiting")
                    }
                } else if parsed.ok {
                    guard self.extracted?.ok != true || manual else { return }
                    self.extracted = parsed
                    let total = Int(Date().timeIntervalSince(self.requestedAt) * 1000)
                    self.append("extract ok after \(total) ms total (eval \(evalMs) ms, attempt \(self.attempts))")
                    self.append(parsed.summary)
                    self.save()
                } else if manual || self.attempts == 1 || self.attempts == 15 {
                    self.append("attempt \(self.attempts): \(parsed.summary)")
                }
            }
        }
    }

    private func save() {
        guard let listing = extracted?.listing, !saving else { return }
        saving = true
        Task { @MainActor in
            defer { saving = false }
            do {
                let saved = try await Duomo.post(listing)
                append("POST /listings → \(saved.status) created=\(saved.created.map { "\($0)" } ?? "nil") id=\(saved.id ?? "?") (\(saved.ms) ms)")
            } catch {
                append("POST failed: \(error.localizedDescription)")
            }
            append("peak footprint so far: \(String(format: "%.1f", meter.peakMB)) MB (this process; WebContent runs in its own)")
        }
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        meter.stop()
        Duomo.log.notice("DUOMO [\(self.label, privacy: .public)] final peak footprint \(self.meter.peakMB, privacy: .public) MB")
    }
}
