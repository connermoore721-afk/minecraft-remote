import SwiftUI

struct ConsoleView: View {
    @EnvironmentObject var app: AppState
    @State private var cmd = ""

    var body: some View {
        VStack(spacing: 0) {
            HStack { Text("Console").font(.title3.bold()); Spacer() }.padding([.horizontal, .top])

            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 2) {
                        ForEach(app.console) { r in
                            Text(r.line)
                                .font(.system(size: 12.5, design: .monospaced))
                                .foregroundStyle(color(for: r.line))
                                .textSelection(.enabled)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .id(r.id)
                        }
                    }.padding(12)
                }
                .background(Color.black.opacity(0.4))
                .clipShape(RoundedRectangle(cornerRadius: 14))
                .padding(.horizontal)
                .onChange(of: app.console.count) { _ in
                    if let last = app.console.last { proxy.scrollTo(last.id, anchor: .bottom) }
                }
            }

            HStack(spacing: 8) {
                Text("/").font(.title3.monospaced()).foregroundStyle(Color.mcMuted)
                TextField("time set day", text: $cmd)
                    .font(.system(.body, design: .monospaced))
                    .autocorrectionDisabled().textInputAutocapitalization(.never)
                    .padding(10).background(Color.black.opacity(0.3), in: RoundedRectangle(cornerRadius: 12))
                Button("Run") { run() }
                    .bold().padding(.horizontal, 16).padding(.vertical, 10)
                    .background(Color.mcGreen, in: RoundedRectangle(cornerRadius: 12)).foregroundStyle(.white)
            }.padding()
        }
    }

    func color(for line: String) -> Color {
        if line.hasPrefix(">") { return Color(red: 0.62, green: 0.85, blue: 1.0) }
        if line.contains("WARN") || line.contains("ERROR") { return Color(red: 1.0, green: 0.81, blue: 0.42) }
        return Color.white.opacity(0.9)
    }

    func run() {
        let c = cmd.trimmingCharacters(in: .whitespaces)
        guard !c.isEmpty else { return }
        cmd = ""
        app.act({ try await app.api.post("/api/command", ["command": c]) })
    }
}
