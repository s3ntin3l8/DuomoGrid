import SwiftUI
import UIKit

@main
struct DuomoSpikeApp: App {
    var body: some Scene {
        WindowGroup { ContentView() }
    }
}

/// Host app for the spike.
/// - "Share link" hands the system share sheet a bare URL, the way a portal app shares an exposé,
///   so the extension gets a public.url without Safari's preprocessing (item 2).
/// - "Open here" runs the same visible-web-view capture in the app process (fallback check of the
///   script, and a memory comparison with the extension).
struct ContentView: View {
    @State private var link: String = UserDefaults.standard.string(forKey: "url") ?? ""
    @State private var capture: URL?

    var body: some View {
        NavigationStack {
            Form {
                Section("Exposé link") {
                    TextField("https://…", text: $link, axis: .vertical)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .accessibilityIdentifier("link")
                    Button("Paste from clipboard") { link = UIPasteboard.general.string ?? link }
                }
                Section {
                    Button("Share link (like a portal app)") { share() }
                        .accessibilityIdentifier("share")
                    Button("Open here in a visible web view") { capture = URL(string: link) }
                        .accessibilityIdentifier("open")
                }
                Section("Server") {
                    Text(Duomo.serverBase).font(.footnote.monospaced())
                    Text(Duomo.token.isEmpty || Duomo.token == "replace-me" ? "token: missing" : "token: set")
                        .font(.footnote)
                }
            }
            .navigationTitle("DuomoSpike")
            .fullScreenCover(item: $capture) { url in
                CaptureScreen(url: url) { capture = nil }.ignoresSafeArea(edges: .bottom)
            }
        }
    }

    private func share() {
        guard let url = URL(string: link.trimmingCharacters(in: .whitespacesAndNewlines)) else { return }
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene
        var top = scene?.keyWindow?.rootViewController
        while let presented = top?.presentedViewController { top = presented }
        top?.present(sheet, animated: true)
    }
}

extension URL: @retroactive Identifiable { public var id: String { absoluteString } }

struct CaptureScreen: UIViewControllerRepresentable {
    let url: URL
    let done: () -> Void
    func makeUIViewController(context: Context) -> CaptureViewController {
        let controller = CaptureViewController(url: url, label: "app-webview")
        controller.onDone = done
        return controller
    }
    func updateUIViewController(_ controller: CaptureViewController, context: Context) {}
}
