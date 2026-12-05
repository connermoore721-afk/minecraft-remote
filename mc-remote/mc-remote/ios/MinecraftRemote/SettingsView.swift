import SwiftUI

struct SettingsView: View {
    @EnvironmentObject var app: AppState
    @State private var url = ""
    @State private var token = ""

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                HStack { Text("Settings").font(.title3.bold()); Spacer() }

                VStack(spacing: 0) {
                    kv("Connection", app.connected ? "connected" : "offline")
                    Divider().overlay(Color.mcGreen.opacity(0.15))
                    kv("RCON", app.status?.rconOk == true ? "online" : "offline")
                    Divider().overlay(Color.mcGreen.opacity(0.15))
                    kv("Server", app.status?.serverName ?? "—")
                }.panel()

                VStack(alignment: .leading, spacing: 10) {
                    Text("Agent address").font(.caption).foregroundStyle(Color.mcMuted)
                    TextField("", text: $url).textFieldStyle(.roundedBorder)
                        .autocorrectionDisabled().textInputAutocapitalization(.never).keyboardType(.URL)
                    Text("Access token").font(.caption).foregroundStyle(Color.mcMuted)
                    SecureField("", text: $token).textFieldStyle(.roundedBorder)
                    Button("Save & reconnect") {
                        app.base = url.trimmingCharacters(in: .whitespaces)
                        app.token = token.trimmingCharacters(in: .whitespaces)
                        Task { await app.connect() }
                    }
                    .frame(maxWidth: .infinity).padding(12)
                    .background(Color.mcGreen, in: RoundedRectangle(cornerRadius: 12)).foregroundStyle(.white)
                    Button("Forget this server") { app.logout() }
                        .frame(maxWidth: .infinity).padding(12)
                        .foregroundStyle(Color.mcMuted)
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.mcMuted.opacity(0.4)))
                }.panel()

                Text("Minecraft Remote · companion app")
                    .font(.caption).foregroundStyle(Color.mcMuted)
            }.padding()
        }
        .onAppear { url = app.base; token = app.token }
    }

    func kv(_ k: String, _ v: String) -> some View {
        HStack { Text(k).foregroundStyle(Color.mcMuted); Spacer(); Text(v).bold() }.padding(.vertical, 9)
    }
}
