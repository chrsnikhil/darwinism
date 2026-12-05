import Foundation

// The colony engine on the laptop (colony/src/server.ts, docs/api.md): GET /state every 3 s, the
// live events over SSE from GET /events, and the owner's POST /approve/:id and /deny/:id (with
// the owner token, `Authorization: Bearer <token>`, when the engine has one). Every field is
// decoded leniently (anything may be missing, numbers may come as strings), so a change in the
// engine can't blank the app.

// MARK: - lenient JSON

struct AnyKey: CodingKey {
    var stringValue: String
    var intValue: Int?
    init(_ s: String) { stringValue = s }
    init?(stringValue: String) { self.stringValue = stringValue }
    init?(intValue: Int) { stringValue = String(intValue); self.intValue = intValue }
}

/// one element of a list that may fail to decode on its own, without failing the list
struct Lenient<T: Decodable>: Decodable {
    let value: T?
    init(from decoder: Decoder) throws { value = try? T(from: decoder) }
}

extension KeyedDecodingContainer where K == AnyKey {
    func num(_ k: String) -> Double? {
        let key = AnyKey(k)
        if let d = try? decodeIfPresent(Double.self, forKey: key) { return d }
        if let s = try? decodeIfPresent(String.self, forKey: key) { return Double(s) }
        return nil
    }

    func str(_ k: String) -> String? {
        let key = AnyKey(k)
        if let s = try? decodeIfPresent(String.self, forKey: key) { return s }
        if let d = try? decodeIfPresent(Double.self, forKey: key) { return String(d) }
        return nil
    }

    func bool(_ k: String) -> Bool? { try? decodeIfPresent(Bool.self, forKey: AnyKey(k)) }

    func strings(_ k: String) -> [String] {
        ((try? decodeIfPresent([Lenient<String>].self, forKey: AnyKey(k))) ?? []).compactMap(\.value)
    }

    func date(_ k: String) -> Date? { str(k).flatMap(ColonyTime.parse) }

    func object(_ k: String) -> KeyedDecodingContainer<AnyKey>? {
        try? nestedContainer(keyedBy: AnyKey.self, forKey: AnyKey(k))
    }

    func list<T: Decodable>(_ k: String, _ t: T.Type) -> [T] {
        ((try? decodeIfPresent([Lenient<T>].self, forKey: AnyKey(k))) ?? []).compactMap(\.value)
    }

    /// an object of numbers (genes, books, laws)
    func numbers(_ k: String) -> [String: Double] {
        guard let c = object(k) else { return [:] }
        var out: [String: Double] = [:]
        for key in c.allKeys { if let v = c.num(key.stringValue) { out[key.stringValue] = v } }
        return out
    }
}

enum ColonyTime {
    nonisolated(unsafe) private static let withFraction: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    nonisolated(unsafe) private static let plain = ISO8601DateFormatter()

    static func parse(_ s: String) -> Date? { withFraction.date(from: s) ?? plain.date(from: s) }
}

// MARK: - GET /state

struct ColonyState: Decodable, Equatable {
    /// false when the engine is up but no colony has been started yet (no genesis)
    var exists = false
    var name = "agent-os"
    var network = "testnet"
    var treasury = ""
    var tick = 0
    var startEnergy = 20.0
    var laws: [String: Double] = [:]
    var price: Double?
    /// USDC per HBAR at the trading venue (the testnet pool)
    var venue: Double?
    /// time-lapse mode: the market hour being replayed
    var replayAt: Date?
    var brain = "genes"
    var news: ColonyNews?
    var agents: [ColonyAgent] = []
    var approvals: [ColonyApproval] = []
    var antibodies: [ColonyAntibody] = []
    var nursery: ColonyNursery?
    var hashscan = "https://hashscan.io/testnet"

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        if let col = c.object("colony") {
            exists = true
            name = col.str("name") ?? name
            network = col.str("network") ?? network
            treasury = col.object("treasury")?.str("id") ?? ""
            tick = Int(col.num("tick") ?? 0)
            startEnergy = col.num("startEnergy") ?? startEnergy
            laws = col.numbers("laws")
        }
        price = c.num("price")
        venue = c.num("venue")
        replayAt = c.object("replay")?.num("at").map { Date(timeIntervalSince1970: $0) }
        brain = c.str("brain") ?? brain
        news = try? c.decodeIfPresent(ColonyNews.self, forKey: AnyKey("news"))
        agents = c.list("agents", ColonyAgent.self)
        approvals = c.list("approvals", ColonyApproval.self)
        antibodies = c.list("antibodies", ColonyAntibody.self)
        nursery = try? c.decodeIfPresent(ColonyNursery.self, forKey: AnyKey("nursery"))
        hashscan = c.object("links")?.str("hashscan") ?? hashscan
    }

    func law(_ k: String) -> Double { laws[k] ?? ColonyLaws.defaults[k] ?? 0 }
    var living: [ColonyAgent] { agents.filter(\.alive) }
}

struct ColonyAgent: Decodable, Equatable, Identifiable {
    var id: String { name }
    var name: String
    var species: String
    var genes: [String: Double]
    var dna: String
    var gen: Int
    var parents: [String]
    var account: String
    var evm: String
    var born: Date?
    var died: Date?
    var cause: String?
    var alive: Bool
    var energy: Double
    var fitness: Double
    var books: [String: Double]
    var last: ColonyDecision?
    var ens: String?
    /// its trading at real prices: the paper book's worth in USD, its growth, and its lead over just holding
    var paper: [String: Double]
    /// under selection: its wealth (the book, USD), its lead over holding, and its health (0 death, 1 a child)
    var wealth: Double?
    var edge: Double?
    var health: Double?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        guard let name = c.str("name"), !name.isEmpty else {
            throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "an agent without a name"))
        }
        self.name = name
        species = c.str("species") ?? String(name.split(separator: "-").first ?? "watcher")
        genes = c.numbers("genes")
        dna = c.str("dna") ?? ""
        gen = Int(c.num("gen") ?? 0)
        parents = c.strings("parents")
        account = c.str("id") ?? ""
        evm = c.str("evm") ?? ""
        born = c.date("born")
        died = c.date("died")
        cause = c.str("cause")
        alive = c.bool("alive") ?? (died == nil)
        books = c.numbers("books")
        energy = c.num("energy") ?? books["born"] ?? 0
        fitness = c.num("fitness") ?? 0
        last = try? c.decodeIfPresent(ColonyDecision.self, forKey: AnyKey("last"))
        ens = c.str("ens")
        paper = c.numbers("paperScore")
        wealth = c.num("wealth")
        edge = c.num("edge")
        health = c.num("health")
    }

    func book(_ k: String) -> Double { books[k] ?? 0 }
}

struct ColonyDecision: Decodable, Equatable {
    var action: String
    var reason: String
    var by: String
    var at: Date?

    init(action: String, reason: String, by: String, at: Date?) {
        self.action = action
        self.reason = reason
        self.by = by
        self.at = at
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        action = c.str("action") ?? "hold"
        reason = c.str("reason") ?? ""
        by = c.str("by") ?? "genes"
        at = c.date("at")
    }
}

struct ColonyApproval: Decodable, Equatable, Identifiable {
    var id: String
    var agent: String
    var action: String
    var hbarValue: Double
    var reason: String
    var yes: [String]
    var no: [String]
    var stake: Double
    var status: String
    var createdAt: Date?

    init(id: String, agent: String, action: String, hbarValue: Double, reason: String, yes: [String], no: [String], stake: Double, status: String, createdAt: Date?) {
        self.id = id
        self.agent = agent
        self.action = action
        self.hbarValue = hbarValue
        self.reason = reason
        self.yes = yes
        self.no = no
        self.stake = stake
        self.status = status
        self.createdAt = createdAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        guard let id = c.str("id") ?? c.str("scheduleId") else {
            throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "an approval without an id"))
        }
        self.id = id
        agent = c.str("agent") ?? ""
        action = c.str("action") ?? "buy"
        hbarValue = c.num("hbarValue") ?? c.num("size") ?? 0
        reason = c.str("reason") ?? ""
        yes = c.strings("yes")
        no = c.strings("no")
        stake = c.num("stake") ?? 0
        status = c.str("status") ?? "pending"
        createdAt = c.date("createdAt")
    }

    /// a law change (held on Sepolia), not a capital request
    var isLaw: Bool { action == "law" }
}

struct ColonyAntibody: Decodable, Equatable {
    var text: String
    var from: String
    var at: Date?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        text = c.str("text") ?? ""
        from = c.str("from") ?? c.str("agent") ?? ""
        at = c.date("at")
    }
}

struct ColonyNursery: Decodable, Equatable {
    struct Point: Equatable {
        let gen: Int
        let best: Double
        let mean: Double
        let unseen: Double
    }

    var ranAt: Date?
    var dna: String
    var unseenFitness: Double
    var curve: [Point]

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        ranAt = c.date("ranAt")
        dna = c.str("dna") ?? ""
        unseenFitness = c.num("unseenFitness") ?? 0
        curve = c.list("curve", PointJSON.self).map(\.point)
    }

    /// a point as the state gives it ({gen, best, mean, valBest}) or as the event does ([gen, best, mean, valBest])
    private struct PointJSON: Decodable {
        let point: Point
        init(from decoder: Decoder) throws {
            if var a = try? decoder.unkeyedContainer() {
                let g = try a.decode(Double.self), b = try a.decode(Double.self), m = try a.decode(Double.self)
                let v = (try? a.decode(Double.self)) ?? b
                point = Point(gen: Int(g), best: b, mean: m, unseen: v)
                return
            }
            let c = try decoder.container(keyedBy: AnyKey.self)
            point = Point(gen: Int(c.num("gen") ?? 0), best: c.num("best") ?? 0, mean: c.num("mean") ?? 0, unseen: c.num("valBest") ?? c.num("best") ?? 0)
        }
    }
}

struct ColonyNews: Decodable, Equatable {
    var score: Double
    var why: String
    var by: String

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        score = c.num("score") ?? 0
        why = c.str("why") ?? ""
        by = c.str("by") ?? ""
    }
}

// MARK: - GET /events

/// one event, with the fields the app uses (docs/api.md, "Events")
struct ColonyEvent: Decodable {
    var kind: String
    var at: Date?
    var agent: String?
    var seq: Int?
    var action: String?
    var size: Double?
    var reason: String?
    var by: String?
    var from: String?
    var to: String?
    var amount: Double?
    var out: Double?
    var ok: Bool?
    var error: String?
    var text: String?
    var lossPct: Double?
    var what: String?
    var cause: String?
    var status: String?
    var hbarValue: Double?
    var stake: Double?
    var species: String?
    var gen: Int?
    var parents: [String]
    var buyer: String?
    var hbar: Double?
    var tx: String?
    var outsider: Bool?
    var passed: Bool?
    var idea: String?
    /// the law a law event is about
    var key: String?
    /// an explorer link (blocked actions)
    var link: String?
    /// a season's winner and its lead over holding; a trade's fill on the paper book and the book after it
    var winner: String?
    var edge: Double?
    var paperOut: Double?
    var paperIn: Double?
    var book: Double?
    var bookEdge: Double?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        kind = c.str("kind") ?? ""
        at = c.date("at")
        agent = c.str("agent")
        seq = c.num("seq").map { Int($0) }
        action = c.str("action")
        size = c.num("size")
        reason = c.str("reason")
        by = c.str("by")
        from = c.str("from")
        to = c.str("to")
        amount = c.num("amount")
        out = c.num("out")
        ok = c.bool("ok")
        error = c.str("error")
        text = c.str("text")
        lossPct = c.num("lossPct")
        what = c.str("what")
        cause = c.str("cause")
        status = c.str("status")
        hbarValue = c.num("hbarValue")
        stake = c.num("stake") ?? c.num("stakeReturned") ?? c.num("stakeKept")
        species = c.str("species")
        gen = c.num("gen").map { Int($0) }
        parents = c.strings("parents")
        buyer = c.str("buyer")
        hbar = c.num("hbar")
        tx = c.str("tx")
        key = c.str("key")
        outsider = c.bool("outsider")
        passed = c.bool("passed")
        idea = c.str("idea")
        link = c.str("link")
        winner = c.str("winner")
        edge = c.num("edge")
        let paper = c.object("paper")
        paperOut = paper?.num("out")
        paperIn = paper?.num("in")
        book = paper?.num("usd")
        bookEdge = paper?.num("vsHold")
    }
}

// MARK: - the client

/// what came of the owner's answer to a capital request
enum DecideResult {
    case done
    /// already decided, or expired: nothing left to answer
    case gone
    case failed(String)
}

@MainActor
final class ColonyClient {
    nonisolated static let urlKey = "colonyURL"
    nonisolated static let tokenKey = "colonyToken"
    nonisolated static let defaultURL = "http://192.168.1.10:8790"

    private weak var store: AgentStore?
    private let session: URLSession
    private var pollTask: Task<Void, Never>?
    private var streamTask: Task<Void, Never>?
    private var base: URL?
    private var failures = 0
    /// events already handed on (the stream replays the last few on every reconnect)
    private var seen = Set<String>()
    private var seenOrder: [String] = []

    init(store: AgentStore) {
        self.store = store
        let config = URLSessionConfiguration.ephemeral
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.waitsForConnectivity = false
        config.httpMaximumConnectionsPerHost = 4
        session = URLSession(configuration: config)
    }

    nonisolated static var savedURL: String { UserDefaults.standard.string(forKey: urlKey) ?? defaultURL }
    /// the owner token the engine wants on every POST (colony/.env OWNER_TOKEN); empty for none
    nonisolated static var savedToken: String { UserDefaults.standard.string(forKey: tokenKey) ?? "" }

    func setToken(_ s: String) {
        UserDefaults.standard.set(s.trimmingCharacters(in: .whitespacesAndNewlines), forKey: Self.tokenKey)
    }

    /// "192.168.1.10:8790" -> "http://192.168.1.10:8790" (no trailing slash)
    nonisolated static func normalise(_ s: String) -> String {
        var t = s.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.isEmpty { return defaultURL }
        if !t.contains("://") { t = "http://" + t }
        while t.hasSuffix("/") { t.removeLast() }
        return t
    }

    func start() {
        restart()
    }

    func setURL(_ s: String) {
        let t = Self.normalise(s)
        UserDefaults.standard.set(t, forKey: Self.urlKey)
        restart()
    }

    func restart() {
        pollTask?.cancel()
        streamTask?.cancel()
        let url = Self.savedURL
        base = URL(string: url)
        failures = 0
        store?.colonyURL = url
        diagf("AgentBots: colony engine at %@", url)
        pollTask = Task { [weak self] in
            while !Task.isCancelled {
                await self?.refresh()
                try? await Task.sleep(nanoseconds: 3_000_000_000)
            }
        }
        streamTask = Task { [weak self] in await self?.listen() }
    }

    /// read the whole colony now
    func refresh() async {
        guard let base else { return }
        let req = URLRequest(url: base.appendingPathComponent("state"), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 4)
        do {
            let (data, resp) = try await session.data(for: req)
            guard (resp as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
            let state = try JSONDecoder().decode(ColonyState.self, from: data)
            if Task.isCancelled { return }
            failures = 0
            store?.colonyLoaded(state)
        } catch {
            if Task.isCancelled || (error as? URLError)?.code == .cancelled { return }
            failures += 1
            diagf("AgentBots: colony state failed (%d): %@", failures, error.localizedDescription)
            // one slow answer isn't an outage; two in a row are (the first one counts before any data came)
            if failures >= 2 || store?.colonyOnline != true { store?.colonyUnreachable(Self.describe(error)) }
        }
    }

    /// an event changed the colony (a birth, a death, an approval): read the state now, not in 3 s
    func refreshSoon() {
        Task { [weak self] in await self?.refresh() }
    }

    /// The live events. `bytes.lines` drops the blank lines between messages, so each `data:` line
    /// is taken as one whole event (the engine writes every event on a single line).
    private func listen() async {
        var attempt = 0
        while !Task.isCancelled {
            guard let base, var comps = URLComponents(url: base.appendingPathComponent("events"), resolvingAgainstBaseURL: false) else { return }
            comps.queryItems = [URLQueryItem(name: "last", value: "30")]
            guard let url = comps.url else { return }
            var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 75)
            req.setValue("text/event-stream", forHTTPHeaderField: "Accept")
            do {
                let (bytes, resp) = try await session.bytes(for: req)
                guard (resp as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
                let opened = Date()
                attempt = 0
                diagf("AgentBots: colony events connected")
                for try await line in bytes.lines {
                    if Task.isCancelled { return }
                    guard line.hasPrefix("data:") else { continue }
                    let json = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
                    guard let data = json.data(using: .utf8), let ev = try? JSONDecoder().decode(ColonyEvent.self, from: data), !ev.kind.isEmpty else { continue }
                    let key = "\(ev.seq ?? -1)|\(ev.kind)|\(ev.agent ?? "")|\(ev.at?.timeIntervalSince1970 ?? 0)"
                    guard !seen.contains(key) else { continue }
                    remember(key)
                    // the replay on connect is history: it goes in the log, but nothing jumps. It all
                    // comes at once; anything after it, or stamped in the last 20 s, is live (so a
                    // phone clock that's off can't silence the room)
                    let live = Date().timeIntervalSince(opened) > 1.5 || (ev.at ?? .distantPast) > opened.addingTimeInterval(-20)
                    store?.colonyEvent(ev, live: live)
                }
            } catch {
                if Task.isCancelled || (error as? URLError)?.code == .cancelled { return }
                diagf("AgentBots: colony events dropped: %@", error.localizedDescription)
            }
            if Task.isCancelled { return }
            attempt += 1
            try? await Task.sleep(nanoseconds: UInt64(min(15, 2 * attempt)) * 1_000_000_000)
        }
    }

    private func remember(_ key: String) {
        seen.insert(key)
        seenOrder.append(key)
        if seenOrder.count > 400 {
            for k in seenOrder.prefix(100) { seen.remove(k) }
            seenOrder.removeFirst(100)
        }
    }

    /// a POST the owner makes, with the owner token when there is one
    private func ownerRequest(_ path: [String], timeout: TimeInterval = 40) -> URLRequest? {
        guard var url = base else { return nil }
        for p in path { url = url.appendingPathComponent(p) }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        req.httpMethod = "POST"
        let token = Self.savedToken
        if !token.isEmpty { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        return req
    }

    /// the owner's answer to a capital request
    func decide(_ id: String, approve: Bool) async -> DecideResult {
        guard let req = ownerRequest([approve ? "approve" : "deny", id]) else { return .failed("No engine address") }
        do {
            let (data, resp) = try await session.data(for: req)
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            switch code {
            case 200:
                await refresh()
                return .done
            case 401, 403:
                return .failed("Owner token needed: add it in Settings")
            case 404:
                refreshSoon()
                return .gone
            default:
                let message = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? String
                return .failed(message ?? "The engine said \(code)")
            }
        } catch {
            return .failed(Self.describe(error))
        }
    }

    /// the owner feeds an agent past its birth line (a treasury transfer); it has a child at the next
    /// tick, once its newborn grace is over. Returns the HBAR sent and the ticks to wait, or a problem.
    func feed(_ agent: String) async -> (hbar: Double, waitTicks: Int)? {
        guard let req = ownerRequest(["feed", agent], timeout: 60) else { return nil }
        guard let (data, resp) = try? await session.data(for: req), (resp as? HTTPURLResponse)?.statusCode == 200,
              let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        return ((j["hbar"] as? NSNumber)?.doubleValue ?? 0, (j["waitTicks"] as? NSNumber)?.intValue ?? 0)
    }

    /// the demo's rogue agent: it tries to cheat and the chain says no (two `blocked` events)
    func rogue(_ agent: String) async -> String? {
        guard let req = ownerRequest(["demo", "rogue", agent], timeout: 60) else { return "No engine address" }
        do {
            let (_, resp) = try await session.data(for: req)
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            if code == 401 || code == 403 { return "Owner token needed: add it in Settings" }
            return code == 200 ? nil : "The engine said \(code)"
        } catch {
            return Self.describe(error)
        }
    }

    static func describe(_ error: Error) -> String {
        guard let u = error as? URLError else { return "Can't read the colony" }
        switch u.code {
        case .timedOut: return "No answer from the engine"
        case .cannotConnectToHost, .cannotFindHost: return "Can't reach the engine"
        case .notConnectedToInternet, .networkConnectionLost: return "No network"
        case .appTransportSecurityRequiresSecureConnection: return "Blocked: http isn't allowed to this address"
        case .badServerResponse: return "The engine gave a bad answer"
        default: return u.localizedDescription
        }
    }
}
