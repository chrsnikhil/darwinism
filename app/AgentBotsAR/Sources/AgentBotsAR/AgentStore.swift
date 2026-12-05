import SwiftUI
import UIKit

/// Everything the windows show: the colony from the engine (ColonyClient), and the room's own
/// state. A value is only published when it actually changed (each change redraws a window).
@MainActor
final class AgentStore: ObservableObject {
    /// an agent's card
    enum Tab: String, CaseIterable { case dna = "DNA", books = "Books", thinking = "Thinking" }
    /// the main window: the colony's four views, then the OS's own
    enum MainTab: String, CaseIterable {
        case agents = "Agents", family = "Family Tree", nursery = "Nursery", laws = "Laws", activity = "Activity", settings = "Settings"

        /// from the laptop's /panel?tab= (the case name or the title, any case)
        static func named(_ s: String) -> MainTab? {
            allCases.first { "\($0)" == s.lowercased() || $0.rawValue.lowercased() == s.lowercased() }
        }
    }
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
    @Published var tab: Tab = .dna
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
    /// the family chart standing in the room (FamilyChart)
    @Published var treeOpen = false { didSet { stage?.windowsChanged() } }
    /// the colony's average lead over just holding, one value a tick (the scoreboard widget)
    @Published var edgeHistory: [Double] = []
    private var lastEdgeTick = -1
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

    // the colony (ColonyClient keeps these up to date)
    /// the last colony read from the engine, or the built-in sample while it has never answered
    @Published private(set) var colony: ColonyState?
    /// the engine answered lately
    @Published private(set) var colonyOnline = false
    /// what's shown is the built-in sample, not a real colony
    @Published private(set) var colonySample = false
    /// why the engine can't be read (empty while it can)
    @Published private(set) var colonyProblem = ""
    @Published var colonyURL = ColonyClient.savedURL
    /// whether an owner token is saved (the engine wants it on approve and deny)
    @Published private(set) var colonyTokenSet = !ColonyClient.savedToken.isEmpty
    /// what the last owner action outside the approval window said (the rogue demo)
    @Published private(set) var ownerNote = ""
    /// the capital request being answered right now, and what went wrong with the last answer
    @Published private(set) var deciding: String?
    @Published private(set) var decisionError: String?
    /// requests answered here that the engine's state hasn't caught up with yet
    private var decided = Set<String>()
    /// for design reviews from the laptop: the sample request, in the approval window
    @Published var sampleApproval: ColonyApproval? { didSet { stage?.windowsChanged() } }
    private(set) var client: ColonyClient?

    weak var stage: BotStage?

    var selected: Agent? { selectedID.flatMap { stage?.agent(id: $0) } }
    /// the selected agent as the colony knows it
    var selectedAgent: ColonyAgent? { selectedID.flatMap { id in colony?.agents.first { $0.name == id } } }
    var selectedName: String { selectedAgent?.name ?? selected?.name ?? "" }
    var selectedENS: String { selectedAgent.map { $0.ens ?? $0.account } ?? selected?.spec.ens ?? "" }
    var selectedCode: String { selectedAgent?.code ?? selected?.spec.code ?? "" }
    var selectedColor: Color { selectedAgent?.tint ?? selected.map { Color(uiColor: $0.color) } ?? .blue }

    /// the living agents that have a character in the room (the colony's cap is 8)
    var livingAgents: [ColonyAgent] {
        Array((colony?.living ?? []).sorted { ($0.born ?? .distantPast) < ($1.born ?? .distantPast) }.prefix(8))
    }

    /// the capital request in the approval window, if any
    var approvalShown: ColonyApproval? {
        if let s = sampleApproval { return s }
        guard colonyOnline, !colonySample else { return nil }
        return colony?.approvals.first { $0.status == "pending" && !decided.contains($0.id) }
    }

    /// the windows drawn from the laptop (design reviews): the sample colony when there's no other
    func preview() {
        if colony == nil, let s = ColonySample.state {
            colonySample = true
            colony = s
            stage?.colonyChanged(sourceChanged: true)
        }
        if selectedID == nil { selectedID = livingAgents.first?.name }
    }

    // MARK: - the colony

    func startColony() {
        guard client == nil else { return }
        let c = ColonyClient(store: self)
        client = c
        c.start()
    }

    func setColonyURL(_ s: String) {
        client?.setURL(s)
    }

    func setColonyToken(_ s: String) {
        client?.setToken(s)
        colonyTokenSet = !ColonyClient.savedToken.isEmpty
        if decisionError?.hasPrefix("Owner token") == true { decisionError = nil }
    }

    /// the demo: this agent tries to cheat (write its own fitness, aim a law at an unlisted
    /// contract) and the chain rejects it; the two `blocked` events come back over the stream
    func rogue(_ agent: String) {
        guard let client else { return }
        ownerNote = "Asking \(agent) to cheat..."
        Task { @MainActor in
            let problem = await client.rogue(agent)
            self.ownerNote = problem ?? "Sent. Watch \(agent)."
        }
    }

    /// Feed: the owner sends an agent enough HBAR to have a child at the next tick
    func feed(_ agent: String) {
        guard let client else { return }
        ownerNote = "Feeding \(agent)..."
        Task { @MainActor in
            guard let r = await client.feed(agent) else {
                self.ownerNote = self.colonyTokenSet ? "The engine could not feed \(agent)" : "Owner token needed: add it in Settings"
                return
            }
            self.ownerNote = r.waitTicks > 0
                ? "Fed \(hbarText(r.hbar)) HBAR. Too young: a child in \(r.waitTicks + 1) ticks."
                : "Fed \(hbarText(r.hbar)) HBAR. A child at the next tick."
        }
    }

    /// a fresh read of the engine
    func colonyLoaded(_ s: ColonyState) {
        let wasSample = colonySample, wasOnline = colonyOnline
        if colonySample { colonySample = false }
        if !colonyOnline { colonyOnline = true }
        if !colonyProblem.isEmpty { colonyProblem = "" }
        guard s != colony || wasSample else {
            // back online with nothing new: a pending request still needs its window
            if !wasOnline { stage?.windowsChanged() }
            return
        }
        colony = s
        let edges = s.living.compactMap(\.edge)
        if !edges.isEmpty, s.tick != lastEdgeTick {
            lastEdgeTick = s.tick
            edgeHistory.append(edges.reduce(0, +) / Double(edges.count))
            if edgeHistory.count > 120 { edgeHistory.removeFirst(edgeHistory.count - 120) }
        }
        decided = decided.filter { id in s.approvals.contains { $0.id == id && $0.status == "pending" } }
        if let id = selectedID, !s.agents.contains(where: { $0.name == id }) { selectedID = nil }
        stage?.colonyChanged(sourceChanged: wasSample)
    }

    /// the engine didn't answer: keep the last real colony (marked offline), or show the sample
    func colonyUnreachable(_ problem: String) {
        if colonyOnline { colonyOnline = false }
        if colonyProblem != problem { colonyProblem = problem }
        if colony == nil, let s = ColonySample.state {
            colonySample = true
            colony = s
            stage?.colonyChanged(sourceChanged: true)
        } else {
            stage?.windowsChanged()
        }
    }

    /// Approve or Deny in the approval window
    func decide(_ ap: ColonyApproval, approve: Bool) {
        if sampleApproval?.id == ap.id { sampleApproval = nil; return }
        guard deciding == nil, let client else { return }
        deciding = ap.id
        decisionError = nil
        Task { @MainActor in
            let result = await client.decide(ap.id, approve: approve)
            self.deciding = nil
            switch result {
            case .done:
                self.decided.insert(ap.id)
                self.log(ActivityEvent(kind: .task, title: approve ? "You approved \(ap.agent)" + (ap.isLaw ? "'s law" : "") : "You denied \(ap.agent)" + (ap.isLaw ? "'s law" : ""),
                                       body: ap.isLaw ? (approve ? "The new law is set on Sepolia" : "Cancelled on Sepolia") : approve ? "\(hbarText(ap.hbarValue)) HBAR from the colony; its stake comes back" : "The colony keeps its \(hbarText(ap.stake)) HBAR stake",
                                       amount: nil, tx: nil, color: self.tint(of: ap.agent)))
            case .gone:
                self.decided.insert(ap.id)
            case .failed(let message):
                self.decisionError = message
            }
            self.stage?.windowsChanged()
        }
    }

    /// one event from the engine's stream; `live` is false for the history it replays on connect
    func colonyEvent(_ e: ColonyEvent, live: Bool) {
        if let a = activity(for: e) { log(a) }
        guard live else { return }
        stage?.colonyEvent(e)
        switch e.kind {
        case "birth", "death", "approval", "trade", "antibody", "sale", "nursery", "law", "fed", "season": client?.refreshSoon()
        default: break
        }
    }

    func tint(of agent: String?) -> Color {
        agent.flatMap { n in colony?.agents.first { $0.name == n }?.tint } ?? Theme.shared.main
    }

    /// an account id to the agent's name (buyers come as accounts)
    private func name(ofAccount id: String?) -> String? {
        guard let id else { return nil }
        return colony?.agents.first { $0.account == id }?.name ?? id
    }

    private func activity(for e: ColonyEvent) -> ActivityEvent? {
        let who = e.agent ?? "The colony"
        let color = tint(of: e.agent)
        let time = e.at ?? Date()
        switch e.kind {
        case "trade":
            guard e.ok != false else {
                return ActivityEvent(kind: .task, title: "\(who)'s trade failed", body: e.error ?? "SaucerSwap turned it down", amount: nil, tx: e.tx, color: color, time: time)
            }
            let amount = e.amount ?? 0, out = e.out ?? 0
            if e.from == "HBAR" {
                return ActivityEvent(kind: .payment, title: "\(who) sold \(hbarText(amount)) HBAR", body: "For \(hbarText(out)) USDC on SaucerSwap",
                                     amount: "-\(hbarText(amount)) HBAR", tx: e.tx, color: color, time: time)
            }
            return ActivityEvent(kind: .payment, title: "\(who) bought \(hbarText(out)) HBAR", body: "With \(hbarText(amount)) USDC on SaucerSwap",
                                 amount: "+\(hbarText(out)) HBAR", tx: e.tx, color: color, time: time)
        case "sale":
            let buyer = e.outsider == true ? "an outsider" : (name(ofAccount: e.buyer) ?? "an agent")
            return ActivityEvent(kind: .payment, title: "\(who) sold its signal", body: "To \(buyer), over x402", amount: e.hbar.map { "+\(hbarText($0)) HBAR" },
                                 tx: e.tx, color: color, time: time)
        case "birth":
            let body = e.parents.isEmpty ? "A founder of the colony" : "Gen \(e.gen ?? 1), child of \(e.parents.joined(separator: " and "))"
            return ActivityEvent(kind: .task, title: "\(who) was born", body: body, amount: nil, tx: nil, color: color, time: time)
        case "death":
            return ActivityEvent(kind: .task, title: "\(who) died", body: (e.cause ?? "starved").capitalized + ", its HBAR went home", amount: nil, tx: nil, color: color, time: time)
        case "antibody":
            return ActivityEvent(kind: .task, title: "\(who) learned a lesson", body: e.text ?? "", amount: nil, tx: nil, color: color, time: time)
        case "blocked":
            return ActivityEvent(kind: .task, title: "Blocked: \(e.what ?? "an action")", body: e.error ?? "Rejected on-chain", amount: nil, tx: e.tx, color: Theme.shared.bad, time: time)
        case "approval":
            switch e.status ?? "pending" {
            case "approved": return ActivityEvent(kind: .task, title: "\(who)'s request was approved", body: "Its stake came back", amount: nil, tx: e.tx, color: color, time: time)
            case "denied": return ActivityEvent(kind: .task, title: "\(who)'s request was denied", body: "The colony keeps the stake", amount: nil, tx: nil, color: color, time: time)
            case "pending":
                return ActivityEvent(kind: .task, title: "\(who) asks for \(hbarText(e.hbarValue ?? 0)) HBAR", body: e.reason ?? "", amount: nil, tx: nil, color: color, time: time)
            default: return nil
            }
        case "season":
            if e.status == "ends" {
                return ActivityEvent(kind: .task, title: e.winner.map { "\($0) won the season" } ?? "A season ended with no winner",
                                     body: e.winner != nil ? "\(pctText(e.edge ?? 0)) over just holding: it has a child" : "Nobody beat just holding by 2%", amount: nil, tx: nil, color: tint(of: e.winner), time: time)
            }
            return ActivityEvent(kind: .task, title: "A new season", body: "Every book reopens at $1,000", amount: nil, tx: nil, color: color, time: time)
        case "fed":
            return ActivityEvent(kind: .task, title: "You fed \(who) \(hbarText(e.hbar ?? 0)) HBAR", body: "Past its birth line: a child at the next tick", amount: nil, tx: e.tx, color: color, time: time)
        case "law":
            // the colony's laws: an agent's proposal held on Sepolia, then set or cancelled
            let change = "\(e.key ?? "a law") \(e.from ?? "?") to \(e.to ?? "?")"
            switch e.status ?? "" {
            case "proposed": return ActivityEvent(kind: .task, title: "\(who) proposes \(change)", body: "Held on Sepolia until you decide", amount: nil, tx: e.tx, color: color, time: time)
            case "set": return ActivityEvent(kind: .task, title: "New law: \(change)", body: e.by ?? "", amount: nil, tx: nil, color: color, time: time)
            case "denied": return ActivityEvent(kind: .task, title: "Law cancelled: \(change)", body: "Cancelled on Sepolia", amount: nil, tx: e.tx, color: color, time: time)
            default: return nil
            }
        default:
            return nil
        }
    }

    // MARK: - agents

    func select(_ id: String?) {
        if id != selectedID { tab = .dna; draft = "" }
        selectedID = id
        if let id { listID = id }
        refreshChat()
    }

    func open(_ t: Tab) {
        tab = t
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

    /// The toy characters' own task state. The colony's windows don't show it, so it's kept out of
    /// the published values (publishing it four times a second redrew every window).
    func refresh(from agents: [Agent], now: Float) {
        if listID == nil, let first = agents.first { listID = first.id }
    }

    private func refreshTasks(from agents: [Agent], now: Float) {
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
