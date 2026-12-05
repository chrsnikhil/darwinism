import SwiftUI

// The colony's windows, in the same neobrutalist parts as the rest of the OS (Brutal.swift): the
// main window's Agents, Family Tree, Nursery and Laws, an agent's card (DNA, Books, Thinking), the
// approval window, and the Vitals and Fitness widgets. Like every window here they are pictures
// in the room: fixed sizes, nothing scrolls, every control a GazeButton. The main window's panes
// get 604 x 290 pt; the card's pane about 328 x 318.

/// a label and its value in a white card
struct ColonyFact: View {
    let key: String
    let value: String
    var height: CGFloat = 38
    @EnvironmentObject private var t: Theme

    var body: some View {
        HStack(spacing: 10) {
            Text(key).font(NB.font(14, .bold)).foregroundStyle(t.ink.opacity(0.6)).lineLimit(1)
            Spacer(minLength: 6)
            Text(value).font(NB.font(15, .heavy)).foregroundStyle(t.ink).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8)
        }
        .padding(.horizontal, 12)
        .frame(height: height)
    }
}

/// facts stacked in one bordered card, a rule between each
struct FactCard: View {
    let facts: [(String, String)]
    var height: CGFloat = 38
    @EnvironmentObject private var t: Theme

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(facts.enumerated()), id: \.offset) { i, f in
                if i > 0 { Rectangle().fill(t.ink).frame(height: t.border) }
                ColonyFact(key: f.0, value: f.1, height: height)
            }
        }
        .brutal(t.surface, shadow: false)
    }
}

/// LIVE or OFFLINE, in the main window's title bar
struct ColonyStatusBadge: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        if store.colonyOnline && !store.colonySample {
            NBBadge(text: "LIVE", fill: t.good, icon: "dot.radiowaves.left.and.right")
        } else {
            NBBadge(text: store.colonySample ? "OFFLINE, SAMPLE" : "OFFLINE", fill: t.bad, icon: "wifi.slash")
        }
    }
}

// MARK: - Agents

struct ColonyAgentsPane: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        let living = store.livingAgents
        VStack(alignment: .leading, spacing: 10) {
            if let s = store.colony, !living.isEmpty {
                let split = (living.count + 1) / 2
                let columns = [Array(living.prefix(split)), Array(living.dropFirst(split))]
                HStack(alignment: .top, spacing: 14) {
                    ForEach(0..<2, id: \.self) { c in
                        VStack(spacing: 9) {
                            ForEach(columns[c]) { a in
                                GazeButton("colony-row-\(a.name)", radius: t.radius, action: { store.select(a.name) }) {
                                    ColonyAgentRow(agent: a, energy: a.energyFraction(in: s), selected: store.selectedID == a.name)
                                }
                            }
                        }
                        .frame(width: 288, alignment: .top)
                    }
                }
                .roomForShadow(t)
            } else {
                Text(store.colony?.exists == false ? "No colony yet. Start one on the laptop (POST /genesis)." : "Waiting for the colony...")
                    .font(NB.font(17, .bold)).foregroundStyle(t.ink.opacity(0.6)).padding(.top, 8)
            }
            Spacer(minLength: 0)
            Text(footer).font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.6)).lineLimit(1)
        }
    }

    private var footer: String {
        guard let s = store.colony else { return store.colonyProblem.isEmpty ? "Reading \(store.colonyURL)" : "\(store.colonyProblem) at \(store.colonyURL)" }
        if store.colonySample { return "Sample colony. \(store.colonyProblem.isEmpty ? "Reading" : store.colonyProblem) at \(store.colonyURL)" }
        var parts = ["Tick \(s.tick)", "\(s.living.count) alive", "\(s.agents.count - s.living.count) dead"]
        if let p = s.price { parts.append(String(format: "HBAR $%.4f", p)) }
        if !store.colonyOnline { parts.insert("Offline: \(store.colonyProblem)", at: 0) }
        return parts.joined(separator: ", ")
    }
}

private struct ColonyAgentRow: View {
    let agent: ColonyAgent
    let energy: Double
    let selected: Bool
    @EnvironmentObject private var t: Theme
    @Environment(\.nbHovered) private var hovered

    var body: some View {
        HStack(spacing: 10) {
            NBAvatar(code: agent.code, color: agent.tint, size: 36)
            // the name and the book get their room first; the bar shrinks before they do
            VStack(alignment: .leading, spacing: 5) {
                Text(agent.name).font(NB.font(16, .heavy)).foregroundStyle(t.ink).lineLimit(1).minimumScaleFactor(0.8)
                HStack(spacing: 6) {
                    NBProgress(value: agent.health ?? energy, color: agent.tint, height: 10).frame(minWidth: 24, maxWidth: 52)
                    Text(agent.wealth.map { "$\(Int($0.rounded()))" } ?? "\(hbarText(agent.energy)) HBAR")
                        .font(NB.font(13, .bold)).foregroundStyle(t.ink).monospacedDigit().lineLimit(1).fixedSize()
                }
            }
            .layoutPriority(1)
            Spacer(minLength: 2)
            // under selection: its trading lead over just holding (what seasons and "outcompeted" read)
            let lead = agent.edge ?? agent.fitness
            Text(pctText(lead)).font(NB.font(14, .black)).foregroundStyle(t.ink).monospacedDigit().lineLimit(1)
                .padding(.horizontal, 7)
                .frame(height: 26)
                .brutal(lead >= 0 ? t.good : t.bad, radius: t.radius - 3, shadow: false)
        }
        .padding(.horizontal, 10)
        .frame(height: 54)
        .brutal(selected ? t.accent : t.surface, pressed: hovered)
    }
}

// MARK: - Family Tree

struct ColonyFamilyPane: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        // eight a column, so the list and the chart button fit the window
        let tree = FamilyTree.lines(store.colony?.agents ?? [], limit: 16)
        let split = tree.lines.count > 10 ? (tree.lines.count + 1) / 2 : tree.lines.count
        let columns = [Array(tree.lines.prefix(split)), Array(tree.lines.dropFirst(split))]
        VStack(alignment: .leading, spacing: 10) {
            if tree.lines.isEmpty {
                Text("No one yet.").font(NB.font(17, .bold)).foregroundStyle(t.ink.opacity(0.6))
            } else {
                HStack(alignment: .top, spacing: 14) {
                    ForEach(0..<2, id: \.self) { c in
                        if !columns[c].isEmpty {
                            VStack(alignment: .leading, spacing: 0) {
                                ForEach(columns[c]) { line in
                                    GazeButton("tree-\(line.agent.name)", radius: 4, action: { if line.agent.alive { store.select(line.agent.name) } }) {
                                        FamilyRow(line: line)
                                    }
                                }
                            }
                            .padding(.vertical, 6)
                            .frame(width: 288, alignment: .topLeading)
                            .brutal(t.surface, shadow: false)
                        }
                    }
                }
            }
            Spacer(minLength: 0)
            HStack(spacing: 12) {
                NBButton(id: "tree-3d", title: store.treeOpen ? "Hide the tree" : "Show in the room", icon: store.treeOpen ? "eye.slash.fill" : "tree.fill", kind: store.treeOpen ? .neutral : .main, height: 38) {
                    store.treeOpen.toggle()
                }
                .frame(width: 210)
                Text(tree.hidden > 0 ? "Children sit under their parent. Grey: died. \(tree.hidden) older not shown." : "Children sit under their parent. Grey: died.")
                    .font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.6)).lineLimit(2)
            }
        }
    }
}

private struct FamilyRow: View {
    let line: FamilyLine
    @EnvironmentObject private var t: Theme
    @Environment(\.nbHovered) private var hovered

    var body: some View {
        let a = line.agent
        HStack(spacing: 6) {
            if line.depth > 0 {
                Color.clear.frame(width: CGFloat(min(line.depth - 1, 6)) * 16, height: 1)
                TreeConnector(last: line.last)
                    .stroke(t.ink.opacity(0.7), style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
                    .frame(width: 14, height: 26)
            }
            RoundedRectangle(cornerRadius: 3).fill(a.alive ? a.tint : Color.gray.opacity(0.5)).frame(width: 13, height: 13)
                .overlay(RoundedRectangle(cornerRadius: 3).strokeBorder(t.ink, lineWidth: 2))
            Text(a.name).font(NB.font(15, .heavy)).strikethrough(!a.alive).lineLimit(1)
            Text("g\(a.gen)").font(NB.font(12, .bold)).opacity(0.55)
            Spacer(minLength: 4)
            Text(a.alive ? (a.wealth.map { "$\(Int($0.rounded()))" } ?? "\(hbarText(a.energy)) HBAR") : (a.cause ?? "died")).font(NB.font(13, .bold)).monospacedDigit().lineLimit(1)
        }
        .foregroundStyle(t.ink.opacity(a.alive ? 1 : 0.4))
        .padding(.horizontal, 10)
        .frame(height: 26)
        .background(hovered && a.alive ? t.accent : Color.clear)
    }
}

/// the line from a parent down to its child: down, then across (and on down past a middle child)
private struct TreeConnector: Shape {
    let last: Bool

    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: 3, y: 0))
        p.addLine(to: CGPoint(x: 3, y: last ? r.midY : r.maxY))
        p.move(to: CGPoint(x: 3, y: r.midY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.midY))
        return p
    }
}

// MARK: - Nursery

struct ColonyNurseryPane: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let n = store.colony?.nursery, n.curve.count > 1 {
                HStack(spacing: 14) {
                    legend("Best", t.main, dashed: false)
                    legend("Mean", t.ink, dashed: true)
                    legend("Unseen data", t.good, dashed: false)
                    Spacer(minLength: 0)
                    Text("Champion \(n.dna)").font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.6))
                }
                .frame(height: 22)
                LineChart(series: [
                    .init(values: n.curve.map(\.mean), color: t.ink, width: 2.5, dash: [6, 5], outline: false),
                    .init(values: n.curve.map(\.unseen), color: t.good, width: 3.5, dash: [], outline: true),
                    .init(values: n.curve.map(\.best), color: t.main, width: 4.5, dash: [], outline: true),
                ], first: n.curve.first?.gen ?? 0, last: n.curve.last?.gen ?? 0)
                .frame(height: 196)
                .brutal(t.surface, shadow: false)
                HStack(spacing: 10) {
                    stat("Champion on unseen data", pctText(n.unseenFitness))
                    stat("Generations", "\(n.curve.count)")
                    stat("Ran", agoText(n.ranAt))
                }
            } else {
                Text("The nursery hasn't run yet. It breeds strategies on real HBAR price history every few hours.")
                    .font(NB.font(17, .bold)).foregroundStyle(t.ink.opacity(0.6))
                Spacer(minLength: 0)
            }
        }
    }

    private func legend(_ name: String, _ color: Color, dashed: Bool) -> some View {
        HStack(spacing: 6) {
            Capsule().fill(color).frame(width: 22, height: dashed ? 3 : 6)
                .overlay(Capsule().strokeBorder(t.ink, lineWidth: dashed ? 0 : 1.5))
            Text(name).font(NB.font(14, .heavy)).foregroundStyle(t.ink)
        }
    }

    private func stat(_ key: String, _ value: String) -> some View {
        HStack(spacing: 6) {
            Text(key).font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.6)).lineLimit(1).minimumScaleFactor(0.8)
            Spacer(minLength: 2)
            Text(value).font(NB.font(15, .black)).foregroundStyle(t.ink).monospacedDigit().lineLimit(1)
        }
        .padding(.horizontal, 10)
        .frame(height: 40)
        .frame(maxWidth: .infinity)
        .brutal(t.surface, shadow: false)
    }
}

/// a few lines over generations (fitness as a fraction, shown as percent), thick and outlined
struct LineChart: View {
    struct Series {
        let values: [Double]
        let color: Color
        let width: CGFloat
        let dash: [CGFloat]
        let outline: Bool
    }

    let series: [Series]
    let first: Int
    let last: Int
    @EnvironmentObject private var t: Theme

    var body: some View {
        GeometryReader { g in
            let all = series.flatMap(\.values)
            let lo0 = all.min() ?? 0, hi0 = all.max() ?? 1
            let pad = max(0.0005, (hi0 - lo0) * 0.12)
            let lo = lo0 - pad, hi = hi0 + pad
            let left: CGFloat = 64, right: CGFloat = 16, top: CGFloat = 14, bottom: CGFloat = 26
            let w = g.size.width - left - right, h = g.size.height - top - bottom
            let y = { (v: Double) -> CGFloat in top + CGFloat((hi - v) / (hi - lo)) * h }
            let x = { (i: Int, n: Int) -> CGFloat in left + (n <= 1 ? 0 : CGFloat(i) / CGFloat(n - 1) * w) }
            ZStack(alignment: .topLeading) {
                // the axis, and zero when it's in range
                Path { p in
                    p.move(to: CGPoint(x: left, y: top))
                    p.addLine(to: CGPoint(x: left, y: top + h))
                    p.addLine(to: CGPoint(x: left + w, y: top + h))
                }
                .stroke(t.ink, lineWidth: 2)
                if lo < 0 && hi > 0 {
                    Path { p in
                        p.move(to: CGPoint(x: left, y: y(0)))
                        p.addLine(to: CGPoint(x: left + w, y: y(0)))
                    }
                    .stroke(t.ink.opacity(0.3), style: StrokeStyle(lineWidth: 1.5, dash: [4, 4]))
                }
                ForEach(Array(series.enumerated()), id: \.offset) { _, s in
                    let path = Path { p in
                        for (i, v) in s.values.enumerated() {
                            let q = CGPoint(x: x(i, s.values.count), y: y(v))
                            if i == 0 { p.move(to: q) } else { p.addLine(to: q) }
                        }
                    }
                    if s.outline {
                        path.stroke(t.ink, style: StrokeStyle(lineWidth: s.width + 3, lineCap: .round, lineJoin: .round))
                    }
                    path.stroke(s.color, style: StrokeStyle(lineWidth: s.width, lineCap: .round, lineJoin: .round, dash: s.dash))
                }
                axisLabel(pctText(hi0), at: CGPoint(x: left / 2 - 2, y: y(hi0)))
                axisLabel(pctText(lo0), at: CGPoint(x: left / 2 - 2, y: y(lo0)))
                if lo < 0 && hi > 0 && abs(y(0) - y(hi0)) > 18 && abs(y(0) - y(lo0)) > 18 { axisLabel("0%", at: CGPoint(x: left / 2 - 2, y: y(0))) }
                axisLabel("gen \(first)", at: CGPoint(x: left + 22, y: top + h + 13))
                axisLabel("gen \(last)", at: CGPoint(x: left + w - 24, y: top + h + 13))
            }
            .frame(width: g.size.width, height: g.size.height)
        }
    }

    private func axisLabel(_ s: String, at p: CGPoint) -> some View {
        Text(s).font(NB.font(12, .bold)).foregroundStyle(t.ink.opacity(0.7)).monospacedDigit().fixedSize().position(p)
    }
}

/// a small line, no axes (for widgets)
struct Sparkline: View {
    let values: [Double]
    var color: Color
    @EnvironmentObject private var t: Theme

    var body: some View {
        GeometryReader { g in
            let lo = values.min() ?? 0, hi = values.max() ?? 1
            let span = max(1e-9, hi - lo)
            let path = Path { p in
                for (i, v) in values.enumerated() {
                    let q = CGPoint(x: values.count <= 1 ? 0 : CGFloat(i) / CGFloat(values.count - 1) * g.size.width,
                                    y: 3 + CGFloat((hi - v) / span) * (g.size.height - 6))
                    if i == 0 { p.move(to: q) } else { p.addLine(to: q) }
                }
            }
            ZStack {
                path.stroke(t.ink, style: StrokeStyle(lineWidth: 6, lineCap: .round, lineJoin: .round))
                path.stroke(color, style: StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round))
            }
        }
    }
}

// MARK: - Laws

struct ColonyLawsPane: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let s = store.colony {
                let lines = ColonyLaws.lines(s).map { ($0.label, $0.value) }
                HStack(alignment: .top, spacing: 14) {
                    FactCard(facts: Array(lines.prefix(6)), height: 37)
                    FactCard(facts: Array(lines.dropFirst(6)), height: 37)
                }
            }
            Spacer(minLength: 0)
            Text("Set on-chain. An agent may only propose a change; you approve it.")
                .font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.6)).lineLimit(1)
        }
    }
}

// MARK: - an agent's card

struct ColonyCardView: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        NBWindow(title: store.selectedName, titleFill: store.selectedColor,
                 trailing: AnyView(NBIconButton(id: "agent-close", icon: "xmark", size: 36) { store.select(nil) })) {
            VStack(alignment: .leading, spacing: 12) {
                if let a = store.selectedAgent, let s = store.colony {
                    Text(subtitle(a)).font(NB.font(14, .bold)).foregroundStyle(t.ink.opacity(0.6)).lineLimit(1)
                    Segments(id: "agent-tab", names: AgentStore.Tab.allCases.map(\.rawValue), selected: AgentStore.Tab.allCases.firstIndex(of: store.tab) ?? 0) {
                        store.open(AgentStore.Tab.allCases[$0])
                    }
                    switch store.tab {
                    case .dna: dnaPane(a)
                    case .books: booksPane(a, s)
                    case .thinking: thinkingPane(a, s)
                    }
                } else {
                    Text("This agent isn't in the colony any more.").font(NB.font(16, .bold)).foregroundStyle(t.ink.opacity(0.6))
                }
                Spacer(minLength: 0)
            }
            .padding(16)
        }
        .roomForShadow(t)
        .frame(width: PanelSize.card.width, height: PanelSize.card.height)
    }

    private func subtitle(_ a: ColonyAgent) -> String {
        var parts = [Species.title(a.species), "gen \(a.gen)"]
        if !a.dna.isEmpty { parts.append("dna \(a.dna)") }
        if !a.alive { parts.append("died: \(a.cause ?? "starved")") } else if !a.account.isEmpty { parts.append(a.account) }
        return parts.joined(separator: ", ")
    }

    // DNA: the ten genes as bars, then what they add up to
    private func dnaPane(_ a: ColonyAgent) -> some View {
        let specs = Genome.specs
        let traits = Genome.describe(a.genes)
        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 12) {
                ForEach([0, 5], id: \.self) { start in
                    VStack(spacing: 7) {
                        ForEach(specs[start..<min(start + 5, specs.count)], id: \.key) { g in
                            VStack(alignment: .leading, spacing: 3) {
                                HStack(spacing: 4) {
                                    Text(g.label).font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.65)).lineLimit(1)
                                    Spacer(minLength: 2)
                                    Text(Genome.text(a.genes, g.key)).font(NB.font(13, .black)).foregroundStyle(t.ink).monospacedDigit().lineLimit(1)
                                }
                                NBProgress(value: Genome.fraction(a.genes, g), color: a.tint, height: 10)
                            }
                        }
                    }
                }
            }
            Text([traits[0], traits[2], traits[3], traits[5]].joined(separator: " "))
                .font(NB.font(14, .bold)).foregroundStyle(t.ink).lineLimit(4).fixedSize(horizontal: false, vertical: true)
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .brutal(t.surface, shadow: false)
        }
    }

    // Books: what it has, and where its energy went
    private func booksPane(_ a: ColonyAgent, _ s: ColonyState) -> some View {
        // the paper book: its trades at real prices, on $1,000 of paper money (colony/paper.ts)
        let paper = a.paper["usd"].map { "$" + String(format: "%.2f", $0) + ", " + pctText(a.paper["pnl"] ?? 0) } ?? "no trades yet"
        return FactCard(facts: [
            ("Book (real prices)", paper),
            ("Trading vs holding", (a.edge ?? a.paper["vsHold"]).map { pctText($0, digits: 2) } ?? "-"),
            ("Health", a.health.map { "\(Int(($0 * 100).rounded()))%" } ?? "-"),
            ("Trades", "\(Int(a.book("trades")))"),
            ("Thoughts", "\(Int(a.book("thoughts")))"),
            ("Signal sales", "\(hbarText(a.book("sales"))) HBAR"),
            ("Data bought", "\(hbarText(a.book("dataPaid"))) HBAR"),
            ("Rent paid", "\(hbarText(a.book("rentPaid"))) HBAR"),
            ("On-chain", "\(hbarText(a.energy)) HBAR"),
        ], height: 31)
    }

    // Thinking: its last decision, who made it (the LLM or the genes alone), and why
    private func thinkingPane(_ a: ColonyAgent, _ s: ColonyState) -> some View {
        let d = a.last
        let pending = s.approvals.first { $0.agent == a.name && $0.status == "pending" }
        let lesson = s.antibodies.last { $0.from == a.name }
        return VStack(alignment: .leading, spacing: 10) {
            if let d {
                HStack(spacing: 8) {
                    NBBadge(text: d.action.uppercased(), fill: d.action == "buy" ? t.good : d.action == "sell" ? t.bad : t.surface,
                            icon: d.action == "buy" ? "arrow.up.right" : d.action == "sell" ? "arrow.down.right" : "pause.fill")
                    NBBadge(text: d.by == "llm" ? "LLM" : "Genes", fill: d.by == "llm" ? t.main : t.background, icon: d.by == "llm" ? "brain.head.profile" : nil)
                    Spacer(minLength: 4)
                    Text(agoText(d.at)).font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.6))
                }
                Text(d.reason.isEmpty ? "No reason given." : d.reason)
                    .font(NB.font(15, .bold)).foregroundStyle(t.ink).lineLimit(6).fixedSize(horizontal: false, vertical: true)
                    .padding(11)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .brutal(t.surface, shadow: false)
            } else {
                Text("It hasn't decided anything yet.").font(NB.font(16, .bold)).foregroundStyle(t.ink.opacity(0.6))
            }
            if let p = pending {
                Text("Waiting for your OK: \(hbarText(p.hbarValue)) HBAR to \(p.action)")
                    .font(NB.font(14, .heavy)).foregroundStyle(t.ink).lineLimit(2)
                    .padding(9).frame(maxWidth: .infinity, alignment: .leading)
                    .brutal(t.accent, shadow: false)
            } else if let l = lesson {
                Text("Lesson: \(l.text)")
                    .font(NB.font(13, .bold)).foregroundStyle(t.ink).lineLimit(3)
                    .padding(9).frame(maxWidth: .infinity, alignment: .leading)
                    .brutal(t.background, shadow: false)
            }
            Text("Brain: \(brainName(s.brain))").font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.6)).lineLimit(1)
            Spacer(minLength: 0)
            if a.alive && store.colonyOnline && !store.colonySample {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 10) {
                        // Feed grows the family tree: past its birth line, it has a child next tick
                        NBButton(id: "agent-feed", title: "Feed", icon: "leaf.fill", kind: .good, height: 40) { store.feed(a.name) }
                        NBButton(id: "agent-rogue", title: "Make It Cheat", icon: "exclamationmark.triangle.fill", kind: .danger, height: 40) { store.rogue(a.name) }
                    }
                    Text(store.ownerNote).font(NB.font(12, .bold)).foregroundStyle(t.ink.opacity(0.65)).lineLimit(2)
                }
                .roomForShadow(t)
            }
        }
    }
}

/// "genes" -> "genes only, no LLM"; "anthropic:claude-opus-5" -> "claude-opus-5"
func brainName(_ b: String) -> String {
    if b == "genes" { return "genes only, no LLM" }
    return b.split(separator: ":", maxSplits: 1).last.map(String.init) ?? b
}

// MARK: - the approval window (in front of the main window, like the install alert)

struct ApprovalView: View {
    @ObservedObject var store: AgentStore
    let ap: ColonyApproval
    @EnvironmentObject private var t: Theme

    var body: some View {
        let who = store.colony?.agents.first { $0.name == ap.agent }
        let sending = store.deciding == ap.id
        // a law change an agent asked for: held on Sepolia by the Bloxchain account's time-lock
        let law = ap.isLaw
        NBWindow(title: law ? "Change a law?" : "Approve a big move?", titleFill: t.accent) {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 12) {
                    NBAvatar(code: who?.code ?? "?", color: who?.tint ?? t.main, size: 46)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(ap.agent).font(NB.font(18, .black)).foregroundStyle(t.ink).lineLimit(1)
                        Text(law ? "asks the colony to change a law" : "wants \(hbarText(ap.hbarValue)) HBAR from the colony to \(ap.action)")
                            .font(NB.font(14, .bold)).foregroundStyle(t.ink).lineLimit(2).fixedSize(horizontal: false, vertical: true)
                    }
                }
                Text(ap.reason.isEmpty ? "No reason given." : ap.reason)
                    .font(NB.font(14, .bold)).foregroundStyle(t.ink).lineLimit(4).fixedSize(horizontal: false, vertical: true)
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .brutal(t.surface, shadow: false)
                if law {
                    HStack(spacing: 8) {
                        NBBadge(text: "Held on Sepolia", fill: t.background, icon: "lock.fill")
                        NBBadge(text: "Bloxchain", fill: t.surface, icon: "building.columns.fill")
                    }
                    Text("Approve signs your OK; Deny cancels it on-chain.").font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.65))
                } else {
                    HStack(spacing: 8) {
                        NBBadge(text: "Yes \(ap.yes.count)", fill: t.good, icon: "hand.thumbsup.fill")
                        NBBadge(text: "No \(ap.no.count)", fill: t.surface, icon: "hand.thumbsdown.fill")
                        Spacer(minLength: 4)
                        NBBadge(text: "Stake \(hbarText(ap.stake))", fill: t.background, icon: "lock.fill")
                    }
                    if !ap.yes.isEmpty {
                        Text("Agree: \(ap.yes.joined(separator: ", "))").font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.65)).lineLimit(1)
                    }
                    Text("Deny and the colony keeps the stake.").font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.65))
                }
                if let e = store.decisionError {
                    Text(e).font(NB.font(14, .heavy)).foregroundStyle(Color.white).lineLimit(2)
                        .padding(.horizontal, 10).padding(.vertical, 6)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .brutal(t.bad, shadow: false)
                }
                Spacer(minLength: 0)
                // the default action on top, as visionOS stacks them
                NBButton(id: "approve-yes", title: sending ? "Sending..." : "Approve", icon: sending ? "hourglass" : "checkmark", kind: .main) {
                    store.decide(ap, approve: true)
                }
                NBButton(id: "approve-no", title: "Deny", icon: "xmark", kind: .danger) {
                    store.decide(ap, approve: false)
                }
            }
            .padding(16)
            .roomForShadow(t)
        }
        .roomForShadow(t)
        .frame(width: PanelSize.alert.width, height: PanelSize.alert.height)
    }
}

// MARK: - widgets on the wall

struct ColonyWidgetView: View {
    enum Kind: String, CaseIterable { case vitals, fitness }

    @ObservedObject var store: AgentStore
    let kind: Kind
    @EnvironmentObject private var t: Theme

    var body: some View {
        GazeButton("widget-\(kind.rawValue)", radius: t.radius, action: {
            store.mainTab = kind == .vitals ? .agents : .nursery
            store.mainOpen = true
        }) {
            switch kind {
            case .vitals: VitalsFace(store: store)
            case .fitness: FitnessFace(store: store)
            }
        }
    }
}

private struct WidgetBox<Content: View>: View {
    let fill: Color
    @ViewBuilder let content: () -> Content
    @EnvironmentObject private var t: Theme
    @Environment(\.nbHovered) private var hovered

    var body: some View {
        VStack(alignment: .leading, spacing: 3) { content() }
            .padding(11)
            .frame(width: PanelSize.widget.width - t.shadow, height: PanelSize.widget.height - t.shadow, alignment: .topLeading)
            .brutal(fill, pressed: hovered)
            .frame(width: PanelSize.widget.width, height: PanelSize.widget.height, alignment: .topLeading)
    }
}

private struct VitalsFace: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        let s = store.colony
        let living = s?.living ?? []
        let live = store.colonyOnline && !store.colonySample
        WidgetBox(fill: t.accent) {
            HStack(spacing: 6) {
                Text("Vitals").font(NB.font(15, .black))
                Spacer(minLength: 0)
                Circle().fill(live ? t.good : t.bad).frame(width: 11, height: 11)
                    .overlay(Circle().strokeBorder(t.ink, lineWidth: 2))
            }
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text("\(living.count)").font(NB.font(34, .black)).monospacedDigit()
                Text("alive, gen \(living.map(\.gen).max() ?? 0)").font(NB.font(13, .heavy)).lineLimit(1).minimumScaleFactor(0.8)
            }
            Text(s?.price.map { String(format: "HBAR $%.4f", $0) } ?? "HBAR price -").font(NB.font(13, .bold)).monospacedDigit().lineLimit(1)
            Text("Brain: \(brainName(s?.brain ?? "genes"))").font(NB.font(13, .bold)).lineLimit(1).minimumScaleFactor(0.75)
            if let r = s?.replayAt {
                Text("Time-lapse: \(Self.replayFormat.string(from: r))").font(NB.font(12, .bold)).lineLimit(1).minimumScaleFactor(0.75)
            } else if !live {
                Text("Offline").font(NB.font(12, .bold)).lineLimit(1)
            }
        }
        .foregroundStyle(t.ink)
    }

    private static let replayFormat: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "d MMM yyyy, HH:00"
        return f
    }()
}

private struct FitnessFace: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        let n = store.colony?.nursery
        let energies = store.livingAgents.map(\.energy)
        let edges = store.livingAgents.compactMap(\.edge)
        WidgetBox(fill: t.surface) {
            if !edges.isEmpty {
                // selection: the colony's average lead over just holding, and its newest generation
                let avg = edges.reduce(0, +) / Double(edges.count)
                Text("vs holding").font(NB.font(15, .black))
                Text(pctText(avg, digits: 2)).font(NB.font(28, .black)).monospacedDigit().lineLimit(1)
                    .foregroundStyle(avg >= 0 ? t.ink : t.bad)
                Text("colony, gen \(store.livingAgents.map(\.gen).max() ?? 0)").font(NB.font(12, .bold)).opacity(0.65)
                if store.edgeHistory.count > 1 {
                    Sparkline(values: store.edgeHistory, color: avg >= 0 ? t.good : t.bad).frame(height: 40).padding(.top, 2)
                }
            } else if let n, n.curve.count > 1 {
                Text("Fitness").font(NB.font(15, .black))
                Text(pctText(n.unseenFitness)).font(NB.font(28, .black)).monospacedDigit().lineLimit(1)
                Text("nursery champion").font(NB.font(12, .bold)).opacity(0.65)
                Sparkline(values: n.curve.map(\.best), color: t.main).frame(height: 40).padding(.top, 2)
                Text("best of \(n.curve.count) gens").font(NB.font(12, .bold)).opacity(0.65)
            } else {
                Text("Fitness").font(NB.font(15, .black))
                let best = store.livingAgents.map(\.fitness).max() ?? 0
                Text(pctText(best)).font(NB.font(28, .black)).monospacedDigit().lineLimit(1)
                Text("best alive").font(NB.font(12, .bold)).opacity(0.65)
                if energies.count > 1 { Sparkline(values: energies, color: t.good).frame(height: 40).padding(.top, 2) }
            }
        }
        .foregroundStyle(t.ink)
    }
}

// MARK: - in the room: a blocked action over its agent

struct AlertPill: View {
    let text: String
    @EnvironmentObject private var t: Theme

    var body: some View {
        HStack(alignment: .top, spacing: 7) {
            Image(systemName: "xmark.octagon.fill").font(.system(size: 15, weight: .black))
            Text(text).font(NB.font(15, .heavy)).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(Color.white)
        .padding(.horizontal, 13)
        .padding(.vertical, 9)
        .brutal(t.bad)
        .padding(.trailing, t.shadow + 2)
        .padding(.bottom, t.shadow + 2)
        .padding([.top, .leading], 2)
    }
}
