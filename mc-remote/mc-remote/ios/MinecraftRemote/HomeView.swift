import SwiftUI
import UIKit

struct HomeView: View {
    @EnvironmentObject var app: AppState

    var body: some View {
        let s = app.status
        ScrollView {
            VStack(spacing: 14) {
                HStack {
                    Circle().fill(s?.running == true ? Color.mcGreen : Color.mcRed)
                        .frame(width: 11, height: 11)
                    Text(s?.serverName ?? "Server").font(.title3.bold())
                    Spacer()
                }

                // address
                VStack(spacing: 6) {
                    Text("SERVER ADDRESS").font(.caption2).tracking(1.5).foregroundStyle(Color.mcMuted)
                    Text(s?.publicAddress ?? "—")
                        .font(.system(size: 30, weight: .heavy, design: .rounded))
                        .monospacedDigit()
                }
                .frame(maxWidth: .infinity).panel()
                .overlay(alignment: .topTrailing) {
                    Button("copy") { UIPasteboard.general.string = s?.publicAddress ?? ""; app.toastFlash("address copied") }
                        .font(.caption2).padding(6).foregroundStyle(Color.mcMuted)
                }

                // players
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(s?.players ?? []) { p in
                        HStack(spacing: 10) {
                            HeadView(name: p.name, size: 30)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(p.name).font(.callout.weight(.semibold))
                                Text(dimShort(p.dim)).font(.caption2).foregroundStyle(Color.mcMuted)
                            }
                            Spacer()
                            Text(app.uptimeText(for: p.name)).font(.caption).foregroundStyle(Color.mcMuted)
                        }
                    }
                    Text(serverLine(s)).font(.footnote).foregroundStyle(Color.mcMuted).padding(.top, 4)
                }
                .frame(maxWidth: .infinity, alignment: .leading).panel()

                // quick actions
                HStack(spacing: 12) {
                    QuickButton(icon: "sun.max.fill", label: "Day", color: .mcGreen) {
                        app.act({ try await app.api.post("/api/time", ["value": "day"]) }, "set to day")
                    }
                    QuickButton(icon: "moon.fill", label: "Night", color: .mcBlue) {
                        app.act({ try await app.api.post("/api/time", ["value": "night"]) }, "set to night")
                    }
                    if s?.running == true {
                        QuickButton(icon: "power", label: "Stop", color: .mcRed) {
                            app.act({ try await app.api.post("/api/server/stop") }, "stopping…")
                        }
                    } else {
                        QuickButton(icon: "play.fill", label: "Start", color: .mcGreen) {
                            app.act({ try await app.api.post("/api/server/start") }, "starting…")
                        }
                    }
                }

                // time + weather chips
                VStack(alignment: .leading, spacing: 10) {
                    Text("TIME OF DAY").font(.caption2).tracking(1.5).foregroundStyle(Color.mcMuted)
                    chipRow([("Dawn", 0), ("Noon", 6000), ("Dusk", 12000), ("Midnight", 18000)]) { v in
                        app.act({ try await app.api.post("/api/time", ["value": v]) }, "time set")
                    }
                    Text("WEATHER").font(.caption2).tracking(1.5).foregroundStyle(Color.mcMuted)
                    HStack {
                        ForEach(["clear", "rain", "thunder"], id: \.self) { w in
                            Button(w.capitalized) { app.act({ try await app.api.post("/api/weather", ["type": w]) }, "weather set") }
                                .buttonStyle(ChipStyle())
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading).panel()
            }
            .padding()
        }
    }

    func serverLine(_ s: Status?) -> String {
        guard let s, s.running else { return "server offline" }
        if s.uptimeMs > 1000 {
            let m = Int(s.uptimeMs / 60000)
            return "\(s.playerCount) of \(s.maxPlayers) · server up \(m)m"
        }
        return "\(s.playerCount) of \(s.maxPlayers) players online"
    }

    @ViewBuilder
    func chipRow(_ items: [(String, Int)], action: @escaping (Int) -> Void) -> some View {
        HStack {
            ForEach(items, id: \.0) { item in
                Button(item.0) { action(item.1) }.buttonStyle(ChipStyle())
            }
        }
    }
}

struct QuickButton: View {
    let icon: String; let label: String; let color: Color; let action: () -> Void
    var body: some View {
        Button(action: action) {
            VStack(spacing: 6) {
                Image(systemName: icon).font(.title2)
                Text(label).font(.subheadline.weight(.bold))
            }
            .frame(maxWidth: .infinity).padding(.vertical, 16)
            .background(color, in: RoundedRectangle(cornerRadius: 16))
            .foregroundStyle(.white)
        }
    }
}

struct ChipStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .padding(.horizontal, 13).padding(.vertical, 9)
            .background(configuration.isPressed ? Color.mcGreen : Color.white.opacity(0.08),
                        in: RoundedRectangle(cornerRadius: 11))
            .foregroundStyle(.white)
    }
}

struct HeadView: View {
    let name: String; var size: CGFloat = 30
    var body: some View {
        AsyncImage(url: API.headURL(name, size: Int(size) * 2)) { img in
            img.resizable().interpolation(.none)
        } placeholder: {
            ZStack { colorFor(name); Text(String(name.prefix(1)).uppercased()).font(.caption.bold()).foregroundStyle(.white) }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: size * 0.22))
    }
}
