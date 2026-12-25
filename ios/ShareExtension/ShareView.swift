import SwiftUI
import WebKit

struct ShareView: View {
    @ObservedObject var model: ShareModel

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("DuomoGrid").font(.headline)
                Spacer()
                if model.canCapture {
                    Button("Capture") { model.capture() }
                        .padding(.trailing, 12)
                }
                // While an area is offered, Cancel stands next to Save instead.
                if model.areaOffer == nil {
                    Button("Done") { model.done() }
                        .fontWeight(.semibold)
                }
            }
            Text(model.status)
                .font(.subheadline)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let area = model.areaOffer {
                HStack {
                    Button("Save \(area.listings.count) \(area.listings.count == 1 ? "plot" : "plots")") {
                        Task { await model.savePlots() }
                    }
                    .buttonStyle(.borderedProminent)
                    Button("Cancel") { model.done() }
                        .buttonStyle(.bordered)
                }
                .controlSize(.large)
            }
            if let note = model.outboxNote {
                Text(note).font(.footnote).foregroundStyle(.secondary)
            }
            if let webView = model.webView {
                LoadedWebView(webView: webView)
            } else {
                Spacer()
            }
        }
        .padding()
        .background(Color(.systemBackground))
    }
}

private struct LoadedWebView: UIViewRepresentable {
    let webView: WKWebView

    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
