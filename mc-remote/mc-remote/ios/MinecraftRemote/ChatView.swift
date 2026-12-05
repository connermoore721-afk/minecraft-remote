import SwiftUI

struct ChatView: View {
    @EnvironmentObject var app: AppState
    @State private var text = ""

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Chat").font(.title3.bold())
                Spacer()
                Text("\(app.status?.playerCount ?? 0) playing").font(.footnote).foregroundStyle(Color.mcMuted)
            }.padding([.horizontal, .top])

            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 8) {
                        ForEach(app.events.suffix(150)) { ev in
                            row(ev).id(ev.id)
                        }
                    }.padding()
                }
                .onChange(of: app.events.count) { _ in
                    if let last = app.events.last { withAnimation { proxy.scrollTo(last.id, anchor: .bottom) } }
                }
            }

            HStack(spacing: 8) {
                TextField("Message the server…", text: $text)
                    .padding(10).background(Color.black.opacity(0.3), in: RoundedRectangle(cornerRadius: 12))
                    .autocorrectionDisabled()
                Button("Send") { send() }
                    .bold().padding(.horizontal, 16).padding(.vertical, 10)
                    .background(Color.mcGreen, in: RoundedRectangle(cornerRadius: 12)).foregroundStyle(.white)
            }.padding()
        }
    }

    func send() {
        let t = text.trimmingCharacters(in: .whitespaces)
        guard !t.isEmpty else { return }
        text = ""
        app.act({ try await app.api.post("/api/say", ["text": t]) })
    }

    @ViewBuilder
    func row(_ ev: Event) -> some View {
        switch ev.kind {
        case "chat":
            VStack(alignment: ev.player == "Server" ? .trailing : .leading, spacing: 2) {
                Text(ev.player ?? "").font(.caption.bold()).foregroundStyle(colorFor(ev.player ?? ""))
                Text(ev.text ?? "").font(.callout)
            }
            .padding(10)
            .background(ev.player == "Server" ? Color.mcGreen.opacity(0.22) : Color.mcPanel,
                        in: RoundedRectangle(cornerRadius: 13))
            .frame(maxWidth: .infinity, alignment: ev.player == "Server" ? .trailing : .leading)
        case "join":
            sys("\(ev.player ?? "") joined", Color.green.opacity(0.8))
        case "leave":
            sys("\(ev.player ?? "") left", Color.orange.opacity(0.8))
        case "death":
            sys("☠ " + (ev.text ?? ""), Color.mcMuted)
        case "advancement":
            sys("★ " + (ev.text ?? ""), Color.mcMuted)
        default:
            sys(ev.text ?? "", Color.mcMuted)
        }
    }

    func sys(_ t: String, _ c: Color) -> some View {
        Text(t).font(.footnote).foregroundStyle(c)
            .padding(.horizontal, 12).padding(.vertical, 5)
            .background(Color.black.opacity(0.3), in: Capsule())
            .frame(maxWidth: .infinity, alignment: .center)
    }
}
