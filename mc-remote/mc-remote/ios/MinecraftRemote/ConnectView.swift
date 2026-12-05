import SwiftUI

struct ConnectView: View {
    @EnvironmentObject var app: AppState
    @State private var url = ""
    @State private var token = ""

    var body: some View {
        VStack(spacing: 14) {
            Text("⛏️").font(.system(size: 48))
            Text("Minecraft Remote").font(.title2.bold())
            Text("Connect to your server's agent").foregroundStyle(Color.mcMuted)

            VStack(alignment: .leading, spacing: 4) {
                Text("Agent address").font(.caption).foregroundStyle(Color.mcMuted)
                TextField("https://your-tunnel.trycloudflare.com", text: $url)
                    .textContentType(.URL).keyboardType(.URL)
                    .autocorrectionDisabled().textInputAutocapitalization(.never)
                    .padding(12).background(Color.black.opacity(0.3), in: RoundedRectangle(cornerRadius: 12))
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("Access token").font(.caption).foregroundStyle(Color.mcMuted)
                SecureField("paste token from agent console", text: $token)
                    .padding(12).background(Color.black.opacity(0.3), in: RoundedRectangle(cornerRadius: 12))
            }

            Button {
                app.base = url.trimmingCharacters(in: .whitespaces)
                app.token = token.trimmingCharacters(in: .whitespaces)
                Task { await app.connect() }
            } label: {
                HStack { if app.connecting { ProgressView().tint(.white) }; Text("Connect").bold() }
                    .frame(maxWidth: .infinity).padding(14)
                    .background(Color.mcGreen, in: RoundedRectangle(cornerRadius: 14))
                    .foregroundStyle(.white)
            }
            if let e = app.connectError { Text(e).font(.footnote).foregroundStyle(Color.mcRed) }
            Spacer()
        }
        .padding(24)
        .frame(maxWidth: 440)
        .onAppear { url = app.base; token = app.token }
    }
}
