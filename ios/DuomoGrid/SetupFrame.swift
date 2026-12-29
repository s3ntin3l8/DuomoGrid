import DuomoShared
import SwiftUI

/// The frame of the setup screens: the texts scroll, and the solid button stays at the bottom, above the keyboard.
struct SetupFrame<Content: View, Action: View>: View {
    var problem: SetupProblem?
    @ViewBuilder let content: Content
    @ViewBuilder let action: Action

    private static var width: CGFloat { 520 }

    var body: some View {
        ScrollViewReader { scroll in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    content
                    if let problem {
                        Text(problem.message)
                            .foregroundStyle(Theme.bad)
                            .id(Self.problemId)
                    }
                }
                .frame(maxWidth: Self.width, alignment: .leading)
                .padding(24)
                .frame(maxWidth: .infinity)
            }
            .scrollBounceBehavior(.basedOnSize)
            .onChange(of: problem) { _, new in
                guard let new else { return }
                // With the keyboard open or a large font the sentence can be out of sight.
                scroll.scrollTo(Self.problemId, anchor: .bottom)
                AccessibilityNotification.Announcement(String(localized: new.message)).post()
            }
        }
        // Covers the status bar, so that scrolled text does not run under the clock.
        .safeAreaInset(edge: .top, spacing: 0) {
            Color.clear.frame(height: 0).background(Theme.sheet)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            action
                .buttonStyle(DuomoButtonStyle(solid: true))
                .frame(maxWidth: Self.width)
                .padding(.horizontal, 24)
                .padding(.vertical, 12)
                .frame(maxWidth: .infinity)
                .background(Theme.sheet)
        }
        .background(Theme.sheet)
        .foregroundStyle(Theme.ink)
        .tint(Theme.ink)
    }

    private static var problemId: String { "problem" }
}

/// The serif title of a setup screen.
struct SetupTitle: View {
    let text: LocalizedStringKey

    init(_ text: LocalizedStringKey) {
        self.text = text
    }

    var body: some View {
        Text(text)
            .font(.system(.title, design: .serif).weight(.semibold))
            .accessibilityAddTraits(.isHeader)
    }
}

/// The label of the solid button, with a spinner while the server is asked.
struct SetupButtonLabel: View {
    let text: LocalizedStringKey
    let busy: Bool

    var body: some View {
        HStack(spacing: 8) {
            if busy { ProgressView().tint(Theme.onSolid) }
            Text(text)
        }
    }
}

extension View {
    /// The box of a text field.
    func setupField() -> some View {
        textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .submitLabel(.go)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .frame(minHeight: Theme.controlHeight)
            .overlay(RoundedRectangle(cornerRadius: Theme.controlRadius).strokeBorder(Theme.lineField))
    }
}

extension SetupProblem {
    var message: LocalizedStringResource {
        switch self {
        case .badAddress:
            "Enter the server's https address without a path, for example https://duomogrid.example.org."
        case .notDuomoGrid: "There is no DuomoGrid at this address."
        case .noAnswer: "The server does not answer. Is the phone on the right network?"
        case .tokenRefused: "The server refused this token. Check it and try again."
        case .notConfigured: "The server has no INGEST_TOKEN set."
        case .signInPage: "The sign-in page in front of this server did not let the token check through."
        case .notStored: "The pairing could not be stored in the Keychain."
        case .notACode: "This is not a DuomoGrid code."
        case .codeExpired: "The code has expired. Show a new one in the browser and scan it."
        case .codeSignInPage: "The sign-in page in front of this server did not let the one-time code through."
        case .cameraRefused: "DuomoGrid may not use the camera. Allow it in Settings, or type the address."
        case .noScanner: "The QR scanner could not be started. Type the address instead."
        }
    }
}
