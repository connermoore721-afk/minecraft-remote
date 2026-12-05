import SwiftUI

extension Color {
    static let mcBG0 = Color(red: 0.04, green: 0.08, blue: 0.04)
    static let mcBG1 = Color(red: 0.08, green: 0.16, blue: 0.08)
    static let mcGreen = Color(red: 0.30, green: 0.69, blue: 0.25)
    static let mcBlue = Color(red: 0.29, green: 0.42, blue: 1.0)
    static let mcRed = Color(red: 0.90, green: 0.26, blue: 0.23)
    static let mcPanel = Color.black.opacity(0.35)
    static let mcMuted = Color(red: 0.61, green: 0.69, blue: 0.59)
}

struct PanelBackground: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(16)
            .background(Color.mcPanel)
            .overlay(RoundedRectangle(cornerRadius: 20).stroke(Color.mcGreen.opacity(0.18)))
            .clipShape(RoundedRectangle(cornerRadius: 20))
    }
}
extension View { func panel() -> some View { modifier(PanelBackground()) } }

struct AppBackground: View {
    var body: some View {
        LinearGradient(colors: [Color.mcBG1, Color.mcBG0],
                       startPoint: .top, endPoint: .bottom)
            .ignoresSafeArea()
    }
}

func colorFor(_ name: String) -> Color {
    var h = 0
    for c in name.unicodeScalars { h = (h &* 31 &+ Int(c.value)) % 360 }
    return Color(hue: Double(h) / 360.0, saturation: 0.55, brightness: 0.75)
}
