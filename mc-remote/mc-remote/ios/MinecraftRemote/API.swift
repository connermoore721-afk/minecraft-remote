import Foundation

enum APIError: LocalizedError {
    case unauthorized, http(Int), badURL, message(String)
    var errorDescription: String? {
        switch self {
        case .unauthorized: return "Unauthorized — check your token"
        case .http(let c): return "Server error (\(c))"
        case .badURL: return "Invalid agent address"
        case .message(let m): return m
        }
    }
}

struct API {
    var base: String
    var token: String

    private func makeURL(_ path: String) -> URL? {
        var b = base.trimmingCharacters(in: .whitespaces)
        if b.hasSuffix("/") { b.removeLast() }
        return URL(string: b + path)
    }

    private func request(_ path: String, method: String = "GET", json: [String: Any]? = nil) throws -> URLRequest {
        guard let url = makeURL(path) else { throw APIError.badURL }
        var r = URLRequest(url: url)
        r.httpMethod = method
        r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let json = json {
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = try JSONSerialization.data(withJSONObject: json)
        }
        return r
    }

    func status() async throws -> Status {
        let r = try request("/api/status")
        let (data, resp) = try await URLSession.shared.data(for: r)
        try check(resp)
        return try JSONDecoder().decode(Status.self, from: data)
    }

    func events() async throws -> [Event] {
        let r = try request("/api/events")
        let (data, resp) = try await URLSession.shared.data(for: r)
        try check(resp)
        struct Wrap: Decodable { var events: [Event] }
        return try JSONDecoder().decode(Wrap.self, from: data).events
    }

    func consoleHistory() async throws -> [ConsoleRow] {
        let r = try request("/api/console")
        let (data, resp) = try await URLSession.shared.data(for: r)
        try check(resp)
        struct Wrap: Decodable { var rows: [ConsoleRow] }
        return try JSONDecoder().decode(Wrap.self, from: data).rows
    }

    @discardableResult
    func post(_ path: String, _ json: [String: Any] = [:]) async throws -> Data {
        let r = try request(path, method: "POST", json: json)
        let (data, resp) = try await URLSession.shared.data(for: r)
        try check(resp)
        return data
    }

    private func check(_ resp: URLResponse) throws {
        guard let h = resp as? HTTPURLResponse else { return }
        if h.statusCode == 401 { throw APIError.unauthorized }
        if h.statusCode >= 400 { throw APIError.http(h.statusCode) }
    }

    // Live SSE stream. Yields decoded envelopes until the task is cancelled.
    func stream(onMessage: @escaping (StreamEnvelope) -> Void) async {
        guard let url = makeURL("/api/stream?token=\(token.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? token)") else { return }
        var req = URLRequest(url: url)
        req.timeoutInterval = TimeInterval(3600)
        req.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        do {
            let (bytes, _) = try await URLSession.shared.bytes(for: req)
            for try await line in bytes.lines {
                guard line.hasPrefix("data:") else { continue }
                let payload = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
                guard let d = payload.data(using: .utf8),
                      let env = try? JSONDecoder().decode(StreamEnvelope.self, from: d) else { continue }
                onMessage(env)
            }
        } catch {
            // caller will reconnect
        }
    }

    static func headURL(_ name: String, size: Int = 64) -> URL? {
        let n = name.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? name
        return URL(string: "https://mc-heads.net/avatar/\(n)/\(size).png")
    }
}
