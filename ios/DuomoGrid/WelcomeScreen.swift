import DuomoShared
import SwiftUI

/// The first screen of an app without a pairing.
struct WelcomeScreen: View {
    let setup: Setup

    var body: some View {
        SetupFrame {
            Image("AppMark")
                .resizable()
                .frame(width: 80, height: 80)
                // The icon's own corner, 22 % of the side.
                .clipShape(RoundedRectangle(cornerRadius: 80 * 0.22))
                .accessibilityHidden(true)
            SetupTitle("Find the right home, together")
            row(
                "square.and.arrow.down", "Save from the portals",
                "Share a listing from ImmoScout24, Immowelt or baupilot.com."
            )
            row(
                "eurosign.circle", "See what it really costs",
                "Purchase costs, loan and energy, as one figure each month."
            )
            row("person.2", "Decide together", "Ratings, notes and viewings, shared by your household.")
        } action: {
            Button("Get started") { setup.start() }
        }
    }

    private func row(_ icon: String, _ title: LocalizedStringKey, _ text: LocalizedStringKey) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Image(systemName: icon)
                .frame(width: 28)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(title).fontWeight(.semibold)
                Text(text).font(.footnote).foregroundStyle(Theme.muted)
            }
        }
        .padding(.top, 8)
        .accessibilityElement(children: .combine)
    }
}
