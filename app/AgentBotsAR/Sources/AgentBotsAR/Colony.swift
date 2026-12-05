import SwiftUI
import UIKit

// The colony's vocabulary on the phone: the genome (ported from colony/src/genome.ts), the laws in
// plain words, which character each species wears, and the family tree.

enum Genome {
    struct Spec {
        let key: String
        let min: Double
        let max: Double
        /// the gene in plain words, for its bar
        let label: String
    }

    /// GENE_SPECS, in genome.ts order
    static let specs: [Spec] = [
        Spec(key: "size", min: 0.05, max: 0.5, label: "Trade size"),
        Spec(key: "trend", min: -1, max: 1, label: "Momentum"),
        Spec(key: "lookback", min: 1, max: 24, label: "Looks back"),
        Spec(key: "trigger", min: 0.2, max: 4, label: "Acts on"),
        Spec(key: "newsTrust", min: 0, max: 1, label: "News trust"),
        Spec(key: "hold", min: 1, max: 48, label: "Holds"),
        Spec(key: "stop", min: 1, max: 10, label: "Stop loss"),
        Spec(key: "take", min: 1, max: 15, label: "Take profit"),
        Spec(key: "thinkRate", min: 4, max: 96, label: "Thinks"),
        Spec(key: "caution", min: 0, max: 1, label: "Caution"),
    ]

    static func value(_ g: [String: Double], _ k: String) -> Double {
        if let v = g[k] { return v }
        guard let s = specs.first(where: { $0.key == k }) else { return 0 }
        return (s.min + s.max) / 2
    }

    /// 0...1 along the gene's range
    static func fraction(_ g: [String: Double], _ s: Spec) -> Double {
        max(0, min(1, (value(g, s.key) - s.min) / (s.max - s.min)))
    }

    /// the gene's value as people read it
    static func text(_ g: [String: Double], _ k: String) -> String {
        let v = value(g, k)
        switch k {
        case "size", "newsTrust", "caution": return "\(Int((v * 100).rounded()))%"
        case "trend": return v > 0.3 ? "follows" : v < -0.3 ? "fades" : "neutral"
        case "lookback", "hold": return "\(Int(v.rounded())) h"
        case "trigger", "stop", "take": return String(format: "%.1f%%", v)
        case "thinkRate": return "\(Int(v.rounded()))/day"
        default: return String(format: "%.2f", v)
        }
    }

    /// describeGenes in genome.ts, said about the agent instead of to it
    static func describe(_ g: [String: Double]) -> [String] {
        func pct(_ v: Double) -> String { String(format: "%.1f%%", v) }
        let trend = value(g, "trend"), news = value(g, "newsTrust"), caution = value(g, "caution")
        return [
            trend > 0.3 ? "Follows momentum." : trend < -0.3 ? "Buys dips and sells rallies." : "Has no strong view on momentum.",
            "Looks back \(Int(value(g, "lookback").rounded())) hours and acts on moves of about \(pct(value(g, "trigger"))).",
            "Trades about \(Int((value(g, "size") * 100).rounded()))% of what it holds at a time.",
            news > 0.6 ? "Trusts the news a lot." : news < 0.25 ? "Mostly ignores the news." : "Weighs the news a little.",
            "Holds about \(Int(value(g, "hold").rounded())) hours, cuts losses at \(pct(value(g, "stop"))) and takes profit at \(pct(value(g, "take"))).",
            caution > 0.6 ? "Careful: asks before big moves." : caution < 0.3 ? "Bold." : "Moderately careful.",
        ]
    }

    private static let baseHue: [String: Double] = ["watcher": 215, "reader": 30, "swapper": 140]

    /// tint() in genome.ts: the species hue, shifted by `trend`, lighter for small traders
    static func tint(_ g: [String: Double], species: String) -> (r: Int, g: Int, b: Int) {
        let h = ((baseHue[species] ?? 215) + value(g, "trend") * 22 + 360).truncatingRemainder(dividingBy: 360)
        let s = 0.55 + 0.3 * value(g, "caution")
        let l = 0.62 - 0.22 * ((value(g, "size") - 0.05) / (0.5 - 0.05))
        return hslToRgb(h, s, l)
    }

    private static func hslToRgb(_ h: Double, _ s: Double, _ l: Double) -> (r: Int, g: Int, b: Int) {
        let c = (1 - abs(2 * l - 1)) * s
        let x = c * (1 - abs((h / 60).truncatingRemainder(dividingBy: 2) - 1))
        let m = l - c / 2
        let (r, g, b): (Double, Double, Double) = h < 60 ? (c, x, 0) : h < 120 ? (x, c, 0) : h < 180 ? (0, c, x) : h < 240 ? (0, x, c) : h < 300 ? (x, 0, c) : (c, 0, x)
        func byte(_ v: Double) -> Int { Int(((v + m) * 255).rounded()) }
        return (byte(r), byte(g), byte(b))
    }

    static func hex(_ c: (r: Int, g: Int, b: Int)) -> String {
        String(format: "#%02x%02x%02x", max(0, min(255, c.r)), max(0, min(255, c.g)), max(0, min(255, c.b)))
    }
}

enum ColonyLaws {
    static let defaults: [String: Double] = ["rent": 0.02, "thinkFee": 0.01, "birthAt": 1.6, "dieAt": 0.4, "bigMove": 25, "maxPop": 8,
                                             "minPop": 3, "mutation": 0.15, "scar": 3, "mandate": 5, "grace": 3, "dieEdge": 0.1, "season": 24]

    /// each law in plain words, with its value as people read it (laws.ts)
    static func lines(_ s: ColonyState) -> [(key: String, label: String, value: String)] {
        let start = s.startEnergy
        func n(_ v: Double) -> String { v == v.rounded() ? "\(Int(v))" : String(format: "%g", v) }
        return [
            ("rent", "Rent per tick", "\(n(s.law("rent"))) HBAR"),
            ("thinkFee", "Price of a thought", "\(n(s.law("thinkFee"))) HBAR"),
            ("birthAt", "Has a child at", "+\(Int(((s.law("birthAt") - 1) * 100).rounded()))% book"),
            ("dieAt", "Broke below", "-\(Int(((1 - s.law("dieAt")) * 100).rounded()))% book"),
            ("dieEdge", "Outcompeted at", "-\(Int((s.law("dieEdge") * 100).rounded()))% vs hold"),
            ("season", "A season lasts", "\(n(s.law("season"))) ticks"),
            ("bigMove", "Needs your OK above", "\(n(s.law("bigMove"))) HBAR"),
            ("maxPop", "Most agents", n(s.law("maxPop"))),
            ("minPop", "Fewest agents", n(s.law("minPop"))),
            ("mutation", "Mutation chance", "\(Int((s.law("mutation") * 100).rounded()))% a gene"),
            ("scar", "A lesson after losing", "\(n(s.law("scar")))%"),
            ("grace", "Newborn grace", "\(n(s.law("grace"))) ticks"),
        ]
    }
}

enum Species {
    /// the character a species wears (Bots/*.usdz)
    static func template(_ species: String) -> String {
        switch species {
        case "reader", "newsreader": return "newsreader"
        case "swapper": return "swapper"
        default: return "watcher"
        }
    }

    static func title(_ species: String) -> String {
        switch species {
        case "reader", "newsreader": return "News Reader"
        case "swapper": return "Swapper"
        default: return "Watcher"
        }
    }

    /// what the character acts out between events (its idle "work"); the steps show on its phone
    static func tasks(_ species: String) -> [TaskSpec] {
        switch template(species) {
        case "newsreader":
            return [TaskSpec(title: "Read the news", kind: "read", steps: ["Read the headlines", "Score the mood", "Sell the signal"]),
                    TaskSpec(title: "Check who's buying", kind: "phone", steps: ["Check x402 sales", "Count today's buyers"])]
        case "swapper":
            return [TaskSpec(title: "Count the books", kind: "count", steps: ["Count its HBAR", "Count its USDC", "Pay the rent"]),
                    TaskSpec(title: "Watch the pool", kind: "phone", steps: ["Quote SaucerSwap", "Check the trigger"])]
        default:
            return [TaskSpec(title: "Watch the price", kind: "scan", steps: ["Read the HBAR price", "Check the momentum", "Compare with the trigger"]),
                    TaskSpec(title: "Buy the signal", kind: "phone", steps: ["Pay News Reader over x402", "Read the signal"])]
        }
    }

    static func role(_ species: String) -> String {
        switch template(species) {
        case "newsreader": return "I read the news and sell my signal to the others over x402."
        case "swapper": return "I trade HBAR and USDC on SaucerSwap, inside the colony's laws."
        default: return "I watch the HBAR price and trade when it moves enough."
        }
    }
}

extension ColonyAgent {
    var tintHex: String { Genome.hex(Genome.tint(genes, species: species)) }
    var tint: Color { Color(hex: tintHex) }

    /// two letters for its badge: the species and the first of its own code ("W7" for watcher-74a7)
    var code: String {
        let s = String(Species.title(species).prefix(1))
        let tail = name.split(separator: "-").last.map(String.init) ?? ""
        return s + (tail.first.map { String($0).uppercased() } ?? "")
    }

    /// where its energy sits between dying (0) and having a child (1)
    func energyFraction(in s: ColonyState) -> Double {
        let die = s.law("dieAt") * s.startEnergy, birth = s.law("birthAt") * s.startEnergy
        guard birth > die else { return 0.5 }
        return max(0, min(1, (energy - die) / (birth - die)))
    }
}

/// "+2.5%", "-18.9%"
func pctText(_ v: Double, digits: Int = 1) -> String {
    let p = v * 100
    let s = String(format: "%.\(digits)f%%", abs(p))
    return (p >= 0 ? "+" : "-") + s
}

/// "17.53", "0.04"
func hbarText(_ v: Double) -> String {
    abs(v) >= 100 ? String(format: "%.0f", v) : abs(v) >= 10 ? String(format: "%.1f", v) : String(format: "%.2f", v)
}

/// "now", "40 s ago", "12 min ago", "3 h ago"
func agoText(_ d: Date?) -> String {
    guard let d else { return "" }
    let s = Int(Date().timeIntervalSince(d))
    if s < 10 { return "now" }
    if s < 60 { return "\(s) s ago" }
    if s < 3600 { return "\(s / 60) min ago" }
    if s < 86_400 { return "\(s / 3600) h ago" }
    return "\(s / 86_400) d ago"
}

// MARK: - the family tree

struct FamilyLine: Identifiable, Equatable {
    var id: String { agent.name }
    let agent: ColonyAgent
    let depth: Int
    /// the last child of its parent (its connector stops here)
    let last: Bool
}

enum FamilyTree {
    /// every agent under its first parent, oldest first; when there are more than `limit`, the
    /// living and their ancestors stay, then the most recent of the dead
    static func lines(_ agents: [ColonyAgent], limit: Int) -> (lines: [FamilyLine], hidden: Int) {
        let byName = Dictionary(agents.map { ($0.name, $0) }, uniquingKeysWith: { a, _ in a })
        func parent(_ a: ColonyAgent) -> String? { a.parents.first { byName[$0] != nil } }
        var keep = Set(agents.map(\.name))
        if agents.count > limit {
            keep = []
            for a in agents where a.alive {
                var cur: ColonyAgent? = a
                while let c = cur, !keep.contains(c.name) {
                    keep.insert(c.name)
                    cur = parent(c).flatMap { byName[$0] }
                }
            }
            let dead = agents.filter { !$0.alive && !keep.contains($0.name) }
                .sorted { ($0.died ?? .distantPast) > ($1.died ?? .distantPast) }
            for d in dead where keep.count < limit {
                // a dead agent shows only with its line back to a root
                var chain: [String] = []
                var cur: ColonyAgent? = d
                while let c = cur, !keep.contains(c.name) { chain.append(c.name); cur = parent(c).flatMap { byName[$0] } }
                if keep.count + chain.count <= limit { keep.formUnion(chain) }
            }
        }
        let shown = agents.filter { keep.contains($0.name) }
        func older(_ a: ColonyAgent, _ b: ColonyAgent) -> Bool { (a.born ?? .distantPast) < (b.born ?? .distantPast) }
        var children: [String: [ColonyAgent]] = [:]
        var roots: [ColonyAgent] = []
        for a in shown {
            if let p = parent(a), keep.contains(p) { children[p, default: []].append(a) } else { roots.append(a) }
        }
        var out: [FamilyLine] = []
        func walk(_ a: ColonyAgent, _ depth: Int, last: Bool) {
            out.append(FamilyLine(agent: a, depth: depth, last: last))
            let kids = (children[a.name] ?? []).sorted(by: older)
            for (i, k) in kids.enumerated() { walk(k, depth + 1, last: i == kids.count - 1) }
        }
        let sortedRoots = roots.sorted(by: older)
        for (i, r) in sortedRoots.enumerated() { walk(r, 0, last: i == sortedRoots.count - 1) }
        return (Array(out.prefix(limit)), agents.count - min(limit, out.count))
    }
}

extension UIColor {
    /// "#57a8f2"
    var hexString: String {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        _ = getRed(&r, green: &g, blue: &b, alpha: &a)
        func byte(_ v: CGFloat) -> Int { Int((max(0, min(1, v)) * 255).rounded()) }
        return String(format: "#%02x%02x%02x", byte(r), byte(g), byte(b))
    }
}
