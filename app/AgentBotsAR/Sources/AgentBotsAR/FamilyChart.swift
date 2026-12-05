import SwiftUI

// The family tree as a chart standing in the room: the colony (its ENS name) at the top, each
// generation a row below, every agent a card joined to its parent by right-angled lines, so the
// chart is the ENS namespace (child.parent.agentoscolony.eth). Kept: every living agent, its
// ancestors, and the three most recent deaths (grey cards, dashed lines). Pinch a card to open
// that agent. Founders and immigrants hang from the colony; children from their first parent.

struct FamilyChart {
    struct Node: Identifiable {
        let id: String
        /// nil for the colony at the top
        let agent: ColonyAgent?
        let depth: Int
        /// its column, in leaf widths (a parent sits over the middle of its children)
        var x: CGFloat
        let parent: String?
    }

    let nodes: [Node]
    let rows: Int
    let columns: CGFloat
    let colony: String

    static func layout(_ s: ColonyState?) -> FamilyChart {
        let agents = s?.agents ?? []
        let named = Dictionary(agents.map { ($0.name, $0) }, uniquingKeysWith: { a, _ in a })
        var keep = Set<String>()
        for a in agents where a.alive {
            var n: String? = a.name
            while let x = n, let ag = named[x], !keep.contains(x) {
                keep.insert(x)
                n = ag.parents.first
            }
        }
        for a in agents.filter({ !$0.alive }).sorted(by: { ($0.died ?? .distantPast) > ($1.died ?? .distantPast) }).prefix(3) {
            keep.insert(a.name)
        }
        let shown = agents.filter { keep.contains($0.name) }
        var children: [String: [ColonyAgent]] = [:]
        for a in shown {
            let p = a.parents.first.flatMap { keep.contains($0) ? $0 : nil } ?? ""
            children[p, default: []].append(a)
        }
        for k in children.keys { children[k]!.sort { ($0.born ?? .distantPast) < ($1.born ?? .distantPast) } }

        // leaves take the next column; a parent sits over the middle of its children
        var nodes: [Node] = []
        var next: CGFloat = 0
        var deepest = 0
        @discardableResult
        func place(_ name: String, depth: Int, parent: String?) -> CGFloat {
            deepest = max(deepest, depth)
            let kids = children[name] ?? []
            let x: CGFloat
            if kids.isEmpty {
                x = next
                next += 1
            } else {
                let xs = kids.map { place($0.name, depth: depth + 1, parent: name.isEmpty ? "" : name) }
                x = (xs.first! + xs.last!) / 2
            }
            nodes.append(Node(id: name.isEmpty ? "" : name, agent: named[name], depth: depth, x: x, parent: parent))
            return x
        }
        place("", depth: 0, parent: nil)
        // the colony's ENS name: any founder's name without its own label
        let ens = agents.first { $0.parents.isEmpty && $0.ens?.contains(".") == true }?.ens
        let colony = ens.map { String($0.split(separator: ".", maxSplits: 1).last ?? Substring($0)) } ?? (s?.name ?? "the colony")
        return FamilyChart(nodes: nodes, rows: deepest + 1, columns: max(1, next), colony: colony)
    }
}

struct FamilyChartView: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    /// the chart's drawing area inside the window
    private let area = CGSize(width: PanelSize.treeGlass.width - 46, height: PanelSize.treeGlass.height - 54 - 40)

    var body: some View {
        let chart = FamilyChart.layout(store.colony)
        let colW = area.width / chart.columns
        let cardW = min(170, colW - 10), cardH: CGFloat = cardW < 140 ? 84 : 62
        let rowGap = chart.rows > 1 ? min(130, (area.height - cardH) / CGFloat(chart.rows - 1)) : 0
        let at: (FamilyChart.Node) -> CGPoint = { n in
            CGPoint(x: (n.x + 0.5) * colW, y: cardH / 2 + CGFloat(n.depth) * rowGap)
        }
        let byID = Dictionary(chart.nodes.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let alive = chart.nodes.filter { $0.agent?.alive == true }.count
        VStack(spacing: 6) {
            NBWindow(title: "Family tree", trailing: AnyView(
                Text("\(alive) alive. Grey: died. Pinch a card.").font(NB.font(14, .bold)).foregroundStyle(t.ink.opacity(0.75))
            )) {
                ZStack(alignment: .topLeading) {
                    // the lines first, under the cards: down from the parent, across, down to the child
                    Canvas { ctx, _ in
                        for n in chart.nodes {
                            guard let pid = n.parent, let p = byID[pid] else { continue }
                            let a = at(p), b = at(n)
                            let top = a.y + cardH / 2, bottom = b.y - cardH / 2, mid = (top + bottom) / 2
                            var path = Path()
                            path.move(to: CGPoint(x: a.x, y: top))
                            path.addLine(to: CGPoint(x: a.x, y: mid))
                            path.addLine(to: CGPoint(x: b.x, y: mid))
                            path.addLine(to: CGPoint(x: b.x, y: bottom))
                            let dead = n.agent?.alive == false
                            ctx.stroke(path, with: .color(dead ? t.ink.opacity(0.35) : t.ink),
                                       style: StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round, dash: dead ? [7, 6] : []))
                        }
                    }
                    .frame(width: area.width, height: area.height)
                    ForEach(chart.nodes) { n in
                        card(n, colony: chart.colony, alive: alive, narrow: cardW < 140)
                            .frame(width: n.agent == nil ? max(cardW, 220) : cardW, height: cardH)
                            .position(at(n))
                    }
                }
                .frame(width: area.width, height: area.height, alignment: .topLeading)
                .padding(.horizontal, 20)
                .padding(.vertical, 18)
            }
            .roomForShadow(t)
            .frame(width: PanelSize.treeGlass.width, height: PanelSize.treeGlass.height)
            WindowBar(id: "tree") { store.treeOpen = false }
        }
        .frame(width: PanelSize.tree.width, height: PanelSize.tree.height, alignment: .top)
    }

    @ViewBuilder
    private func card(_ n: FamilyChart.Node, colony: String, alive: Int, narrow: Bool) -> some View {
        if let a = n.agent {
            let detail = a.alive ? (a.wealth.map { "Gen \(a.gen), $\(Int($0.rounded()))" } ?? "Gen \(a.gen), \(hbarText(a.energy)) HBAR") : "died, \(a.cause ?? "starved")"
            GazeButton("chart-\(a.name)", radius: t.radius, action: { store.select(a.name) }) {
                Group {
                    if narrow {
                        // a narrow card stands up: the avatar over the name, so the name stays readable
                        VStack(spacing: 3) {
                            NBAvatar(code: a.code, color: a.alive ? a.tint : Color(white: 0.7), size: 30)
                            Text(a.name).font(NB.font(13, .heavy)).foregroundStyle(t.ink).lineLimit(1).minimumScaleFactor(0.55)
                            Text(detail).font(NB.font(11, .bold)).foregroundStyle(t.ink.opacity(0.65)).lineLimit(1).minimumScaleFactor(0.55)
                        }
                        .padding(.horizontal, 4)
                    } else {
                        HStack(spacing: 8) {
                            NBAvatar(code: a.code, color: a.alive ? a.tint : Color(white: 0.7), size: 38)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(a.name).font(NB.font(15, .heavy)).foregroundStyle(t.ink).lineLimit(1).minimumScaleFactor(0.6)
                                Text(detail).font(NB.font(12, .bold)).foregroundStyle(t.ink.opacity(0.65)).lineLimit(1).minimumScaleFactor(0.6)
                            }
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 9)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .brutal(a.alive ? t.surface : t.background, radius: 12)
                .opacity(a.alive ? 1 : 0.55)
            }
        } else {
            // the colony: the root of every name
            VStack(spacing: 1) {
                Text(colony).font(NB.font(17, .heavy)).foregroundStyle(Color.white).lineLimit(1).minimumScaleFactor(0.6)
                Text("the colony, \(alive) alive").font(NB.font(12, .bold)).foregroundStyle(Color.white.opacity(0.75))
            }
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .brutal(t.ink, radius: 12)
        }
    }
}
