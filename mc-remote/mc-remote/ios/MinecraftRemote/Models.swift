import Foundation

struct Status: Codable {
    var serverName: String
    var publicAddress: String
    var running: Bool
    var rconOk: Bool
    var uptimeMs: Double
    var players: [Player]
    var playerCount: Int
    var maxPlayers: Int
    var time: TimeInfo
    var dimensions: [String]
    var dimensionCounts: [String: Int]
    var lastUpdate: Double
}

struct Player: Codable, Identifiable, Equatable {
    var name: String
    var dim: String
    var x: Double
    var y: Double
    var z: Double
    var yaw: Double
    var id: String { name }
}

struct TimeInfo: Codable { var daytime: Int; var phase: String }

struct Event: Codable, Identifiable, Equatable {
    var id: Int
    var ts: Double
    var kind: String
    var player: String?
    var text: String?
}

struct ConsoleRow: Codable, Identifiable { var id: Int; var ts: Double; var line: String }

// SSE envelope: {type, status?, event?, row?}
struct StreamEnvelope: Decodable {
    var type: String
    var status: Status?
    var event: Event?
    var row: ConsoleRow?
}

enum Dim: String, CaseIterable {
    case overworld = "minecraft:overworld"
    case nether = "minecraft:the_nether"
    case end = "minecraft:the_end"
    var short: String {
        switch self {
        case .overworld: return "Overworld"
        case .nether: return "Nether"
        case .end: return "End"
        }
    }
}

func dimShort(_ raw: String) -> String { Dim(rawValue: raw)?.short ?? raw }
