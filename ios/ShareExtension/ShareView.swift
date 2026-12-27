import DuomoShared
import SwiftUI
import WebKit

/// The share screen of `docs/design/mockups/PhoneShare.html`: a sheet with what happened, over the exposé when a
/// shared link had to be loaded.
struct ShareView: View {
    @ObservedObject var model: ShareModel
    @Environment(\.dynamicTypeSize) private var typeSize
    /// The height the sheet's content wants, to size the panel over a loaded page.
    @State private var contentHeight: CGFloat = 0

    var body: some View {
        GeometryReader { area in
            VStack(spacing: 0) {
                bar
                if let webView = model.webView {
                    LoadedWebView(webView: webView)
                        .frame(maxHeight: .infinity)
                    // As tall as its content, up to a part of the screen; larger text scrolls.
                    ScrollView {
                        content.onGeometryChange(for: CGFloat.self, of: \.size.height) { contentHeight = $0 }
                    }
                    .scrollBounceBehavior(.basedOnSize)
                    .frame(height: min(contentHeight, area.size.height * panelShare))
                    .background(
                        Theme.sheet,
                        in: UnevenRoundedRectangle(
                            topLeadingRadius: Theme.sheetRadius, topTrailingRadius: Theme.sheetRadius
                        )
                    )
                    .overlay(alignment: .top) { Theme.line.frame(height: 1).padding(.horizontal, Theme.sheetRadius) }
                } else {
                    ScrollView { content }
                }
            }
        }
        .background(Theme.sheet)
        .foregroundStyle(Theme.ink)
        .tint(Theme.ink)
        .onChange(of: announcement) { _, text in
            AccessibilityNotification.Announcement(text).post()
        }
        // Try now can end where it began, which changes nothing else on the sheet.
        .onChange(of: model.isRetrying) { _, retrying in
            if !retrying, case .queued = model.state { AccessibilityNotification.Announcement(announcement).post() }
        }
    }

    /// What VoiceOver says when the sheet changes. The count of a running plot save is not read out every time.
    private var announcement: String {
        let state = model.state
        switch state {
        case .working, .reporting, .savingPlots: return state.heading
        default: return [state.heading, state.message].compactMap { $0 }.joined(separator: ". ")
        }
    }

    /// How much of the screen the panel may take over a loaded page. While the page is read it may need a hand, so
    /// it keeps half.
    private var panelShare: CGFloat {
        if case .working = model.state { return 0.5 }
        return typeSize.isAccessibilitySize ? 0.8 : 0.65
    }

    /// The address of the exposé, and Cancel.
    private var bar: some View {
        HStack(spacing: 10) {
            Text(model.address)
                .font(.footnote)
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
                .truncationMode(.tail)
                .frame(maxWidth: .infinity, alignment: .leading)
            // While an area is offered, Cancel stands under Save instead.
            if !model.offersPlots {
                Button("Cancel") { model.done() }
                    .buttonStyle(DuomoButtonStyle(height: Theme.controlHeight, fill: false))
                    .accessibilityHint("Closes this sheet")
                    // The bar stays one line high; the long press shows the large text.
                    .dynamicTypeSize(...DynamicTypeSize.accessibility2)
                    .accessibilityShowsLargeContentViewer()
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .overlay(alignment: .bottom) { Theme.line.frame(height: 1) }
    }

    private var content: some View {
        let state = model.state
        return VStack(alignment: .leading, spacing: 12) {
            Text(state.heading)
                .font(.system(.title2, design: .serif).weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            if isWorking { ProgressLine().accessibilityLabel(state.heading) }
            if let card = state.card { ListingRow(card: card, thumbnail: model.thumbnail) }
            if case .saved(let card, _, let figures, let delta) = state,
               let shown = ShareFigures(card: card, figures: figures, limitDeltaEur: delta) {
                FigureRow(figures: shown)
            }
            if let message = state.message { notice(message) }
            buttons
            if model.openFailed { footnote(String(localized: "Open the DuomoGrid app to see the listing.")) }
            if let waiting = state.waitingText { footnote(waiting).frame(maxWidth: .infinity) }
            if let note = model.outboxNote { footnote(note) }
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.horizontal, 16)
        .padding(.top, 16)
        .padding(.bottom, 24)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var isWorking: Bool {
        switch model.state {
        case .working, .reporting, .savingPlots: return true
        default: return false
        }
    }

    @ViewBuilder
    private func notice(_ message: String) -> some View {
        let text = Text(message).frame(maxWidth: .infinity, alignment: .leading)
        if case .queued = model.state {
            let shape = RoundedRectangle(cornerRadius: Theme.controlRadius)
            text.padding(12)
                .background(Theme.warnSoft, in: shape)
                .overlay(shape.strokeBorder(Theme.warn))
        } else {
            text
        }
    }

    private func footnote(_ text: String) -> some View {
        Text(text).font(.footnote).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
    }

    @ViewBuilder
    private var buttons: some View {
        switch model.state {
        case .working(let saving):
            // A page that never finishes loading starts no reading of its own.
            if !saving && model.canCapture { readButton("Read now") }
        case .saved(_, _, let figures, _):
            if let figures {
                Button("Open the listing") { model.openListing(figures.id) }
                    .buttonStyle(DuomoButtonStyle(solid: true))
                    .accessibilityHint("Opens it in DuomoGrid")
            }
            backButton
        case .queued:
            Button {
                Task { await model.tryNow() }
            } label: {
                HStack(spacing: 8) {
                    if model.isRetrying { ProgressView().tint(Theme.onSolid) }
                    Text("Try now")
                }
            }
            .buttonStyle(DuomoButtonStyle(solid: true))
            .disabled(model.isRetrying)
            .accessibilityHint("Sends the waiting listings now")
            backButton
        case .area(_, let available, _):
            if available > 0 {
                Button("Save \(available) plots") {
                    Task { await model.savePlots() }
                }
                .buttonStyle(DuomoButtonStyle(solid: true))
                Button("Cancel") { model.done() }
                    .buttonStyle(DuomoButtonStyle())
            } else {
                backButton
            }
        case .reporting, .savingPlots:
            EmptyView()
        case .reported:
            backButton
        case .unreadable, .notSaved, .notReported:
            backButton
            if model.canCapture { readButton("Read again") }
        case .plotsDone, .blocked:
            backButton
        }
    }

    private var backButton: some View {
        Button("Back to the portal") { model.done() }
            .buttonStyle(DuomoButtonStyle())
    }

    private func readButton(_ label: LocalizedStringKey) -> some View {
        Button(label) { model.capture() }
            .buttonStyle(DuomoButtonStyle())
    }
}

/// A part of the track that keeps moving: SwiftUI's own linear progress view stands still without a value.
private struct ProgressLine: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var moved = false

    var body: some View {
        GeometryReader { line in
            let part = line.size.width * 0.3
            Theme.ink
                .frame(width: part)
                .offset(x: reduceMotion ? 0 : moved ? line.size.width : -part)
                .animation(
                    reduceMotion ? nil : .linear(duration: 1.6).repeatForever(autoreverses: false), value: moved
                )
        }
        .frame(height: 4)
        .background(Theme.track)
        .clipShape(Capsule())
        .onAppear { moved = true }
        .accessibilityElement()
        .accessibilityAddTraits(.updatesFrequently)
    }
}

/// Thumbnail, title and one line of facts. With accessibility text sizes the text goes under the picture.
private struct ListingRow: View {
    let card: ListingCard
    let thumbnail: CGImage?
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
            : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
        layout {
            picture
            VStack(alignment: .leading, spacing: 2) {
                Text(card.title).fontWeight(.semibold)
                Text(card.facts).font(.footnote).monospacedDigit().foregroundStyle(Theme.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
        }
    }

    private var picture: some View {
        Theme.track
            .frame(width: Theme.thumbnail, height: Theme.thumbnail)
            .overlay {
                if let thumbnail {
                    Image(decorative: thumbnail, scale: 1).resizable().scaledToFill()
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: Theme.controlRadius))
            .accessibilityHidden(true)
    }
}

/// Score, monthly cost and distance to the limit: three columns, or three lines with accessibility text sizes.
private struct FigureRow: View {
    let figures: ShareFigures
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
            : AnyLayout(HStackLayout(alignment: .top, spacing: 10))
        VStack(spacing: 12) {
            Theme.lineSoft.frame(height: 1)
            layout {
                column("Score", figures.score, note: figures.verdict)
                column("Each month", figures.month)
                column("Your limit", figures.limit, color: figures.overLimit ? Theme.bad : Theme.good)
            }
        }
    }

    /// An unknown figure keeps its place empty, so the columns do not move when the limit arrives later.
    private func column(
        _ label: LocalizedStringKey, _ value: String?, note: String? = nil, color: Color = Theme.ink
    ) -> some View {
        let shown = value != nil
        return VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.footnote).foregroundStyle(Theme.muted)
            Text(value ?? " ")
                .font(.system(.title3, design: .serif).weight(.medium))
                .monospacedDigit()
                .foregroundStyle(color)
            if let note { Text(note).font(.footnote).foregroundStyle(Theme.muted) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .opacity(shown ? 1 : 0)
        .accessibilityHidden(!shown)
    }
}

private struct LoadedWebView: UIViewRepresentable {
    let webView: WKWebView

    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
