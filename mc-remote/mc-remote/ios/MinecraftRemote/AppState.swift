import Foundation
import SwiftUI

@MainActor
final class AppState: ObservableObject {
    @Published var base: String = UserDefaults.standard.string(forKey: "mcr.url") ?? ""
    @Published var token: String = UserDefaults.standard.string(forKey: "mcr.token") ?? ""

    @Published var connected = false
    @Published var connecting = false
    @Published var connectError: String?

    @Published var status: Status?
    @Published var events: [Event] = []
    @Published var console: [ConsoleRow] = []
    @Published var selectedDim: Dim = .overworld
    @Published var toast: String?

    private(set) var firstSeen: [String: Date] = [:]
    private var lastEventId = 0
    private var streamTask: Task<Void, Never>?

    var api: API { API(base: base, token: token) }

    var hasCredentials: Bool { !base.isEmpty && !token.isEmpty }

    func connect() async {
        guard hasCredentials else { connected = false; return }
        connecting = true; connectError = nil
        do {
            let s = try await api.status()
            status = s
            trackSeen(s.players)
            events = (try? await api.events()) ?? []
            lastEventId = events.map(\.id).max() ?? 0
            console = (try? await api.consoleHistory()) ?? []
            connected = true
            saveCreds()
            startStream()
        } catch {
            connected = false
            connectError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
        connecting = false
    }

    func saveCreds() {
        UserDefaults.standard.set(base, forKey: "mcr.url")
        UserDefaults.standard.set(token, forKey: "mcr.token")
    }

    func logout() {
        streamTask?.cancel()
        UserDefaults.standard.removeObject(forKey: "mcr.url")
        UserDefaults.standard.removeObject(forKey: "mcr.token")
        base = ""; token = ""; connected = false; status = nil; events = []; console = []
    }

    private func startStream() {
        streamTask?.cancel()
        streamTask = Task { [weak self] in
            guard let self else { return }
            while !Task.isCancelled {
                await self.api.stream { env in
                    Task { @MainActor in self.handle(env) }
                }
                if Task.isCancelled { break }
                try? await Task.sleep(nanoseconds: 2_000_000_000) // reconnect
            }
        }
    }

    private func handle(_ env: StreamEnvelope) {
        switch env.type {
        case "status":
            if let s = env.status { status = s; trackSeen(s.players) }
        case "event":
            if let e = env.event { addEvent(e) }
        case "console":
            if let r = env.row {
                console.append(r)
                if console.count > 600 { console.removeFirst(console.count - 600) }
            }
        default: break
        }
    }

    private func addEvent(_ e: Event) {
        if e.id <= lastEventId { return }
        lastEventId = e.id
        events.append(e)
        if events.count > 400 { events.removeFirst(events.count - 400) }
        if e.kind == "join" { toastFlash("🟢 \(e.player ?? "") joined") }
        if e.kind == "leave" { toastFlash("⚪ \(e.player ?? "") left") }
    }

    private func trackSeen(_ players: [Player]) {
        let now = Date()
        let names = Set(players.map(\.name))
        for n in names where firstSeen[n] == nil { firstSeen[n] = now }
        for n in firstSeen.keys where !names.contains(n) { firstSeen[n] = nil }
    }

    func uptimeText(for name: String) -> String {
        guard let d = firstSeen[name] else { return "online" }
        let m = Int(Date().timeIntervalSince(d) / 60)
        if m < 1 { return "<1m" }
        if m < 60 { return "\(m)m" }
        return "\(m/60)h \(m%60)m"
    }

    func toastFlash(_ msg: String) {
        toast = msg
        Task { try? await Task.sleep(nanoseconds: 2_300_000_000); if toast == msg { toast = nil } }
    }

    // ---- actions
    func act(_ block: @escaping () async throws -> Void, _ ok: String? = nil) {
        Task {
            do { try await block(); if let ok { toastFlash(ok) } }
            catch { toastFlash("⚠︎ " + ((error as? LocalizedError)?.errorDescription ?? "failed")) }
        }
    }

    func players(in dim: Dim) -> [Player] { (status?.players ?? []).filter { $0.dim == dim.rawValue } }
}
