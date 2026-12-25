import CoreGraphics
import Foundation
import ImageIO

/// The two extras of the saved sheet. Both are best effort: any failure leaves the sheet without the figure or photo.
public enum ShareFetch {
    static let maxPhotoBytes = 5 * 1024 * 1024

    /// The monthly budget from `GET /assumptions`. Nothing is requested without a token, and a redirect is not followed.
    public static func budget(_ pairing: Pairing, session: URLSession = ServerSink.defaultSession) async -> Double? {
        guard !pairing.token.isEmpty, let url = URL(string: pairing.server + "/assumptions") else { return nil }
        var request = URLRequest(url: url)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(pairing.token)", forHTTPHeaderField: "Authorization")
        guard let (data, response) = try? await session.data(for: request, delegate: NoRedirects()),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let assumptions = object["assumptions"] as? [String: Any]
        else { return nil }
        return (assumptions["monthlyBudgetEur"] as? NSNumber)?.doubleValue
    }

    /// A listing's photo from the portal's image host, scaled down to about `pixels`. Sends no token.
    public static func thumbnail(
        _ url: URL, pixels: Int, session: URLSession = ServerSink.defaultSession
    ) async -> CGImage? {
        guard let (bytes, response) = try? await session.bytes(from: url),
              (response as? HTTPURLResponse)?.statusCode == 200,
              response.expectedContentLength <= Int64(maxPhotoBytes)
        else { return nil }
        // An extension has little memory, so a body without a length is cut off too.
        var data = Data()
        do {
            for try await byte in bytes {
                data.append(byte)
                if data.count > maxPhotoBytes { return nil }
            }
        } catch {
            return nil
        }
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: pixels,
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    }
}
