import SwiftUI

// The OS, in a neobrutalist look (after neobrutalism.dev; see Brutal.swift): the main window with
// its tab bar ornament (Agents, Market, Activity, Settings), each agent's card, the progress
// widgets, Home, Control Center and the install alert. Each one is drawn into a picture that hangs
// in the room (see SpatialPanel), so sizes are fixed, nothing scrolls, and every control is a
// GazeButton. Sizes are in window points; every window is placed so a point shows at about 0.75
// screen points, so 15 pt is the smallest text, and 60 pt hit regions land at 44 on screen.

enum PanelSize {
    static let main = CGSize(width: 736, height: 452)
    /// the main window's box inside the picture; the tab bar sits 28 pt to its left, the window bar below
    static let mainGlass = CGRect(x: 96, y: 0, width: 640, height: 380)
    static let mainTabs = CGRect(x: 0, y: 72, width: 68, height: 236)
    /// the window bar and a generous margin around it, so a pinch just under it still grabs
    static let mainBar = CGRect(x: 96 + 320 - 110, y: 380, width: 220, height: 72)
    static let card = CGSize(width: 340, height: 470)
    static let widget = CGSize(width: 158, height: 158)
    static let home = CGSize(width: 500, height: 370)
    static let control = CGSize(width: 384, height: 226)
    static let alert = CGSize(width: 340, height: 430)
}

/// type sizes (window points)
enum TypeSize {
    static let pageTitle: CGFloat = 29
    static let title: CGFloat = 22
    static let section: CGFloat = 19
    static let body: CGFloat = 17
    static let secondary: CGFloat = 15
    static let meta: CGFloat = 13
}

// MARK: - small parts

/// an agent's (or an app's) round badge
struct Avatar: View {
    let code: String
    let c1: Color
    var c2: Color = .clear
    var size: CGFloat = 40

    var body: some View { NBAvatar(code: code, color: c1, size: size) }
}

/// status as a word in a coloured box (with a symbol, never colour alone)
struct StatusPill: View {
    let status: String
    @EnvironmentObject private var t: Theme

    var body: some View {
        switch status {
        case "Working": NBBadge(text: "Working", fill: t.good, icon: "bolt.fill")
        case "Done": NBBadge(text: "Done", fill: t.main, icon: "checkmark")
        case "Paused": NBBadge(text: "Paused", fill: t.accent, icon: "pause.fill")
        case "Idle": NBBadge(text: "Idle", fill: t.surface)
        default: NBBadge(text: status, fill: t.accent)
        }
    }
}

/// a progress bar
struct Bar: View {
    let value: Double
    var color: Color?
    var height: CGFloat = 18

    var body: some View { NBProgress(value: value, color: color, height: height) }
}

/// a 44 pt button with a verb in title case
struct PillButton: View {
    let id: String
    let title: String
    var icon: String?
    var prominent = false
    let action: () -> Void

    var body: some View { NBButton(id: id, title: title, icon: icon, kind: prominent ? .main : .neutral, action: action) }
}

/// a 44 pt square icon button
struct RoundButton: View {
    let id: String
    let icon: String
    var kind: NBKind = .neutral
    let action: () -> Void

    var body: some View { NBIconButton(id: id, icon: icon, kind: kind, action: action) }
}

/// tabs
struct Segments: View {
    let id: String
    let names: [String]
    let selected: Int
    let pick: (Int) -> Void

    var body: some View { NBTabs(id: id, names: names, selected: selected, pick: pick) }
}

/// under a window: a small close box and a chunky grab bar
struct WindowBar: View {
    let id: String
    let close: () -> Void
    @EnvironmentObject private var t: Theme

    var body: some View {
        HStack(spacing: 8) {
            GazeButton("\(id)-close", radius: t.radius, action: close) {
                NBIconFace(icon: "xmark", kind: .neutral, size: 34)
                    .frame(width: 44, height: 44)
            }
            // pinch it (or long-press it on the screen) and move: the window follows
            GazeButton("\(id)-grab", radius: t.radius, action: {}) {
                GrabBarFace().frame(width: 150, height: 44)
            }
            Color.clear.frame(width: 52, height: 1) // keeps the grab bar centred under the window
        }
        .frame(height: 44)
    }
}

struct GrabBarFace: View {
    @EnvironmentObject private var t: Theme
    @Environment(\.nbHovered) private var hovered

    var body: some View {
        Capsule().fill(hovered ? t.accent : t.surface)
            .overlay(Capsule().strokeBorder(t.ink, lineWidth: t.border))
            .frame(width: 120, height: 16)
            .background(Capsule().fill(t.ink).frame(width: 120, height: 16).offset(x: hovered ? 0 : 3, y: hovered ? 0 : 3))
            .offset(x: hovered ? 3 : 0, y: hovered ? 3 : 0)
    }
}

/// a square tab in the main window's tab bar
struct NBTabIcon: View {
    let icon: String
    let active: Bool
    @EnvironmentObject private var t: Theme
    @Environment(\.nbHovered) private var hovered

    var body: some View {
        Image(systemName: icon)
            .font(.system(size: 18, weight: .black))
            .foregroundStyle(t.ink)
            .frame(width: 44, height: 44)
            .background(RoundedRectangle(cornerRadius: t.radius, style: .continuous).fill(active ? t.main : hovered ? t.accent : t.surface))
            .overlay(RoundedRectangle(cornerRadius: t.radius, style: .continuous).strokeBorder(t.ink, lineWidth: active || hovered ? t.border : 0))
    }
}

/// a row in a white card: a label on the left, its value on the right
private struct Fact: View {
    let key: String
    let value: String
    @EnvironmentObject private var t: Theme

    var body: some View {
        HStack(spacing: 12) {
            Text(key).font(NB.font(15, .bold)).foregroundStyle(t.ink.opacity(0.6))
            Spacer(minLength: 8)
            Text(value).font(NB.font(15, .bold)).foregroundStyle(t.ink).lineLimit(1)
        }
        .padding(.horizontal, 14)
        .frame(height: 40)
    }
}

// MARK: - the main window

struct MainWindowView: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        HStack(alignment: .top, spacing: 28) {
            // tab bar ornament, outside the window on the leading side, centred on it
            VStack(spacing: 10) {
                ForEach(AgentStore.MainTab.allCases, id: \.self) { tab in
                    GazeButton("tab-\(tab.rawValue)", radius: t.radius, action: { store.mainTab = tab }) {
                        NBTabIcon(icon: icon(tab), active: store.mainTab == tab)
                    }
                }
            }
            .padding(7)
            .brutal(t.surface, radius: t.radius + 4)
            .roomForShadow(t)
            .frame(width: PanelSize.mainTabs.width, height: PanelSize.mainGlass.height)

            VStack(spacing: 6) {
                NBWindow(title: store.mainTab.rawValue, trailing: AnyView(NBBadge(text: "AGENT OS", fill: t.accent))) {
                    Group {
                        switch store.mainTab {
                        case .agents: agentsPane
                        case .market: marketPane
                        case .activity: activityPane
                        case .settings: settingsPane
                        }
                    }
                    .padding(18)
                }
                .roomForShadow(t)
                .frame(width: PanelSize.mainGlass.width, height: PanelSize.mainGlass.height)
                WindowBar(id: "main") { store.mainOpen = false }
            }
        }
        .frame(width: PanelSize.main.width, height: PanelSize.main.height, alignment: .topLeading)
    }

    private func icon(_ tab: AgentStore.MainTab) -> String {
        switch tab {
        case .agents: return "person.2.fill"
        case .market: return "bag.fill"
        case .activity: return "list.bullet.rectangle.fill"
        case .settings: return "gearshape.fill"
        }
    }

    // Agents: a list on the left, the chosen agent on the right
    private var agentsPane: some View {
        HStack(alignment: .top, spacing: 18) {
            VStack(alignment: .leading, spacing: 10) {
                ForEach(store.rows.prefix(4)) { r in
                    GazeButton("row-\(r.id)", radius: t.radius, action: { store.listID = r.id }) {
                        AgentRow(row: r, selected: store.listID == r.id)
                    }
                }
                Spacer(minLength: 0)
            }
            .frame(width: 222)

            if let r = store.rows.first(where: { $0.id == store.listID }) {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(spacing: 12) {
                        Avatar(code: r.code, c1: r.color, size: 50)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(r.name).font(NB.font(22, .black)).foregroundStyle(t.ink)
                            Text(r.ens).font(NB.font(14, .bold)).foregroundStyle(t.ink.opacity(0.6)).lineLimit(1)
                        }
                        Spacer(minLength: 0)
                    }
                    VStack(spacing: 0) {
                        Fact(key: "Task", value: r.task)
                        Rectangle().fill(t.ink).frame(height: t.border)
                        Fact(key: "Now", value: r.step)
                        Rectangle().fill(t.ink).frame(height: t.border)
                        Fact(key: "Progress", value: r.status == "Working" ? "\(r.pct)%, \(r.eta.lowercased())" : r.status)
                    }
                    .brutal(t.surface)
                    Spacer(minLength: 0)
                    HStack(spacing: 14) {
                        PillButton(id: "main-pause-\(r.id)", title: r.paused ? "Resume" : "Pause", icon: r.paused ? "play.fill" : "pause.fill") { store.togglePause(r.id) }
                        PillButton(id: "main-open-\(r.id)", title: "Open", icon: "arrow.up.right", prominent: true) { store.select(r.id) }
                    }
                    .roomForShadow(t)
                }
            }
        }
    }

    // Market: agents other people publish, each an ENS name
    private var marketPane: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(marketItems) { m in
                HStack(spacing: 14) {
                    Image(systemName: m.icon).font(.system(size: 18, weight: .black)).foregroundStyle(t.ink)
                        .frame(width: 44, height: 44)
                        .brutal(m.color, radius: t.radius, shadow: false)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(m.name).font(NB.font(17, .heavy)).foregroundStyle(t.ink)
                        Text("\(m.blurb) \(m.fee).").font(NB.font(14, .bold)).foregroundStyle(t.ink.opacity(0.6)).lineLimit(1)
                    }
                    Spacer(minLength: 8)
                    let have = store.installed.contains(m)
                    NBButton(id: "get-\(m.id)", title: have ? "Installed" : "Get", kind: have ? .neutral : .main) {
                        if !store.installed.contains(m) { store.get(m) }
                    }
                    .frame(width: 124)
                }
                .padding(.horizontal, 12)
                .frame(height: 70)
                .brutal(t.surface)
            }
            Spacer(minLength: 0)
        }
        .roomForShadow(t)
    }

    // Activity: payments and finished tasks, newest first
    private var activityPane: some View {
        VStack(alignment: .leading, spacing: 12) {
            Segments(id: "filter", names: ["All", "Payments", "Tasks"], selected: store.activityFilter) { store.activityFilter = $0 }
            let events = store.activity.filter { e in
                store.activityFilter == 0 || (store.activityFilter == 1 && e.kind == .payment) || (store.activityFilter == 2 && e.kind != .payment)
            }
            if events.isEmpty {
                Text("Nothing yet. Payments and finished tasks show up here.")
                    .font(NB.font(17, .bold)).foregroundStyle(t.ink.opacity(0.6)).padding(.top, 8)
            } else {
                VStack(spacing: 0) {
                    ForEach(Array(events.prefix(3).enumerated()), id: \.element.id) { i, e in
                        if i > 0 { Rectangle().fill(t.ink).frame(height: t.border) }
                        HStack(spacing: 12) {
                            Image(systemName: e.kind == .payment ? "creditcard.fill" : e.kind == .install ? "arrow.down" : "checkmark")
                                .font(.system(size: 15, weight: .black)).foregroundStyle(t.ink)
                                .frame(width: 36, height: 36)
                                .brutal(e.color, radius: t.radius - 2, shadow: false)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(e.title).font(NB.font(16, .heavy)).foregroundStyle(t.ink).lineLimit(1)
                                Text(e.body).font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.6)).lineLimit(1)
                            }
                            Spacer(minLength: 8)
                            VStack(alignment: .trailing, spacing: 1) {
                                if let a = e.amount { Text(a).font(NB.font(16, .black)).foregroundStyle(t.ink).monospacedDigit() }
                                Text(ago(e.time)).font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.6))
                            }
                        }
                        .padding(.horizontal, 12)
                        .frame(height: 58)
                    }
                }
                .brutal(t.surface)
                .roomForShadow(t)
            }
            Spacer(minLength: 0)
        }
    }

    // Settings: how the room and the agents behave
    private var settingsPane: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(spacing: 0) {
                toggleRow("Hide Behind Real Objects", icon: "eye.slash.fill", on: store.occlusion) { store.occlusion.toggle() }
                Rectangle().fill(t.ink).frame(height: t.border)
                toggleRow("Point With Your Hand", icon: "hand.point.up.left.fill", on: store.handTracking) { store.handTracking.toggle() }
                Rectangle().fill(t.ink).frame(height: t.border)
                HStack(spacing: 12) {
                    Image(systemName: "ruler.fill").font(.system(size: 16, weight: .black)).frame(width: 26)
                    Text("Agent Size").font(NB.font(17, .heavy))
                    Spacer()
                    NBIconButton(id: "size-down", icon: "minus", size: 38) { store.setAgentHeight(max(6, store.agentHeightCM - 3)) }
                    Text("\(Int(store.agentHeightCM)) cm").font(NB.font(17, .black)).monospacedDigit().frame(width: 64)
                    NBIconButton(id: "size-up", icon: "plus", size: 38) { store.setAgentHeight(min(75, store.agentHeightCM + 3)) }
                }
                .foregroundStyle(t.ink)
                .padding(.horizontal, 14)
                .frame(height: 60)
            }
            .brutal(t.surface)
            NBButton(id: "place-again", title: "Move Agents", icon: "arrow.down.to.line", kind: .accent) { store.stage?.placeAgain() }
                .frame(width: 230)
            Spacer(minLength: 0)
        }
        .roomForShadow(t)
    }

    private func toggleRow(_ title: String, icon: String, on: Bool, action: @escaping () -> Void) -> some View {
        GazeButton("toggle-\(title)", radius: t.radius, action: action) {
            HStack(spacing: 12) {
                Image(systemName: icon).font(.system(size: 16, weight: .black)).frame(width: 26)
                Text(title).font(NB.font(17, .heavy))
                Spacer()
                NBSwitch(on: on)
            }
            .foregroundStyle(t.ink)
            .padding(.horizontal, 14)
            .frame(height: 60)
            .contentShape(Rectangle())
        }
    }
}

/// one agent in the main window's list
private struct AgentRow: View {
    let row: AgentStore.Row
    let selected: Bool
    @EnvironmentObject private var t: Theme
    @Environment(\.nbHovered) private var hovered

    var body: some View {
        HStack(spacing: 12) {
            Avatar(code: row.code, c1: row.color, size: 38)
            VStack(alignment: .leading, spacing: 1) {
                Text(row.name).font(NB.font(17, .heavy)).foregroundStyle(t.ink)
                Text(row.status == "Working" ? "\(row.pct)%" : row.status)
                    .font(NB.font(14, .bold)).foregroundStyle(t.ink.opacity(0.65)).lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 10)
        .frame(height: 56)
        .brutal(selected ? t.accent : t.surface, pressed: hovered)
    }
}

struct TintedIcon: LabelStyle {
    let color: Color

    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 10) {
            configuration.icon.foregroundStyle(color)
            configuration.title
        }
    }
}

// MARK: - a progress widget, framed on the wall

struct WidgetView: View {
    @ObservedObject var store: AgentStore
    let id: String
    @EnvironmentObject private var t: Theme

    var body: some View {
        GazeButton("widget-\(id)", radius: t.radius, action: { store.select(id) }) {
            WidgetFace(row: store.rows.first(where: { $0.id == id }))
        }
    }
}

private struct WidgetFace: View {
    let row: AgentStore.Row?
    @EnvironmentObject private var t: Theme
    @Environment(\.nbHovered) private var hovered

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let r = row {
                Text(r.name).font(NB.font(16, .black)).foregroundStyle(t.ink).lineLimit(1).minimumScaleFactor(0.9)
                Spacer(minLength: 0)
                Text(r.status == "Working" ? "\(r.pct)%" : r.status)
                    .font(NB.font(r.status == "Working" ? 40 : 24, .black))
                    .foregroundStyle(t.ink)
                    .monospacedDigit()
                    .lineLimit(1)
                Bar(value: Double(r.pct) / 100, color: t.surface, height: 14)
            }
        }
        .padding(13)
        .frame(width: PanelSize.widget.width - t.shadow, height: PanelSize.widget.height - t.shadow, alignment: .topLeading)
        .brutal(row?.color ?? t.surface, pressed: hovered)
        .frame(width: PanelSize.widget.width, height: PanelSize.widget.height, alignment: .topLeading)
    }
}

// MARK: - Home: every app as a chunky tile

struct HomeWindowView: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        let apps: [(id: String, name: String, icon: String?, code: String?, color: Color, action: () -> Void)] =
            store.rows.map { r in (r.id, r.name, nil, r.code, r.color, { store.homeOpen = false; store.select(r.id) }) }
            + [
                ("market", "Market", "bag.fill", nil, Color(hex: "#FF9F43"), { store.homeOpen = false; store.mainTab = .market; store.mainOpen = true }),
                ("activity", "Activity", "list.bullet.rectangle.fill", nil, Color(hex: "#2EC4B6"), { store.homeOpen = false; store.mainTab = .activity; store.mainOpen = true }),
                ("agents", "Agents", "person.2.fill", nil, Color(hex: "#7A83FF"), { store.homeOpen = false; store.mainTab = .agents; store.mainOpen = true }),
                ("settings", "Settings", "gearshape.fill", nil, Color(hex: "#C8D1DC"), { store.homeOpen = false; store.mainTab = .settings; store.mainOpen = true }),
                ("youtube", "YouTube", "play.rectangle.fill", nil, Color(hex: "#FF4D50"), { store.homeOpen = false; store.youtubeOpen = true }),
                ("record", store.recording ? "Stop" : "Record", store.recording ? "stop.fill" : "record.circle", nil, Color(hex: "#FACC00"), { store.homeOpen = false; store.stage?.toggleRecording() }),
            ]
        let rows = stride(from: 0, to: apps.count, by: 4).map { Array(apps[$0..<min($0 + 4, apps.count)]) }
        NBWindow(title: "Apps", titleFill: t.accent) {
            VStack(alignment: .leading, spacing: 14) {
                ForEach(rows.indices, id: \.self) { i in
                    HStack(spacing: 12) {
                        ForEach(rows[i], id: \.id) { app in
                            GazeButton("home-\(app.id)", radius: t.radius, action: app.action) {
                                AppTile(name: app.name, icon: app.icon, code: app.code, color: app.color)
                            }
                        }
                    }
                }
            }
            .padding(18)
        }
        .roomForShadow(t)
        .frame(width: PanelSize.home.width, height: PanelSize.home.height)
    }
}

private struct AppTile: View {
    let name: String
    let icon: String?
    let code: String?
    let color: Color
    @EnvironmentObject private var t: Theme
    @Environment(\.nbHovered) private var hovered

    var body: some View {
        VStack(spacing: 6) {
            Group {
                if let icon {
                    Image(systemName: icon).font(.system(size: 26, weight: .black))
                } else {
                    Text(code ?? "").font(NB.font(22, .black))
                }
            }
            .foregroundStyle(t.ink)
            .frame(width: 62, height: 62)
            .brutal(color, radius: t.radius + 4, pressed: hovered)
            Text(name).font(NB.font(15, .heavy)).foregroundStyle(t.ink).lineLimit(1)
        }
        .frame(width: 104)
    }
}

// MARK: - Control Center

struct ControlCenterView: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        NBWindow(title: "Control Center", titleFill: t.accent) {
            VStack(spacing: 10) {
                HStack(spacing: 8) {
                    tile("Home", "circle.grid.2x2.fill", on: false) { store.controlOpen = false; store.homeOpen = true }
                    tile("Agents", "macwindow", on: store.mainOpen) { store.mainOpen.toggle() }
                    tile("Widgets", "square.grid.2x2.fill", on: store.widgetsOpen) { store.widgetsOpen.toggle() }
                    tile(store.recording ? "Stop" : "Record", store.recording ? "stop.fill" : "record.circle", on: store.recording, fill: t.bad) {
                        store.controlOpen = false
                        store.stage?.toggleRecording()
                    }
                }
                HStack(spacing: 8) {
                    tile("Hands", "hand.point.up.left.fill", on: store.handTracking) { store.handTracking.toggle() }
                    tile("Hide", "eye.slash.fill", on: store.occlusion) { store.occlusion.toggle() }
                    tile("YouTube", "play.rectangle.fill", on: store.youtubeOpen) { store.controlOpen = false; store.youtubeOpen.toggle() }
                    tile("Surfaces", "square.grid.3x3.fill", on: store.showSurfaces) { store.showSurfaces.toggle() }
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
        }
        .roomForShadow(t)
        .frame(width: PanelSize.control.width, height: PanelSize.control.height)
    }

    private func tile(_ title: String, _ icon: String, on: Bool, fill: Color? = nil, action: @escaping () -> Void) -> some View {
        GazeButton("cc-\(title)", radius: t.radius, action: action) {
            ControlTile(title: title, icon: icon, on: on, fill: fill)
        }
    }
}

private struct ControlTile: View {
    let title: String
    let icon: String
    let on: Bool
    var fill: Color?
    @EnvironmentObject private var t: Theme
    @Environment(\.nbHovered) private var hovered

    var body: some View {
        VStack(spacing: 4) {
            Image(systemName: icon)
                .font(.system(size: 18, weight: .black))
                .foregroundStyle(t.ink)
                .frame(width: 48, height: 48)
                .brutal(on ? (fill ?? t.main) : t.surface, pressed: hovered)
            Text(title).font(NB.font(13, .heavy)).foregroundStyle(t.ink).lineLimit(1)
        }
        .frame(width: 84)
    }
}

// MARK: - the install alert (in front of the main window)

struct AlertWindowView: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        Group {
            if let m = store.alertItem {
                NBWindow(title: "Allow \(m.name)?", titleFill: t.accent) {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack(spacing: 12) {
                            Image(systemName: m.icon).font(.system(size: 22, weight: .black)).foregroundStyle(t.ink)
                                .frame(width: 52, height: 52)
                                .brutal(m.color, radius: t.radius, shadow: false)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(m.name).font(NB.font(19, .black)).foregroundStyle(t.ink)
                                Text(m.ens).font(NB.font(13, .bold)).foregroundStyle(t.ink.opacity(0.6)).lineLimit(1)
                            }
                        }
                        VStack(alignment: .leading, spacing: 8) {
                            ForEach(m.perms.prefix(3), id: \.self) { p in
                                HStack(alignment: .top, spacing: 8) {
                                    Image(systemName: "checkmark.square.fill").font(.system(size: 15, weight: .black)).foregroundStyle(t.ink)
                                    Text(p).font(NB.font(15, .bold)).foregroundStyle(t.ink).lineLimit(2)
                                }
                            }
                        }
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .brutal(t.surface, shadow: false)
                        Text("It can only do what you allow here.").font(NB.font(14, .bold)).foregroundStyle(t.ink.opacity(0.65))
                        Spacer(minLength: 0)
                        // the default action on top, as visionOS stacks them
                        PillButton(id: "alert-yes", title: "Allow", prominent: true) { store.allow(m) }
                        PillButton(id: "alert-no", title: "Don't Allow") { store.alertItem = nil }
                    }
                    .padding(16)
                    .roomForShadow(t)
                }
                .roomForShadow(t)
                .frame(width: PanelSize.alert.width, height: PanelSize.alert.height)
            }
        }
    }
}

// MARK: - one agent's card, standing on the desk beside it

struct AgentWindowView: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        NBWindow(title: store.selectedName, titleFill: store.selectedColor,
                 trailing: AnyView(NBIconButton(id: "agent-close", icon: "xmark", size: 36) { store.select(nil) })) {
            VStack(alignment: .leading, spacing: 12) {
                Text(store.selectedENS).font(NB.font(14, .bold)).foregroundStyle(t.ink.opacity(0.6)).lineLimit(1)
                Segments(id: "agent-tab", names: AgentStore.Tab.allCases.map(\.rawValue), selected: AgentStore.Tab.allCases.firstIndex(of: store.tab) ?? 0) {
                    store.open(AgentStore.Tab.allCases[$0])
                }
                switch store.tab {
                case .task: taskPane
                case .talk: talkPane
                case .moves: movesPane
                }
                Spacer(minLength: 0)
            }
            .padding(16)
        }
        .roomForShadow(t)
        .frame(width: PanelSize.card.width, height: PanelSize.card.height)
    }

    @ViewBuilder private var taskPane: some View {
        if let task = store.task {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    StatusPill(status: task.status)
                    Spacer(minLength: 4)
                    Text(task.eta).font(NB.font(14, .bold)).foregroundStyle(t.ink.opacity(0.65)).monospacedDigit().lineLimit(1)
                }
                Text(task.title).font(NB.font(18, .heavy)).foregroundStyle(t.ink).lineLimit(2)
                HStack(spacing: 10) {
                    Bar(value: Double(task.pct) / 100, color: store.selectedColor)
                    Text("\(task.pct)%").font(NB.font(17, .black)).foregroundStyle(t.ink).monospacedDigit()
                }
                VStack(alignment: .leading, spacing: 5) {
                    ForEach(Array(task.steps.prefix(4).enumerated()), id: \.offset) { _, step in
                        HStack(spacing: 9) {
                            Image(systemName: stepIcon(step.state)).font(.system(size: 15, weight: .black))
                                .foregroundStyle(step.state == .todo ? t.ink.opacity(0.35) : t.ink).frame(width: 20)
                            Text(step.text)
                                .font(NB.font(15, step.state == .current ? .heavy : .bold))
                                .foregroundStyle(step.state == .todo ? t.ink.opacity(0.5) : t.ink)
                                .lineLimit(1)
                        }
                    }
                }
                Spacer(minLength: 0)
                HStack(spacing: 14) {
                    PillButton(id: "agent-pause", title: task.paused ? "Resume" : "Pause", icon: task.paused ? "play.fill" : "pause.fill") { store.togglePause() }
                    PillButton(id: "agent-come", title: "Come", icon: "figure.walk", prominent: true) { store.comeHere() }
                }
                .roomForShadow(t)
            }
        }
    }

    private func stepIcon(_ s: AgentStore.StepState) -> String {
        switch s {
        case .done: return "checkmark.square.fill"
        case .current: return "arrow.right.square.fill"
        case .paused: return "pause.rectangle.fill"
        case .todo: return "square"
        }
    }

    private var talkPane: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(spacing: 8) {
                Spacer(minLength: 0)
                ForEach(store.chat.suffix(3)) { line in
                    HStack {
                        if line.fromYou { Spacer(minLength: 30) }
                        Text(line.text)
                            .font(NB.font(15, .bold))
                            .foregroundStyle(t.ink)
                            .lineLimit(2)
                            .padding(.horizontal, 11)
                            .padding(.vertical, 7)
                            .brutal(line.fromYou ? t.main : t.surface, radius: t.radius, shadow: false)
                        if !line.fromYou { Spacer(minLength: 30) }
                    }
                }
                if store.thinking {
                    HStack { Text("...").font(NB.font(17, .black)).padding(.horizontal, 12).padding(.vertical, 3).brutal(t.surface, shadow: false); Spacer() }
                }
            }
            .frame(height: 112)
            .clipped()
            // short labels; each sends a full question the agent understands
            let prompts = [("What's Up", "What are you doing?"), ("Progress", "How far along?"), ("Time Left", "How long left?"), ("Dance", "Dance!")]
            VStack(spacing: 12) {
                ForEach(0..<2, id: \.self) { row in
                    HStack(spacing: 12) {
                        ForEach(prompts[(row * 2)..<(row * 2 + 2)], id: \.0) { p in
                            NBButton(id: "say-\(p.0)", title: p.0, kind: .neutral, height: 42) { store.send(p.1) }
                        }
                    }
                }
            }
            .roomForShadow(t)
            HStack(spacing: 10) {
                Text(store.listening ? (store.draft.isEmpty ? "Listening..." : store.draft) : "Talk to \(store.selectedName)")
                    .font(NB.font(15, .bold))
                    .foregroundStyle(t.ink.opacity(store.listening ? 1 : 0.6))
                    .lineLimit(1)
                    .padding(.horizontal, 12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .frame(height: 44)
                    .brutal(t.surface, shadow: false)
                NBIconButton(id: "agent-mic", icon: store.listening ? "waveform" : "mic.fill", kind: store.listening ? .danger : .main) { store.mic() }
            }
            .roomForShadow(t)
        }
    }

    private var movesPane: some View {
        let moves = Array(moveButtons.prefix(6))
        return VStack(spacing: 12) {
            ForEach([0, 3], id: \.self) { i in
                HStack(spacing: 12) {
                    ForEach(moves[i..<min(i + 3, moves.count)], id: \.0) { move in
                        NBButton(id: "move-\(move.0)", title: move.1, kind: .accent, height: 44) { store.playMove(move.0) }
                    }
                }
            }
        }
        .roomForShadow(t)
    }
}

// MARK: - text in the room: name tags, speech bubbles, hints, the chevron, the record pill

struct NameTag: View {
    let name: String
    let detail: String
    let color: Color
    @EnvironmentObject private var t: Theme

    var body: some View {
        HStack(spacing: 7) {
            RoundedRectangle(cornerRadius: 3).fill(color).frame(width: 12, height: 12)
                .overlay(RoundedRectangle(cornerRadius: 3).strokeBorder(t.ink, lineWidth: 2))
            Text(name).font(NB.font(15, .black))
            if !detail.isEmpty {
                Text(detail).font(NB.font(15, .bold)).monospacedDigit().opacity(0.65)
            }
        }
        .foregroundStyle(t.ink)
        .padding(.horizontal, 11)
        .frame(height: 32)
        .brutal(t.surface)
        .padding(.trailing, t.shadow + 2)
        .padding(.bottom, t.shadow + 2)
        .padding([.top, .leading], 2)
    }
}

struct SpeechBubble: View {
    let text: String
    @EnvironmentObject private var t: Theme

    var body: some View {
        Text(text)
            .font(NB.font(15, .heavy))
            .foregroundStyle(t.ink)
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 13)
            .padding(.vertical, 9)
            .brutal(t.accent)
            .padding(.trailing, t.shadow + 2)
            .padding(.bottom, t.shadow + 2)
            .padding([.top, .leading], 2)
    }
}

struct HintPill: View {
    let text: String
    @EnvironmentObject private var t: Theme

    var body: some View {
        Text(text)
            .font(NB.font(17, .black))
            .foregroundStyle(t.ink)
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .brutal(t.main)
            .padding(.trailing, t.shadow + 2)
            .padding(.bottom, t.shadow + 2)
            .padding([.top, .leading], 2)
    }
}

struct ChevronButton: View {
    let hover: Bool
    @EnvironmentObject private var t: Theme

    var body: some View {
        Image(systemName: "chevron.down")
            .font(.system(size: 18, weight: .black))
            .foregroundStyle(t.ink)
            .frame(width: 46, height: 46)
            .brutal(hover ? t.main : t.accent, pressed: hover)
            .padding(10)
    }
}

/// while recording: a red box at the top of your view with the time; point at it to stop
struct RecordingPill: View {
    let seconds: Int
    let hover: Bool
    @EnvironmentObject private var t: Theme

    var body: some View {
        HStack(spacing: 8) {
            Circle().fill(t.ink).frame(width: 11, height: 11)
            Text(String(format: "REC %d:%02d", seconds / 60, seconds % 60)).font(NB.font(15, .black)).monospacedDigit()
            Text("STOP").font(NB.font(13, .black)).padding(.horizontal, 6).frame(height: 22).brutal(t.surface, radius: 4, shadow: false)
        }
        .foregroundStyle(t.ink)
        .padding(.horizontal, 12)
        .frame(height: 38)
        .brutal(t.bad, pressed: hover)
        .padding(.trailing, t.shadow + 2)
        .padding(.bottom, t.shadow + 2)
        .padding([.top, .leading], 2)
    }
}
