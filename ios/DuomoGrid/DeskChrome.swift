import DuomoShared
import SwiftUI

/// The bar above the desk for when the desk's own Settings may be out of reach.
struct DeskHeader: View {
    let host: String
    let editPairing: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Text(host).lineLimit(1)
            Spacer()
            Button("Connection", action: editPairing)
                .fontWeight(.medium)
                .frame(minHeight: Theme.controlHeight)
        }
        .font(.footnote)
        .foregroundStyle(Theme.ink)
        .tint(Theme.ink)
        .padding(.horizontal)
    }
}

/// In place of the desk when its page does not load.
struct DeskUnreachable: View {
    let host: String
    let retry: () -> Void
    let editPairing: () -> Void

    var body: some View {
        SetupFrame {
            Image("AppMark")
                .resizable()
                .frame(width: 80, height: 80)
                // The icon's own corner, 22 % of the side.
                .clipShape(RoundedRectangle(cornerRadius: 80 * 0.22))
                .accessibilityHidden(true)
            SetupTitle("The server does not answer")
            Text(host)
            Text("Shared listings are kept on this phone and sent later.").foregroundStyle(Theme.muted)
        } action: {
            VStack(spacing: 8) {
                Button("Try again", action: retry)
                Button("Change connection", action: editPairing)
                    .buttonStyle(DuomoButtonStyle())
            }
        }
    }
}
