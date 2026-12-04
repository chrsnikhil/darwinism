import SwiftUI
import UIKit

/// Everything the windows show. The stage refreshes the agents' numbers four times a second,
/// and a value is only published when it actually changed (each change redraws a window).
@MainActor
final class AgentStore: ObservableObject {
    enum Tab: String, CaseIterable { case task = "Task", talk = "Talk", moves = "Moves" }
    enum MainTab: String, CaseIterable { case agents = "Agents", market = "Market", activity = "Activity", settings = "Settings" }
    enum StepState { case done, current, paused, todo }

    struct Step: Equatable {
        let text: String
        let state: StepState
    }

    struct TaskView: Equatable {
        let title: String
        let status: String
        let eta: String
        let pct: Int
        let steps: [Step]
        let paused: Bool
    }

    /// one agent as the windows show it
    struct Row: Identifiable, Equatable {
        let id: String
        let name: String
        let code: String
        let ens: String
        let role: String
        let color: Color
        let color2: Color
        let status: String
        let pct: Int
        let task: String
        let step: String
        let eta: String
        let paused: Bool
    }

    struct Line: Identifiable, Equatable {
        let id: Int
        let fromYou: Bool
        let text: String
    }

    /// the one hint shown before the agents are placed (a label in the room, not on the screen)
    @Published var status = ""
    @Published var placed = false

    // agents
    @Published var rows: [Row] = []
    @Published var selectedID: String? {
        didSet { stage?.windowsChanged() }
    }
    @Published var tab: Tab = .task
    @Published var task: TaskView?
    @Published var chat: [Line] = []
    @Published var thinking = false
    @Published var listening = false
    @Published var draft = ""

    // the OS
    @Published var mainOpen = false { didSet { stage?.windowsChanged() } }
    @Published var homeOpen = false { didSet { stage?.windowsChanged() } }
    @Published var controlOpen = false { didSet { stage?.windowsChanged() } }
    @Published var widgetsOpen = true { didSet { stage?.windowsChanged() } }
    @Published var portalOpen = false { didSet { stage?.windowsChanged() } }
    @Published var youtubeOpen = false { didSet { stage?.windowsChanged() } }
    /// which place the portal opens onto (portalScenes)
    @Published var portalScene = 0 { didSet { stage?.portalSceneChanged() } }
    /// Record My View is running
    @Published var recording = false
    @Published var alertItem: MarketItem? { didSet { stage?.windowsChanged() } }
    @Published var mainTab: MainTab = .agents
    @Published var listID: String?
    @Published var installed: [MarketItem] = []
    @Published var activity: [ActivityEvent] = []
    @Published var activityFilter = 0

    // settings
    @Published var showSurfaces = true { didSet { stage?.setSurfacesVisible(showSurfaces) } }
    /// Hide things behind real objects using the LiDAR room mesh. Off by default: the mesh is a few
    /// centimetres rough, so it cut flickering holes in windows posted on walls (and agents), and
    /// visionOS never lets the room hide its windows either.
    @Published var occlusion = false { didSet { stage?.setOcclusion(occlusion) } }
    @Published var agentHeightCM: Double = 12
    /// point and pinch with your free hand in front of the camera
    @Published var handTracking = true

    weak var stage: BotStage?

    var selected: Agent? { selectedID.flatMap { stage?.agent(id: $0) } }
    var selectedName: String { selected?.name ?? previewRow?.name ?? "" }
    var selectedENS: String { selected?.spec.ens ?? previewRow?.ens ?? "" }
    var selectedCode: String { selected?.spec.code ?? previewRow?.code ?? "" }
    var selectedColor: Color { selected.map { Color(uiColor: $0.color) } ?? previewRow?.color ?? .blue }

    /// sample data for design reviews (the windows drawn from the laptop before the agents are placed)
    private(set) var previewing = false
    private var previewRow: Row? { previewing ? rows.first { $0.id == selectedID } : nil }

    func preview(_ bots: [BotSpec]) {
        guard rows.isEmpty || previewing else { return }
        previewing = true
        let pcts = [62, 100, 18], statuses = ["Working", "Done", "Working"]
        rows = bots.enumerated().map { i, b in
            Row(id: b.id, name: b.name, code: b.code, ens: b.ens, role: b.role, color: Color(uiColor: UIColor(hex: b.color)), color2: Color(uiColor: UIColor(hex: b.color2)),
                status: statuses[i % 3], pct: pcts[i % 3], task: b.tasks.first?.title ?? "", step: b.tasks.first?.steps.first ?? "", eta: "About 20 s left", paused: false)
        }
        if listID == nil { listID = rows.first?.id }
        if selectedID == nil { selectedID = rows.first?.id }
        if let b = bots.first, let task = b.tasks.first {
            self.task = TaskView(title: task.title, status: "Working", eta: "About 20 s left", pct: 62,
                                 steps: task.steps.enumerated().map { i, s in Step(text: s, state: i < 2 ? .done : i == 2 ? .current : .todo) }, paused: false)
        }
        chat = [Line(id: 1, fromYou: false, text: "Hi, I'm \(bots.first?.name ?? "Watcher"). Ask me anything."),
                Line(id: 2, fromYou: true, text: "How far along?"),
                Line(id: 3, fromYou: false, text: "62 percent done. Two steps left.")]
        if activity.isEmpty {
            activity = [ActivityEvent(kind: .payment, title: "Watcher paid 0.02 HBAR", body: "x402 on Hedera testnet", amount: "-0.02 HBAR", tx: nil, color: Color(hex: "#57a8f2")),
                        ActivityEvent(kind: .task, title: "Swapper finished", body: "Rebalance into USDC", amount: nil, tx: nil, color: Color(hex: "#5ccf8d")),
                        ActivityEvent(kind: .install, title: "Installed Gas Oracle", body: "gasoracle.agentmarket.eth", amount: nil, tx: nil, color: Color(hex: "#22d3ee"))]
        }
    }

    // MARK: - agents

    func select(_ id: String?) {
        if id != selectedID { tab = .task; draft = "" }
        selectedID = id
        if let id { listID = id }
        refreshChat()
    }

    func open(_ t: Tab) {
        tab = t
        if t == .talk, let a = selected, a.chat.isEmpty { greet(a) }
    }

    private func greet(_ a: Agent) {
        let hi = "Hi, I'm \(a.name). Ask me what I'm doing, how far along I am, or tell me to pause."
        a.chat.append((false, hi))
        a.play("wave")
        a.say(hi)
        refreshChat()
    }

    func togglePause(_ id: String? = nil) {
        guard let a = (id.flatMap { stage?.agent(id: $0) }) ?? selected else { return }
        a.setPaused(!a.paused)
    }

    func comeHere() {
        guard let a = selected, let stage else { return }
        let spot = stage.cameraSpot(for: a)
        a.walk(to: [spot.x, a.pos.y, spot.z], stay: 9)
        a.say("On my way.")
    }

    func send(_ text: String? = nil) {
        guard let a = selected, let stage else { return }
        let t = text ?? draft
        draft = ""
        a.converse(t, cameraSpot: stage.cameraSpot(for: a)) { [weak self] in self?.refreshChat() }
    }

    func mic() {
        guard let a = selected, let stage else { return }
        if listening { return }
        listening = true
        stage.listen(to: a) { [weak self] text, done in
            guard let self else { return }
            if self.draft != text { self.draft = text }
            if done {
                self.listening = false
                if !text.isEmpty { self.send(text) }
            }
        }
    }

    func playMove(_ name: String) {
        guard let a = selected else { return }
        if clips[name]?.loop == true && a.hasClip(name) { a.stop(name); return }
        a.play(name)
        if clips[name]?.loop == true {
            Task { @MainActor in
                try? await Task.sleep(nanoseconds: name == "sleep" ? 9_000_000_000 : 6_000_000_000)
                a.stop(name)
            }
        }
    }

    func refreshChat() {
        guard let a = selected else { if !chat.isEmpty { chat = [] }; return }
        let lines = a.chat.suffix(10).enumerated().map { Line(id: $0.offset + a.chat.count, fromYou: $0.element.fromYou, text: $0.element.text) }
        if lines != chat { chat = lines }
    }

    // MARK: - the OS

    func get(_ item: MarketItem) {
        alertItem = item
    }

    func allow(_ item: MarketItem) {
        alertItem = nil
        if !installed.contains(item) { installed.append(item) }
        log(ActivityEvent(kind: .install, title: "Installed \(item.name)", body: "\(item.ens), \(item.fee)", amount: nil, tx: nil, color: item.color))
    }

    func log(_ e: ActivityEvent) {
        activity.insert(e, at: 0)
        if activity.count > 60 { activity.removeLast() }
    }

    /// an agent finished a step of its task: payments and finished tasks go in the log
    func agentStep(_ a: Agent, step: String, finished: Bool) {
        let color = Color(uiColor: a.color)
        if step.localizedCaseInsensitiveContains("pay") {
            let amount = step.range(of: "[0-9.]+ HBAR", options: .regularExpression).map { String(step[$0]) } ?? "0.02 HBAR"
            log(ActivityEvent(kind: .payment, title: "\(a.name) paid \(amount)", body: "x402 on Hedera testnet, to newsreader.agentmarket.eth", amount: "-\(amount)", tx: fakeHederaTx(), color: color))
        }
        if finished {
            log(ActivityEvent(kind: .task, title: "\(a.name) finished", body: a.task.title, amount: nil, tx: nil, color: color))
        }
    }

    func setAgentHeight(_ cm: Double) {
        agentHeightCM = cm
        stage?.setAgentHeight(Float(cm) / 100)
    }

    // MARK: - refresh from the stage

    func refresh(from agents: [Agent], now: Float) {
        if previewing && agents.isEmpty { return }
        previewing = false
        let newRows = agents.map { a in
            Row(id: a.id, name: a.name, code: a.spec.code, ens: a.spec.ens, role: a.spec.role, color: Color(uiColor: a.color), color2: Color(uiColor: UIColor(hex: a.spec.color2)),
                status: a.status, pct: Int((a.progress * 100).rounded()), task: a.phase == .idle ? "Up next: \(a.task.title)" : a.task.title,
                step: a.phase == .working ? a.task.steps[a.stepIndex] : a.status, eta: Self.eta(a), paused: a.paused)
        }
        if newRows != rows { rows = newRows }
        if listID == nil, let first = agents.first { listID = first.id }
        guard let a = selected else {
            if task != nil { task = nil }
            return
        }
        let steps: [Step] = a.task.steps.enumerated().map { i, s in
            let done = a.phase == .done || (a.phase == .working && i < a.stepIndex)
            let cur = a.phase == .working && i == a.stepIndex
            return Step(text: s, state: done ? .done : cur ? (a.paused ? .paused : .current) : .todo)
        }
        let t = TaskView(title: a.phase == .idle ? "Up next: \(a.task.title)" : a.task.title, status: a.status, eta: Self.eta(a),
                         pct: Int((a.progress * 100).rounded()), steps: steps, paused: a.paused)
        if t != task { task = t }
        let th = now < a.thinkingUntil
        if th != thinking { thinking = th }
        refreshChat()
    }

    static func eta(_ a: Agent) -> String {
        switch a.phase {
        case .working:
            // whole steps of 5 s, so the windows aren't redrawn every second for this alone
            if a.eta < 10 { return "A few seconds left" }
            return a.eta < 60 ? "About \(Int((a.eta / 5).rounded()) * 5) s left" : "About \(Int((a.eta / 60).rounded())) min left"
        case .done: return "Finished"
        case .idle: return "Next job soon"
        }
    }
}
