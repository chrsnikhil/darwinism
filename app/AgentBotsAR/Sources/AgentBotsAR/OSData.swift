import SwiftUI

// The OS's own data: the activity log (filled from the colony's events, see AgentStore) and,
// from agent-os-mockup/app.js, the old market catalogue and notifications (fake, unused now).

let agentPerms: [String: [String]] = [
    "watcher": ["Read your ETH balance on Optimism", "Hire market agents, up to 0.1 HBAR a day"],
    "newsreader": ["Read public news feeds", "Charge 0.02 HBAR a run, paid to its author"],
    "swapper": ["Swap up to 0.25 ETH a day", "Trade only in the agents-only pool"],
]

let agentAuthor: [String: String] = [
    "watcher": "chris.eth",
    "newsreader": "agentmarket.eth",
    "swapper": "chris.eth",
]

struct MarketItem: Identifiable, Equatable {
    let id: String
    let name: String
    let code: String
    let ens: String
    let color: Color
    let color2: Color
    let fee: String
    let blurb: String
    let perms: [String]
    let icon: String
}

let marketItems: [MarketItem] = [
    MarketItem(id: "yieldscout", name: "Yield Scout", code: "YS", ens: "yieldscout.agentmarket.eth", color: Color(uiColor: UIColor(hex: "#ff6b8b")), color2: Color(uiColor: UIColor(hex: "#6a1430")),
               fee: "0.02 HBAR a run", blurb: "Finds the best stable yield across four chains.",
               perms: ["Read your balances on Optimism and Base", "Ask to deposit up to 100 USDC a day", "Charge 0.02 HBAR a run, paid to its author"], icon: "leaf.fill"),
    MarketItem(id: "gasoracle", name: "Gas Oracle", code: "GO", ens: "gasoracle.agentmarket.eth", color: Color(uiColor: UIColor(hex: "#22d3ee")), color2: Color(uiColor: UIColor(hex: "#0b4a5c")),
               fee: "0.005 HBAR a run", blurb: "Tells your other agents when gas is cheap.",
               perms: ["Read public gas prices", "Charge 0.005 HBAR a run, paid to its author"], icon: "fuelpump.fill"),
    MarketItem(id: "sentiment", name: "Sentiment", code: "SE", ens: "sentiment.agentmarket.eth", color: Color(uiColor: UIColor(hex: "#f472b6")), color2: Color(uiColor: UIColor(hex: "#6b1748")),
               fee: "0.01 HBAR a run", blurb: "Scores the mood around any token from posts and news.",
               perms: ["Read public posts and news", "Charge 0.01 HBAR a run, paid to its author"], icon: "gauge.with.needle.fill"),
]

struct ActivityEvent: Identifiable {
    enum Kind { case payment, task, install }
    let id = UUID()
    let kind: Kind
    let title: String
    let body: String
    let amount: String?
    let tx: String?
    let color: Color
    /// when it happened (the engine's time for the colony's events)
    var time = Date()
}

struct Note: Identifiable {
    let id = UUID()
    let title: String
    let body: String
    let color: Color
    let icon: String
}

/// a made-up Hedera transaction ID in the real format (account@seconds.nanos)
func fakeHederaTx() -> String {
    let now = Date().timeIntervalSince1970
    return "0.0.\(Int.random(in: 4_100_000...4_900_000))@\(Int(now)).\(Int.random(in: 100_000_000...999_999_999))"
}

/// "about 2 min ago"
func ago(_ d: Date) -> String {
    let s = Int(Date().timeIntervalSince(d))
    if s < 10 { return "now" }
    if s < 60 { return "\(s) s ago" }
    return "\(s / 60) min ago"
}
