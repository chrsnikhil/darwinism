import ARKit
import Combine
import RealityKit
import SwiftUI
import UIKit

/// The AR side. LiDAR maps the room, the colony lives where you put it (one character for each
/// living agent, see syncCharacters), and the OS stands in the room as real objects (see
/// Windows.swift): the main window on the wall behind the desk, the selected agent's card on the
/// desk beside it, the Vitals and Fitness widgets framed on the wall, and the approval window.
/// Nothing is drawn on the screen itself. You point with your free hand (or the middle of the
/// view) and whatever you point at glows; pinch or tap to press it, or touch a window that's
/// within reach with a fingertip.
@MainActor
final class BotStage: NSObject, ARSessionDelegate, UIGestureRecognizerDelegate {
    let store: AgentStore
    private var arView: ARView?
    /// The stage lives as long as the app. Letting SwiftUI tear it down when the app closes
    /// destroyed RealityKit entities after their scene and crashed (EXC_BAD_ACCESS on close).
    private static var alive: [BotStage] = []
    private let world = AnchorEntity(world: .zero)
    private var particles: Particles?
    private(set) var agents: [Agent] = []
    private var templates: [String: Entity] = [:]
    private var rig: RigFile?
    private var updates: Cancellable?
    private var time: Float = 0
    private var uiT: Float = 0
    private let voice = Voice()
    // a live view for the laptop while debugging (tools/phone_stream.py)
    private let debugStream = DebugStream()
    private var lastClick: (p: CGPoint, t: Float)?
    private var lastTap: (p: CGPoint, t: Float)?
    private var coaching: ARCoachingOverlayView?
    private var config = ARWorldTrackingConfiguration()

    // surfaces
    private var planeViews: [UUID: (anchor: AnchorEntity, model: ModelEntity, kind: ARPlaneAnchor.Classification)] = [:]
    private var latestPlanes: [UUID: ARPlaneAnchor] = [:]
    private var placingAgain = false
    private var groupSpot: SIMD3<Float>?
    private var groupRadius: Float = 0.1
    private var groupYaw: Float = 0
    /// screen points per metre at one metre away (the camera's focal length on this screen)
    private var screenF: Float = 660
    /// what ARKit says about tracking, when it's struggling (nil when it's fine)
    private var trackingProblem: String?
    private var trackingProblemSince: Float = 0
    private var frameInfo = ""
    private var shadowMaterial: UnlitMaterial?

    // the OS's windows, standing in the room
    private var panels: [SpatialPanel] = []
    private var panelByFace: [ObjectIdentifier: SpatialPanel] = [:]
    private var mainPanel: SpatialPanel!
    private var homePanel: SpatialPanel!
    private var controlPanel: SpatialPanel!
    private var alertPanel: SpatialPanel!
    private var cardPanel: SpatialPanel!
    private var portalPanel: SpatialPanel!
    private var portalWorld: PortalWorld?
    private var youtubePanel: SpatialPanel!
    private let youtube = YouTubeWindow()
    // Record My View
    private let recorder = Recorder()
    /// a word in front of you for a moment ("Recording", "Saved to Photos")
    private var toast: (text: String, until: Float)?
    /// while recording: the red pill at the top of your view (point at it to stop)
    private let recPill = Label3D(collides: true)
    private var recordingSince: Float = 0
    private var widgetPanels: [SpatialPanel] = []
    // moving a window: grab its window bar with a pinch, pinch and hold it, or long-press it on
    // the screen. Point at any wall while you move it and it goes onto that wall.
    private struct WindowDrag {
        let panel: SpatialPanel
        /// how far along your pointer it's held while it floats
        var distance: Float
        /// where it was when grabbed, and how far your hand was from the phone then: moving your
        /// hand away pushes it further, bringing it back pulls it closer
        let startDistance: Float
        var handDepthAtStart: Float?
        /// where on the window it was grabbed, from its middle, in window widths
        let grab: SIMD2<Float>
        let viaHand: Bool
        var point: CGPoint
        var mount: SpatialPanel.Mount = .float
        var centre: SIMD3<Float>?
    }
    private var windowDrag: WindowDrag?
    /// Each window you've put somewhere is pinned with an ARAnchor. ARKit keeps refining its map
    /// of the room and moves its anchors with the real surfaces; the window follows its anchor.
    private var pins: [UUID: (panel: SpatialPanel, last: simd_float4x4)] = [:]
    /// widgets you've moved yourself stop following the main window
    private var movedWidgets = Set<ObjectIdentifier>()
    private let snapRim = ModelEntity()
    private var focus: SpatialPanel?
    private var focusUntil: Float = 0

    // the colony's characters: where each one stands, and the dead on their way out
    /// spots in the group (in the characters' own units, times 0.65 x their size): the first
    /// three are the founders' old stations, then a ring around them
    private static let slots: [SIMD3<Float>] = [[-1.05, 0, 0.05], [0, 0, -0.3], [1.05, 0, 0.05], [-0.55, 0, 0.75],
                                                [0.55, 0, 0.75], [-1.6, 0, -0.75], [1.6, 0, -0.75], [0, 0, -1.25]]
    private var slotOf: [String: Int] = [:]
    private var dying: [(agent: Agent, until: Float)] = []
    /// what deaths leave behind and births come out of (LifeFX)
    private var graves: [Gravestone] = []
    private var ghosts: [Ghost] = []
    private var pulses: [RingPulse] = []
    private var pulseMaterial: RealityKit.Material?
    /// the family tree standing beside the colony
    private var familyTree: FamilyTree3D?
    /// the steps of a death or a birth that come a moment later
    private var timeline: [(at: Float, run: () -> Void)] = []
    /// the colony has been in the room since it was placed: anyone new from now on is a birth
    private var populated = false

    // labels in the room: names when you look at an agent, what it says while it talks
    private var nameTags: [String: Label3D] = [:]
    private var bubbles: [String: Label3D] = [:]
    private let hint = Label3D()
    private let ring = ModelEntity()
    private var ringSpot: SIMD3<Float>?
    private var hintT: Float = 0
    private let chevron = Label3D(collides: true)
    private var chevronOn = false
    private var lookingUpSince: Float?

    // pointing: your hand, or the middle of the view
    private let hands = HandTracker()
    private var hand: HandState?
    private struct Aim {
        var panel: SpatialPanel?
        var point: CGPoint?
        var pos: SIMD3<Float>?
        var agent: Agent?
        /// a ball on the family tree (the agent's name)
        var treeNode: String?
        var chevron = false
        var record = false
    }
    private var aimed = Aim()
    private enum PinchTarget { case none, panel(SpatialPanel, SIMD3<Float>?, pressed: Bool), agent(Agent), room, dragging }
    private var pinchTarget: PinchTarget = .none
    private var pinchStart = CGPoint.zero
    private var pinchStartTime: Float = 0
    private var pinchCarrying: Agent?
    private var lastPinch = CGPoint.zero
    /// a carried agent's distance when picked up, and the hand's distance from the phone then
    private var carryStartDistance: Float = 0.6
    private var carryHandDepthAtStart: Float?
    /// where the hand pointed lately: a pinch clicks where you pointed just before your fingers
    /// closed (closing them pulls the point between them)
    private var pointerTrail: [(t: Double, p: CGPoint)] = []
    // a poke: the fingertip jabbing toward what it's over (LiDAR depth at the fingertip)
    private var pokeTrail: [(t: Double, d: Float, p: CGPoint)] = []
    private var pokeCooldown: Double = 0

    // a fingertip touching a window directly
    private var touchPanel: SpatialPanel?
    private var touchPoint: CGPoint?
    private var touchArmed = false

    // touches on the screen
    private var held: Agent?
    private var heldDistance: Float = 1
    private var petTarget: Agent?

    init(store: AgentStore) {
        self.store = store
        super.init()
        Self.alive.append(self)
        store.stage = self
    }

    func start(in view: ARView, container: UIView) {
        arView = view
        view.scene.addAnchor(world)
        particles = Particles(root: world)
        view.renderOptions.formUnion([.disableCameraGrain, .disableGroundingShadows])

        Perf.install()
        // ARKit's camera runs at 60 fps at most on iPhone, and the view redraws once per camera
        // frame, so 60 is the ceiling. Ask for it explicitly (the default can be 30).
        let formats = ARWorldTrackingConfiguration.supportedVideoFormats
        for f in formats {
            diagf("AgentBots: camera format %.0fx%.0f at %d fps", f.imageResolution.width, f.imageResolution.height, f.framesPerSecond)
        }
        let sixty = formats.filter { $0.framesPerSecond >= 60 }
        if let fast = sixty.first(where: { $0.imageResolution.width == 1920 }) ?? sixty.first {
            config.videoFormat = fast
        }
        diagf("AgentBots: using %.0fx%.0f at %d fps, thermal state %d", config.videoFormat.imageResolution.width, config.videoFormat.imageResolution.height,
              config.videoFormat.framesPerSecond, ProcessInfo.processInfo.thermalState.rawValue)
        config.planeDetection = [.horizontal, .vertical]
        config.environmentTexturing = .automatic
        if ARWorldTrackingConfiguration.supportsSceneReconstruction(.meshWithClassification) {
            // LiDAR: a live mesh of the room. Real furniture hides the agents and they stand on it.
            config.sceneReconstruction = .meshWithClassification
            // the mesh is for finding surfaces and walls; hiding things behind it is a setting
            view.environment.sceneUnderstanding.options.insert(.collision)
            if store.occlusion { view.environment.sceneUnderstanding.options.insert(.occlusion) }
        }
        // your hands pass in front of the agents and windows, and the depth lets a fingertip touch them
        var semantics: ARConfiguration.FrameSemantics = []
        // No person occlusion: the phone's hand mask is coarse and flickers, and cut ragged holes
        // in the windows. Only the depth, for touching windows with a fingertip.
        if ARWorldTrackingConfiguration.supportsFrameSemantics(semantics.union(.sceneDepth)) { semantics.insert(.sceneDepth) }
        config.frameSemantics = semantics
        diagf("AgentBots: hands in front of things %d, fingertip depth %d",
              semantics.contains(.personSegmentationWithDepth) ? 1 : 0, semantics.contains(.sceneDepth) ? 1 : 0)
        view.session.delegate = self
        view.session.run(config)

        // the only thing ever drawn over the camera: Apple's "move your phone" coaching, at the start
        let coaching = ARCoachingOverlayView()
        coaching.session = view.session
        coaching.goal = .horizontalPlane
        coaching.activatesAutomatically = true
        coaching.frame = view.bounds
        coaching.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(coaching)
        self.coaching = coaching

        let tap = UITapGestureRecognizer(target: self, action: #selector(tapped(_:)))
        // tap with two fingers anywhere for Home (a press of the Digital Crown)
        let twoFingers = UITapGestureRecognizer(target: self, action: #selector(twoFingerTap(_:)))
        twoFingers.numberOfTouchesRequired = 2
        twoFingers.delegate = self
        view.addGestureRecognizer(twoFingers)
        // tap with three fingers anywhere to start or stop recording what you see
        let threeFingers = UITapGestureRecognizer(target: self, action: #selector(threeFingerTap(_:)))
        threeFingers.numberOfTouchesRequired = 3
        threeFingers.delegate = self
        view.addGestureRecognizer(threeFingers)
        let hold = UILongPressGestureRecognizer(target: self, action: #selector(holding(_:)))
        hold.minimumPressDuration = 0.3
        let pan = UIPanGestureRecognizer(target: self, action: #selector(rubbed(_:)))
        let pinch = UIPinchGestureRecognizer(target: self, action: #selector(pinched(_:)))
        for g in [tap, hold, pan, pinch] as [UIGestureRecognizer] {
            g.delegate = self
            view.addGestureRecognizer(g)
        }
        hands.onUpdate = { [weak self] h in self?.handChanged(h) }
        shadowMaterial = Self.sprite(FaceArt.contactShadow())

        rig = RigFile.load()
        youtube.install(above: view)
        recorder.onChange = { [weak self] on, message in
            guard let self else { return }
            if on && !self.store.recording { self.recordingSince = self.time }
            self.store.recording = on
            self.toast = (message, self.time + 2.2)
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        }
        debugStream.handler = { [weak self] path, query, reply in self?.design(path, query, reply: reply) }
        debugStream.start()
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.debugStream.start() }
        }
        makePanels(in: container)
        makeLabels()
        // the colony engine on the laptop (ColonyClient); the sample colony while it can't be reached
        store.startColony()

        updates = view.scene.subscribe(to: SceneEvents.Update.self) { [weak self] event in
            MainActor.assumeIsolated { self?.tick(Float(event.deltaTime)) }
        }
        Task { await loadCharacters() }
    }

    private static func sprite(_ img: CGImage?) -> UnlitMaterial? {
        guard let img, let tex = try? TextureResource(image: img, options: .init(semantic: .color)) else { return nil }
        var m = UnlitMaterial()
        m.color = .init(tint: .white, texture: .init(tex))
        m.blending = .transparent(opacity: .init(floatLiteral: 1))
        return m
    }

    private var loadProblems: [String] = []
    private var loading = true

    private func loadCharacters() async {
        guard let rig else { store.status = "rig.json is missing from the app"; loading = false; return }
        diagf("AgentBots: loading %d characters", rig.bots.count)
        for bot in rig.bots {
            let url = Bundle.module.url(forResource: bot.id, withExtension: "usdz", subdirectory: "Bots")
                ?? Bundle.module.url(forResource: bot.id, withExtension: "usdz")
            guard let url else {
                loadProblems.append("\(bot.id).usdz isn't in the app")
                diagf("AgentBots: %@.usdz missing from the bundle", bot.id)
                continue
            }
            do {
                templates[bot.id] = try await Entity(contentsOf: url)
                diagf("AgentBots: loaded %@", bot.id)
                // anyone wearing this character joins the others now
                if store.placed && !placingAgain { syncCharacters() }
            } catch {
                loadProblems.append("\(bot.id): \(error.localizedDescription)")
                diagf("AgentBots: couldn't load %@: %@", bot.id, String(describing: error))
            }
        }
        loading = false
        if store.placed && !placingAgain { syncCharacters() }
        if !loadProblems.isEmpty { store.status = "Couldn't load: " + loadProblems.joined(separator: "; ") }
    }

    // MARK: - surfaces

    nonisolated func session(_ session: ARSession, didAdd anchors: [ARAnchor]) {
        let planes = anchors.compactMap { $0 as? ARPlaneAnchor }
        guard !planes.isEmpty else { return }
        Task { @MainActor in
            for p in planes { self.showPlane(p) }
            self.updateScanStatus()
        }
    }

    nonisolated func session(_ session: ARSession, didUpdate anchors: [ARAnchor]) {
        let planes = anchors.compactMap { $0 as? ARPlaneAnchor }
        let moved = anchors.filter { $0.name?.hasPrefix("pin-") == true }.map { ($0.identifier, $0.transform) }
        guard !planes.isEmpty || !moved.isEmpty else { return }
        Task { @MainActor in
            for p in planes { self.showPlane(p) }
            for (id, m) in moved { self.pinMoved(id, to: m) }
        }
    }

    /// pin a window where it is now (replacing its old pin)
    private func pin(_ panel: SpatialPanel) {
        guard let view = arView, panel.hasPlace else { return }
        for (id, p) in pins where p.panel === panel {
            pins[id] = nil
            if let old = view.session.currentFrame?.anchors.first(where: { $0.identifier == id }) { view.session.remove(anchor: old) }
        }
        let t = panel.target
        let m = Transform(scale: .one, rotation: t.rot, translation: t.pos).matrix
        let anchor = ARAnchor(name: "pin-\(panel.name)", transform: m)
        view.session.add(anchor: anchor)
        pins[anchor.identifier] = (panel, m)
    }

    private func pinMoved(_ id: UUID, to m: simd_float4x4) {
        guard let pin = pins[id] else { return }
        pins[id] = (pin.panel, m)
        // a window you're holding goes where you take it
        guard windowDrag?.panel !== pin.panel else { return }
        let delta = m * pin.last.inverse
        // ignore a no-op; anything bigger than a few cm a frame is a relocalisation, still follow it
        let shift = SIMD3<Float>(delta.columns.3.x, delta.columns.3.y, delta.columns.3.z)
        if simd_length(shift) < 0.0005 && abs(delta.columns.0.x - 1) < 1e-5 { return }
        pin.panel.shift(by: delta)
    }

    nonisolated func session(_ session: ARSession, didRemove anchors: [ARAnchor]) {
        let ids = anchors.map(\.identifier)
        Task { @MainActor in
            for id in ids {
                self.planeViews[id]?.anchor.removeFromParent()
                self.planeViews[id] = nil
                self.latestPlanes[id] = nil
            }
        }
    }

    nonisolated func session(_ session: ARSession, didUpdate frame: ARFrame) {
        // ARKit calls this on the main queue
        MainActor.assumeIsolated {
            guard let view = arView else { return }
            guard store.handTracking else {
                if hand != nil { handChanged(nil) }
                return
            }
            if SpatialPanel.frameNo % 15 == 0 {
                let fx = frame.camera.intrinsics[0][0], imageWidth = Float(frame.camera.imageResolution.width)
                if fx > 0, imageWidth > 0, view.bounds.width > 0 { screenF = fx * Float(view.bounds.width) / imageWidth }
                let mapping: String
                switch frame.worldMappingStatus {
                case .notAvailable: mapping = "none"
                case .limited: mapping = "limited"
                case .extending: mapping = "extending"
                case .mapped: mapping = "mapped"
                @unknown default: mapping = "?"
                }
                frameInfo = String(format: "map %@, light %.0f, planes %d, %@", mapping, frame.lightEstimate?.ambientIntensity ?? -1,
                                   planeViews.count, trackingProblem == nil ? "tracking ok" : "tracking limited")
            }
            let orientation = view.window?.windowScene?.interfaceOrientation ?? .landscapeRight
            Perf.measure("arframe") { hands.process(frame, orientation: orientation, viewSize: view.bounds.size) }
        }
    }

    nonisolated func session(_ session: ARSession, cameraDidChangeTrackingState camera: ARCamera) {
        var problem: String?
        var name = "normal"
        switch camera.trackingState {
        case .normal: break
        case .notAvailable:
            name = "not available"
            problem = "Tracking isn't available right now"
        case .limited(let reason):
            switch reason {
            case .insufficientFeatures:
                name = "limited: too little detail"
                problem = "Too dark or too plain to track well. Turn on a light, or point at something with more detail."
            case .excessiveMotion:
                name = "limited: moving too fast"
                problem = "Slow down a little"
            case .relocalizing:
                name = "limited: relocalizing"
                problem = "Finding where you were. Point back at your desk."
            case .initializing:
                name = "limited: starting"
            @unknown default:
                name = "limited"
            }
        }
        Task { @MainActor in
            if self.trackingProblem != problem { self.trackingProblemSince = self.time }
            self.trackingProblem = problem
            diagf("AgentBots: tracking %@", name)
        }
    }

    nonisolated func session(_ session: ARSession, didFailWithError error: Error) {
        let message = error.localizedDescription
        Task { @MainActor in self.store.status = "AR stopped: \(message)" }
    }

    /// floors, tables and seats get a soft tint while you're choosing where the agents go
    private func showPlane(_ plane: ARPlaneAnchor) {
        guard plane.alignment == .horizontal, let view = arView else { return }
        if case .ceiling = plane.classification { return }
        if let v = planeViews[plane.identifier], !store.showSurfaces {
            // hidden: just remember the latest, no mesh rebuilding
            planeViews[plane.identifier] = (v.anchor, v.model, plane.classification)
            latestPlanes[plane.identifier] = plane
            return
        }
        latestPlanes[plane.identifier] = plane
        let tint: UIColor
        switch Surface(plane.classification) {
        case .floor: tint = UIColor(hex: "#57a8f2")
        case .table: tint = UIColor(hex: "#f4a65c")
        case .seat: tint = UIColor(hex: "#5ccf8d")
        case .other: tint = UIColor(white: 1, alpha: 1)
        }
        let mesh = MeshResource.generatePlane(width: plane.planeExtent.width, depth: plane.planeExtent.height, cornerRadius: 0.05)
        var mat = UnlitMaterial(color: tint)
        mat.blending = .transparent(opacity: .init(floatLiteral: 0.1))
        if let v = planeViews[plane.identifier] {
            v.model.model?.mesh = mesh
            v.model.model?.materials = [mat]
            v.model.position = plane.center
            v.model.orientation = simd_quatf(angle: plane.planeExtent.rotationOnYAxis, axis: [0, 1, 0])
            planeViews[plane.identifier] = (v.anchor, v.model, plane.classification)
        } else {
            let anchor = AnchorEntity(anchor: plane)
            let model = ModelEntity(mesh: mesh, materials: [mat])
            model.position = plane.center
            model.orientation = simd_quatf(angle: plane.planeExtent.rotationOnYAxis, axis: [0, 1, 0])
            model.isEnabled = store.showSurfaces
            anchor.addChild(model)
            view.scene.addAnchor(anchor)
            planeViews[plane.identifier] = (anchor, model, plane.classification)
        }
    }

    func setSurfacesVisible(_ on: Bool) {
        for v in planeViews.values { v.model.isEnabled = on }
        if on { for p in latestPlanes.values { showPlane(p) } }
    }

    private func updateScanStatus() {
        guard agents.isEmpty || placingAgain, loadProblems.isEmpty else { return }
        let kinds = planeViews.values.map(\.kind)
        var found: [String] = []
        if kinds.contains(where: { Surface($0) == .table }) { found.append("a table") }
        if kinds.contains(where: { Surface($0) == .floor }) { found.append("the floor") }
        if kinds.contains(where: { Surface($0) == .seat }) { found.append("a seat") }
        let what = found.isEmpty ? "" : "Found \(found.joined(separator: " and ")). "
        store.status = "\(what)Tap to put your colony here"
    }

    /// the height of the real surface under a point (LiDAR mesh first, then mapped planes)
    func surfaceBelow(_ p: SIMD3<Float>) -> Float? {
        guard let view = arView else { return nil }
        let hits = view.scene.raycast(origin: p, direction: [0, -1, 0], length: 4, query: .nearest, mask: .sceneUnderstanding, relativeTo: nil)
        if let h = hits.first { return h.position.y }
        let query = ARRaycastQuery(origin: p, direction: [0, -1, 0], allowing: .estimatedPlane, alignment: .horizontal)
        return view.session.raycast(query).first.map { $0.worldTransform.columns.3.y }
    }

    // MARK: - placing the agents

    func placeAgain() {
        placingAgain = true
        store.select(nil)
        store.mainOpen = false
        store.controlOpen = false
        store.homeOpen = false
        store.showSurfaces = true
        updateScanStatus()
        windowsChanged()
    }

    /// a surface point under a point on the screen that something can stand on: ARKit's plane
    /// estimate first, then the LiDAR mesh (which works in the dark)
    private func standingSpot(at point: CGPoint, in view: ARView) -> SIMD3<Float>? {
        if let r = view.raycast(from: point, allowing: .estimatedPlane, alignment: .horizontal).first {
            let t = r.worldTransform.columns.3
            return SIMD3(t.x, t.y, t.z)
        }
        guard let ray = view.ray(through: point),
              let h = view.scene.raycast(origin: ray.origin, direction: ray.direction, length: 5, query: .nearest, mask: .sceneUnderstanding, relativeTo: nil).first,
              h.normal.y > 0.8 else { return nil }
        return h.position
    }

    private func place(at spot: SIMD3<Float>) {
        guard let view = arView else { return }
        // place whoever loaded; only wait while loading is actually still going
        guard !templates.isEmpty else {
            store.status = loading ? "Still loading the agents..." : "Couldn't load the agents: " + loadProblems.joined(separator: "; ")
            return
        }
        for a in agents { removeAgent(a) }
        dying.removeAll()
        clearLifeFX()
        store.select(nil)

        let size: Float = 0.16 // a 12 cm desk toy wherever you put them; pinch the screen to resize
        let cam = view.cameraTransform.translation
        groupSpot = spot
        groupYaw = atan2(cam.x - spot.x, cam.z - spot.z) // the characters face +Z; turn them toward you
        familyTree?.isOpen = false
        familyTree.map { $0.root.removeFromParent() }
        familyTree = nil
        let turn = simd_quatf(angle: groupYaw, axis: [0, 1, 0])
        let reach = Self.slots.map { simd_length(turn.act($0 * 0.65 * size)) }.max() ?? 0
        groupRadius = reach + 0.06 * size / 0.16
        placingAgain = false
        store.placed = true
        store.status = ""
        store.showSurfaces = false
        populated = false
        syncCharacters()
        store.agentHeightCM = Double((agents.first.map { $0.topY * $0.size } ?? 0.12) * 100).rounded()
        placeMain()
        Perf.phase = "placed"
        store.refresh(from: agents, now: time)
        store.mainOpen = true
        windowsChanged()
    }

    // MARK: - the colony in the room

    /// the engine's colony changed (or the sample replaced it, or it replaced the sample)
    func colonyChanged(sourceChanged: Bool) {
        syncCharacters(sourceChanged: sourceChanged)
        syncTree()
        windowsChanged()
    }

    /// One character for each living agent (the oldest 8). Newcomers grow in (a real birth gets
    /// confetti and its parent cheers); the dead grey out and sink; when the sample colony gives
    /// way to the real one, the sample's characters just puff away.
    private func syncCharacters(sourceChanged: Bool = false) {
        guard store.placed, !placingAgain, groupSpot != nil, !templates.isEmpty else { return }
        let want = store.livingAgents
        let ids = Set(want.map(\.name))
        // the sample gave way to the real colony (or back): everyone is rebuilt, since the same
        // name there can carry other genes, so another colour
        if sourceChanged {
            for a in agents where !a.isDying { vanish(a) }
        }
        for a in agents where !a.isDying && !ids.contains(a.id) {
            let died = store.colony?.agents.contains { $0.name == a.id && !$0.alive } ?? false
            if died && !sourceChanged { kill(a) } else { vanish(a) }
        }
        let births = populated && !sourceChanged
        for c in want where agent(id: c.name) == nil {
            // a newcomer waits for a death in progress to end, so it can be seen to come out of
            // the gravestone (this runs again when the dead one is gone)
            if births && !dying.isEmpty { continue }
            addColonyAgent(c, birth: births)
        }
        if !loading && !agents.isEmpty { populated = true }
        // each one's chest badge: its health, from dying (empty) to a child (full), round its HBAR
        if let s = store.colony {
            for c in want {
                guard let a = agent(id: c.name) else { continue }
                a.badgeRing = Float(c.energyFraction(in: s))
                a.badgeEnergy = Float(c.energy)
            }
        }
    }

    private func freeSlot() -> Int? {
        let used = Set(slotOf.values)
        return Self.slots.indices.first { !used.contains($0) }
    }

    /// a colony agent's character: its species' model, painted in its genome's colour, at a free spot
    private func addColonyAgent(_ c: ColonyAgent, birth: Bool) {
        guard let rig, let spot = groupSpot else { return }
        let tid = Species.template(c.species)
        guard let template = templates[tid], let ch = rig.characters.first(where: { $0.id == tid }),
              let base = rig.bots.first(where: { $0.id == tid }) else { return }
        // a birth comes out of a gravestone when there is one: its own kind's first, the oldest first
        let grave = birth ? graves.filter { !$0.claimed && !$0.gone }
            .min { ($0.shape == base.shape ? 0 : 1, $0.made) < ($1.shape == base.shape ? 0 : 1, $1.made) } : nil
        let used = Set(slotOf.values)
        guard let slot = grave?.slot.flatMap({ used.contains($0) ? nil : $0 }) ?? freeSlot() else { return }
        let size = agents.first { $0.spec.shape == base.shape && !$0.isDying }?.size ?? agents.first?.size ?? 0.16
        let body = UIColor(hex: c.tintHex)
        let station = Self.slots[slot]
        let spec = BotSpec(id: c.name, name: c.name, code: c.code, ens: c.ens ?? c.account, color: c.tintHex,
                           color2: body.mixed(with: .black, 0.55).hexString, shape: base.shape, pitch: base.pitch,
                           role: Species.role(c.species), station: [station.x, station.y, station.z], tasks: Species.tasks(c.species))
        let turn = simd_quatf(angle: groupYaw, axis: [0, 1, 0])
        let model = template.clone(recursive: true)
        var at = grave?.spot ?? spot + turn.act(station * 0.65 * size)
        // stand on what the LiDAR mesh measures there (the same surface that hides them), if it's close by
        if grave == nil, let h = surfaceBelow(at + [0, 0.06, 0]), abs(h - at.y) < 0.04 { at.y = h }
        world.addChild(model)
        let agent = Agent(spec: spec, params: ch.params, model: model, size: size, at: at, facing: groupYaw)
        let painted = agent.tint(body, from: UIColor(hex: base.color), second: UIColor(hex: base.color2))
        diagf("AgentBots: %@ joins as a %@ (%@), %d parts painted", c.name, tid, c.tintHex, painted)
        agent.quiet = true
        agent.spawn = { [weak self] kind, at, vel in self?.particles?.spawn(kind, at: at, vel: vel, size: size) }
        agent.speak = { [weak self] who, text in self?.speak(who, text) }
        agent.surfaceBelow = { [weak self] p in self?.surfaceBelow(p) }
        if let mat = shadowMaterial {
            let s = ModelEntity(mesh: .generatePlane(width: 0.5, depth: 0.5), materials: [mat])
            world.addChild(s)
            agent.shadow = s
        }
        agents.append(agent)
        slotOf[c.name] = slot
        let tag = Label3D()
        let bubble = Label3D()
        world.addChild(tag.entity)
        world.addChild(bubble.entity)
        nameTags[c.name] = tag
        bubbles[c.name] = bubble
        guard birth else {
            agent.appear()
            return
        }
        // a real birth: out of a gravestone if there is one (it shakes, bursts, and the newcomer
        // pops up), a pulse on the floor, confetti, a hop, its badge counting up, and the parent cheers
        let wait: Float = grave == nil ? 0 : Gravestone.burstAfter
        agent.appear(delay: wait, countUp: true)
        if let grave {
            grave.claim(now: time)
            diagf("AgentBots: %@ is reborn where %@ fell", c.name, grave.shape)
        }
        after(wait) { [weak self] in
            guard let self else { return }
            if grave != nil {
                for i in 0..<14 {
                    let k = Float(i) / 14 * 2 * .pi
                    self.particles?.spawn(.puff, at: at + [cos(k) * 0.12 * size, 0.25 * size, sin(k) * 0.12 * size], vel: [cos(k) * 0.6 * size, Float.random(in: 0.3...0.9) * size, sin(k) * 0.6 * size], size: size * 1.6)
                }
            }
            if let mat = self.pulseMaterial {
                let p = RingPulse(material: mat, at: at, from: 0.3 * size, to: 2.6 * size)
                self.world.addChild(p.entity)
                self.pulses.append(p)
            }
            agent.hop(1.5)
            for _ in 0..<28 {
                self.particles?.spawn(.confetti, at: at + [0, 0.1 * size, 0], vel: [Float.random(in: -1...1) * size, Float.random(in: 1.2...2.2) * sqrt(size), Float.random(in: -0.6...0.9) * size], size: size)
            }
            agent.say(grave != nil ? "Reborn! Gen \(c.gen)" : "Hello! Gen \(c.gen)", speak: false)
            if let parent = c.parents.first.flatMap({ self.agent(id: $0) }), !parent.isDying {
                parent.play("celebrate")
                parent.say("A child: \(c.name)", speak: false)
            }
        }
    }

    /// Apoptosis, as a short scene: it shivers while its badge counts down to nothing, topples onto
    /// its back and greys; its ghost floats up as its coins fly home; it sinks into the desk and a
    /// gravestone with its name rises where it fell, for the next newcomer to come out of.
    private func kill(_ a: Agent, cause given: String? = nil) {
        let cause = given ?? store.colony?.agents.first { $0.name == a.id }?.cause ?? "starved"
        let upright = a.model.transform
        let feet = a.model.position(relativeTo: nil)
        let height = a.topY * a.size
        let slot = slotOf[a.id]
        a.die()
        a.say(cause.prefix(1).uppercased() + cause.dropFirst(), speak: false)
        for other in agents where other !== a && !other.isDying { other.mood(.sad, for: 4) }
        dying.append((a, time + Agent.deathLength))
        diagf("AgentBots: %@ dies (%@)", a.id, cause)
        after(1.45) { [weak self] in
            guard let self else { return }
            let ghost = Ghost(of: a.model, upright: upright, height: height)
            self.world.addChild(ghost.entity)
            self.ghosts.append(ghost)
            let mid = feet + [0, height * 0.4, 0]
            for _ in 0..<10 {
                self.particles?.spawn(.coin, at: mid, vel: [Float.random(in: -0.5...0.5) * a.size, Float.random(in: 1.0...1.7) * sqrt(a.size), Float.random(in: -0.5...0.5) * a.size], size: a.size)
            }
        }
        after(2.5) { [weak self] in
            guard let self else { return }
            let stone = Gravestone(name: a.id, cause: cause, shape: a.spec.shape, slot: slot, at: feet, yaw: self.groupYaw, height: height, now: self.time)
            self.world.addChild(stone.entity)
            self.graves.append(stone)
        }
    }

    /// The family tree beside the colony: on your left of it (the card stands on your right), on a
    /// clear patch of desk if there is one; laid out again whenever the colony changes.
    private func syncTree() {
        let want = store.treeOpen && store.placed && !placingAgain
        if want && familyTree == nil, let view = arView, let spot = groupSpot {
            let tree = FamilyTree3D()
            let cam = view.cameraTransform.translation
            var toCam = SIMD3<Float>(cam.x - spot.x, 0, cam.z - spot.z)
            toCam = simd_length(toCam) > 1e-3 ? simd_normalize(toCam) : -flatForward(view)
            let right = SIMD3<Float>(toCam.z, 0, -toCam.x)
            let w: Float = 0.3
            let offsets = [-1, -1.5, 1.9, -2.2].map { (s: Float) in spot + right * (s * (groupRadius + 0.04 + w / 2)) }
            var at = offsets.first { isClear($0, width: w, along: right, back: -toCam, deskY: spot.y) } ?? offsets[0]
            if let y = surfaceBelow(at + [0, 0.15, 0]), abs(y - spot.y) < 0.05 { at.y = y } else { at.y = spot.y }
            tree.root.position = at
            tree.root.orientation = simd_quatf(angle: atan2(toCam.x, toCam.z), axis: [0, 1, 0])
            world.addChild(tree.root)
            familyTree = tree
        }
        guard let tree = familyTree else { return }
        if want, let s = store.colony {
            // the root is the colony's ENS name: any founder's name without its own label
            let ens = s.agents.first { $0.parents.isEmpty && $0.ens?.contains(".") == true }?.ens
            let colony = ens.map { String($0.split(separator: ".", maxSplits: 1).last ?? Substring($0)) } ?? s.name
            tree.sync(s.agents, colony: colony)
        }
        tree.isOpen = want
    }

    private func after(_ seconds: Float, _ run: @escaping () -> Void) {
        if seconds <= 0 { run() } else { timeline.append((time + seconds, run)) }
    }

    /// the timed steps that are due, the ghosts, the gravestones and the floor pulses
    private func updateLifeFX(_ dt: Float) {
        if timeline.contains(where: { time >= $0.at }) {
            let due = timeline.filter { time >= $0.at }.sorted { $0.at < $1.at }
            timeline.removeAll { time >= $0.at }
            for step in due { step.run() }
        }
        ghosts.removeAll { !$0.update(dt) }
        for g in graves { g.update(dt, now: time) }
        graves.removeAll { $0.gone }
        pulses.removeAll { !$0.update(dt) }
    }

    private func clearLifeFX() {
        timeline.removeAll()
        for g in ghosts { g.entity.removeFromParent() }
        for g in graves { g.finish() }
        for p in pulses { p.entity.removeFromParent() }
        ghosts.removeAll()
        graves.removeAll()
        pulses.removeAll()
    }

    /// gone without a death (the sample colony making way): a puff
    private func vanish(_ a: Agent) {
        let at = a.model.position(relativeTo: nil)
        for i in 0..<8 {
            let k = Float(i) / 8 * 2 * .pi
            particles?.spawn(.puff, at: at + [cos(k) * 0.05 * a.size, 0.04, sin(k) * 0.05 * a.size], vel: [cos(k) * 0.3 * a.size, 0.1, sin(k) * 0.3 * a.size], size: a.size)
        }
        removeAgent(a)
    }

    private func removeAgent(_ a: Agent) {
        a.model.removeFromParent()
        a.shadow?.removeFromParent()
        agents.removeAll { $0 === a }
        nameTags.removeValue(forKey: a.id)?.entity.removeFromParent()
        bubbles.removeValue(forKey: a.id)?.entity.removeFromParent()
        slotOf[a.id] = nil
        if held === a { held = nil }
        if pinchCarrying === a { pinchCarrying = nil }
        if petTarget === a { petTarget = nil }
        if aimed.agent === a { aimed.agent = nil }
        if case .agent(let x) = pinchTarget, x === a { pinchTarget = .none }
    }

    /// a live event from the engine, acted out by its agent: a bubble over it, and coins, a
    /// shake of the head or a cheer
    func colonyEvent(_ e: ColonyEvent) {
        guard let name = e.agent, let a = agent(id: name), !a.isDying else { return }
        func short(_ s: String, _ n: Int = 64) -> String { s.count > n ? String(s.prefix(n - 3)) + "..." : s }
        func coins(_ n: Int) {
            let top = a.topWorld()
            for _ in 0..<n {
                particles?.spawn(.coin, at: top, vel: [Float.random(in: -0.3...0.3) * a.size, Float.random(in: 1.0...1.5) * sqrt(a.size), Float.random(in: -0.3...0.3) * a.size], size: a.size)
            }
        }
        switch e.kind {
        case "trade":
            if e.ok == false {
                a.say(short("Trade failed: \(e.error ?? "no fill")"), speak: false)
                a.mood(.sad, for: 2)
                a.play("shrug")
                return
            }
            a.say(e.from == "HBAR" ? "Sold \(hbarText(e.amount ?? 0)) HBAR" : "Bought \(hbarText(e.out ?? 0)) HBAR", speak: false)
            a.play("thumbsUp")
            coins(6)
        case "sale":
            a.say("Sold my signal" + (e.hbar.map { ", +\(hbarText($0)) HBAR" } ?? ""), speak: false)
            coins(3)
        case "fed":
            // the owner's gift: coins rain down onto it, a happy hop
            let top = a.topWorld()
            for _ in 0..<12 {
                particles?.spawn(.coin, at: top + [Float.random(in: -0.6...0.6) * a.size, 0.9 * a.size, Float.random(in: -0.6...0.6) * a.size], vel: [0, -0.2, 0], size: a.size)
            }
            a.say("Fed! +\(hbarText(e.hbar ?? 0)) HBAR", speak: false)
            a.hop(1.3)
            a.play("celebrate")
        case "antibody":
            a.say(short("Lesson: \(e.text ?? "")", 80), speak: false)
            a.play("think")
            a.mood(.sad, for: 1.5)
            for other in agents where other !== a && !other.isDying { other.mood(.surprised, for: 0.8) }
        case "blocked":
            // a red pill: the chain said no
            a.say(short("Blocked: \(e.what ?? "not allowed")", 70), speak: false, alert: true)
            a.play("no")
            a.mood(.oof, for: 1.5)
            let at = a.topWorld()
            for i in 0..<6 {
                let k = Float(i) / 6 * 2 * .pi
                particles?.spawn(.puff, at: at, vel: [cos(k) * 0.4 * a.size, 0.15, sin(k) * 0.4 * a.size], size: a.size)
            }
        case "approval":
            switch e.status ?? "pending" {
            case "approved":
                a.say("Thank you!", speak: false)
                a.play("celebrate")
            case "denied":
                a.say("Fair enough.", speak: false)
                a.mood(.sad, for: 2)
            default:
                a.say("Asking you for \(hbarText(e.hbarValue ?? 0)) HBAR", speak: false)
                a.play("point")
            }
        case "decision":
            guard let act = e.action, act != "hold" else { return }
            a.say("\(act.capitalized) \(Int(((e.size ?? 0) * 100).rounded()))%" + (e.by == "llm" ? ", says the LLM" : ""), speak: false)
            a.play("think")
        default:
            break
        }
    }

    /// Settings: the engine's address or the owner token, typed on the phone's keyboard (the
    /// windows are pictures and can't take text)
    func editColony(token: Bool) {
        guard let root = arView?.window?.rootViewController else { return }
        var top = root
        while let p = top.presentedViewController { top = p }
        let current = token ? ColonyClient.savedToken : store.colonyURL
        let alert = UIAlertController(title: token ? "Owner Token" : "Colony Engine",
                                      message: token ? "OWNER_TOKEN from colony/.env. Approve and Deny send it." : "The engine on your laptop, for example http://192.168.1.10:8790",
                                      preferredStyle: .alert)
        alert.addTextField { f in
            f.text = current
            f.keyboardType = token ? .asciiCapable : .URL
            f.autocapitalizationType = .none
            f.autocorrectionType = .no
            f.spellCheckingType = .no
            f.clearButtonMode = .whileEditing
        }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        alert.addAction(UIAlertAction(title: "Save", style: .default) { [weak self, weak alert] _ in
            let text = alert?.textFields?.first?.text ?? ""
            MainActor.assumeIsolated {
                if token { self?.store.setColonyToken(text) } else { self?.store.setColonyURL(text) }
            }
        })
        top.present(alert, animated: true)
    }

    // MARK: - where the windows go

    private func flatForward(_ view: ARView) -> SIMD3<Float> {
        let m = view.cameraTransform.matrix
        let f = -SIMD3(m.columns.2.x, 0, m.columns.2.z)
        return simd_length(f) > 1e-3 ? simd_normalize(f) : [0, 0, -1]
    }

    /// How wide (metres) a picture `points` wide has to be at distance `d` for one of its points
    /// to show as `k` screen points. visionOS keeps every window the same apparent size whatever
    /// its distance; this does the same once, when a window is placed.
    private func widthFor(_ points: CGFloat, at d: Float, k: Float = 0.75) -> Float {
        Float(points) * k * max(0.2, d) / screenF
    }

    /// The main window opens as visionOS opens one: floating at eye level about 1.6 m away, toward
    /// the agents (never inside a real surface), sized so its text shows at the same size as every
    /// other window's. You move it from there, onto any wall you like.
    private func placeMain() {
        guard let view = arView, let spot = groupSpot else { return }
        let cam = view.cameraTransform.translation
        var dir = SIMD3<Float>(spot.x - cam.x, 0, spot.z - cam.z)
        let flat = simd_length(dir)
        dir = flat > 1e-3 ? dir / flat : flatForward(view)
        var d: Float = 1.6
        if let hit = view.scene.raycast(origin: cam, direction: dir, length: 3, query: .nearest, mask: .sceneUnderstanding, relativeTo: nil).first {
            d = min(d, max(flat + 0.3, simd_distance(cam, hit.position) - 0.15))
        }
        let w = widthFor(PanelSize.main.width, at: d)
        let h = w * mainPanel.aspect
        var p = cam + dir * d
        p.y = max(cam.y - 0.08, spot.y + 0.1 + h / 2)
        mainPanel.place(at: p, facing: -dir, mount: .float, width: w, animated: mainPanel.hasPlace)
        placeWidgets(animated: mainPanel.hasPlace)
        pin(mainPanel)
        for w in widgetPanels where !movedWidgets.contains(ObjectIdentifier(w)) { pin(w) }
        if alertPanel.isOpen { placeAlert() }
    }

    // MARK: - moving windows

    private func startDrag(_ panel: SpatialPanel, at point: CGPoint, hit: SIMD3<Float>, viaHand: Bool) {
        guard let view = arView else { return }
        let l = panel.root.convert(position: hit, from: nil)
        let w = max(0.05, panel.width)
        let distance = simd_distance(view.cameraTransform.translation, hit)
        windowDrag = WindowDrag(panel: panel, distance: distance, startDistance: distance, handDepthAtStart: viaHand ? hand?.indexDepth : nil,
                                grab: SIMD2(l.x / w, l.y / w), viaHand: viaHand, point: point)
        if widgetPanels.contains(where: { $0 === panel }) { movedWidgets.insert(ObjectIdentifier(panel)) }
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        diagf("AgentBots: moving %@", panel.name)
    }

    /// every frame while a window is held: it follows your pointer; over a wall it goes onto the
    /// wall (and the spot lights up); the card and widgets can also stand on a desk or shelf
    private func updateDrag(_ dt: Float, in view: ARView) {
        guard var d = windowDrag else {
            snapRim.isEnabled = false
            return
        }
        if d.viaHand, let h = hand {
            d.point = h.point
            if let now = h.indexDepth {
                if d.handDepthAtStart == nil { d.handDepthAtStart = now }
                if let start = d.handDepthAtStart {
                    let target = pushPull(from: d.startDistance, handMoved: now - start, range: 0.3...5)
                    d.distance += (target - d.distance) * (1 - exp(-8 * dt))
                }
            }
        }
        guard let ray = view.ray(through: d.point) else { return }
        let cam = ray.origin, dir = simd_normalize(ray.direction)
        let panel = d.panel
        let isWidget = widgetPanels.contains { $0 === panel }
        let canStand = isWidget || panel === cardPanel
        var mount: SpatialPanel.Mount = .float
        var at = cam + dir * d.distance
        var normal = SIMD3<Float>(cam.x - at.x, 0, cam.z - at.z)
        normal = simd_length(normal) > 1e-3 ? simd_normalize(normal) : -flatForward(view)
        let tilt: Float = canStand ? 0.14 : 0
        if let hit = view.scene.raycast(origin: cam, direction: dir, length: 6, query: .nearest, mask: .sceneUnderstanding, relativeTo: nil).first {
            // a wall that faces you (within about 55 degrees) and isn't right beside you takes the
            // window, flush; one you'd see edge-on doesn't
            var n = SIMD3<Float>(hit.normal.x, 0, hit.normal.z)
            n = simd_length(n) > 1e-3 ? simd_normalize(n) : -dir
            if simd_dot(n, cam - hit.position) < 0 { n = -n }
            var toYou = SIMD3<Float>(cam.x - hit.position.x, 0, cam.z - hit.position.z)
            let away = simd_length(toYou)
            toYou = away > 1e-3 ? toYou / away : -dir
            if abs(hit.normal.y) < 0.3, away >= 0.8, simd_dot(n, toYou) > 0.57 {
                mount = .wall
                normal = n
                at = hit.position + n * 0.02
            } else if hit.normal.y > 0.8 && canStand {
                mount = .stand
                at = hit.position
            } else if simd_distance(cam, hit.position) - 0.1 < d.distance {
                // never inside a real surface
                at = cam + dir * max(0.25, simd_distance(cam, hit.position) - 0.1)
            }
        }
        let width = isWidget ? panel.width : widthFor(panel.size.width, at: simd_distance(cam, at), k: panel === controlPanel ? 0.85 : 0.75)
        let height = width * panel.aspect
        let yaw = simd_quatf(angle: atan2(normal.x, normal.z), axis: [0, 1, 0])
        var centre: SIMD3<Float>
        if mount == .stand {
            // standing on its bottom edge, leaning back a little
            centre = at + SIMD3<Float>(0, height / 2 * cos(tilt) + 0.003, 0) - normal * (height / 2 * sin(tilt))
        } else {
            // keep the spot you grabbed under your pointer
            centre = at - yaw.act(SIMD3<Float>(d.grab.x * width, d.grab.y * width, 0))
        }
        // follow smoothly, but jump onto a wall as soon as it's chosen
        if let previous = d.centre, mount == d.mount {
            centre = previous + (centre - previous) * (1 - exp(-20 * dt))
        }
        d.centre = centre
        d.mount = mount
        windowDrag = d
        panel.place(at: centre, facing: normal, tilt: mount == .stand ? tilt : 0, mount: mount, width: width)
        if panel === mainPanel {
            placeWidgets(animated: false)
            if alertPanel.isOpen { placeAlert() }
        }
        // the wall it will go on lights up
        snapRim.isEnabled = mount == .wall
        if mount == .wall {
            snapRim.position = centre - normal * 0.012
            snapRim.orientation = yaw
            snapRim.scale = [width * 1.12, height * 1.16, 1]
            snapRim.components.set(OpacityComponent(opacity: 0.55 + 0.25 * sin(time * 6)))
        }
    }

    /// Push and pull, as visionOS does it: the distance scales with how far your hand has moved
    /// toward or away from you since you grabbed (10 cm is nearly twice as far, or half as far),
    /// with a small dead zone so a wobbling hand doesn't make it drift.
    private func pushPull(from start: Float, handMoved: Float, range: ClosedRange<Float>) -> Float {
        let dead: Float = 0.015
        let moved = abs(handMoved) < dead ? 0 : handMoved - (handMoved > 0 ? dead : -dead)
        return min(max(start * exp(moved * 7), range.lowerBound), range.upperBound)
    }

    private func finishDrag() {
        guard let d = windowDrag else { return }
        windowDrag = nil
        snapRim.isEnabled = false
        pin(d.panel)
        if d.panel === mainPanel {
            placeWidgets(animated: true)
            for w in widgetPanels where !movedWidgets.contains(ObjectIdentifier(w)) { pin(w) }
        }
        UIImpactFeedbackGenerator(style: d.mount == .float ? .light : .medium).impactOccurred()
        diagf("AgentBots: put %@ %@", d.panel.name, d.mount == .wall ? "on a wall" : d.mount == .stand ? "on a surface" : "in the air")
    }

    /// The progress widgets keep a real-world size (visionOS: 158 pt = 268 mm at 100%; 75% here),
    /// framed in a 2 x 2 grid beside the main window.
    private func placeWidgets(animated: Bool) {
        guard mainPanel.hasPlace else { return }
        let ww: Float = 0.201, pitch: Float = 0.201 + 0.06
        let (mp, mr) = mainPanel.target
        let facing = mr.act([0, 0, 1])
        let top = mainPanel.height / 2
        for (i, w) in widgetPanels.enumerated() where !movedWidgets.contains(ObjectIdentifier(w)) {
            let col = Float(i % 2), row = Float(i / 2)
            let local = SIMD3<Float>(mainPanel.width / 2 + 0.08 + ww / 2 + col * pitch, top - ww / 2 - row * pitch, 0)
            w.place(at: mp + mr.act(local), facing: facing, mount: mainPanel.mount == .wall ? .wall : .float, width: ww, animated: animated)
        }
    }

    /// the selected agent's card stands on the desk beside the agents, leaning back a little
    private func placeCard() {
        guard let view = arView, let spot = groupSpot else { return }
        let cam = view.cameraTransform.translation
        var toCam = SIMD3<Float>(cam.x - spot.x, 0, cam.z - spot.z)
        toCam = simd_length(toCam) > 1e-3 ? simd_normalize(toCam) : -flatForward(view)
        let right = SIMD3<Float>(toCam.z, 0, -toCam.x) // your right, looking at the agents
        let w = widthFor(PanelSize.card.width, at: simd_distance(cam, spot))
        let h = w * cardPanel.aspect
        // a clear patch of desk: your right, your left, then a little further out on each side
        // (it stood on a laptop before; the LiDAR height across its footprint tells)
        let sides: [Float] = [1, -1, 1.6, -1.6]
        let offsets = sides.map { s in spot + right * (s * (groupRadius + 0.03 + w / 2)) + toCam * 0.03 }
        var base = offsets.first { isClear($0, width: w, along: right, back: -toCam, deskY: spot.y) } ?? offsets[0]
        if let y = surfaceBelow(base + [0, 0.15, 0]), abs(y - spot.y) < 0.05 { base.y = y } else { base.y = spot.y }
        let tilt: Float = 0.14
        let centre = base + SIMD3<Float>(0, h / 2 * cos(tilt) + 0.003, 0) - toCam * (h / 2 * sin(tilt))
        cardPanel.place(at: centre, facing: toCam, tilt: tilt, mount: .stand, width: w)
        pin(cardPanel)
    }

    /// whether the desk is free where the card would stand: the surface across its footprint (and a
    /// little behind, where it leans) is at desk height, with nothing like a laptop or a mug on it
    private func isClear(_ base: SIMD3<Float>, width w: Float, along right: SIMD3<Float>, back: SIMD3<Float>, deskY: Float) -> Bool {
        for across: Float in [-0.5, -0.25, 0, 0.25, 0.5] {
            for behind: Float in [0, 0.06] {
                let p = base + right * (w * across) + back * behind
                guard let y = surfaceBelow(p + [0, 0.45, 0]) else { return false }
                if abs(y - deskY) > 0.025 { return false }
            }
        }
        return true
    }

    /// in front of you, turned to face you, sized for its distance
    private func placeFacingYou(_ panel: SpatialPanel, at p: SIMD3<Float>, k: Float = 0.75) {
        guard let view = arView else { return }
        let cam = view.cameraTransform.translation
        let flat = SIMD3<Float>(cam.x - p.x, 0, cam.z - p.z)
        let pitch = atan2(p.y - cam.y, max(0.05, simd_length(flat)))
        panel.place(at: p, facing: flat, tilt: -pitch, mount: .float, width: widthFor(panel.size.width, at: simd_distance(cam, p), k: k))
    }

    private func spotInFront(_ distance: Float) -> SIMD3<Float> {
        guard let view = arView else { return .zero }
        let m = view.cameraTransform.matrix
        let fwd = -SIMD3<Float>(m.columns.2.x, m.columns.2.y, m.columns.2.z)
        let pitch = clamp(atan2(fwd.y, simd_length(SIMD2(fwd.x, fwd.z))), -0.35, 0.35)
        let dir = flatForward(view) * cos(pitch) + SIMD3<Float>(0, sin(pitch), 0)
        return view.cameraTransform.translation + dir * distance
    }

    private func placeControl() {
        guard let view = arView else { return }
        let cam = view.cameraTransform.translation
        var at = chevronOn ? chevron.entity.position : spotInFront(0.55) + [0, 0.08, 0]
        at += simd_normalize(cam - at) * 0.05 + [0, -0.05, 0]
        placeFacingYou(controlPanel, at: at, k: 0.85)
        chevronOn = false
    }

    /// The install alert sits in front of the main window, centred on its glass and a little
    /// forward, at the window's own scale (visionOS anchors an alert to its window).
    private func placeAlert() {
        guard mainPanel.hasPlace, store.mainOpen else {
            placeFacingYou(alertPanel, at: spotInFront(0.5))
            return
        }
        let (mp, mr) = mainPanel.target
        let perPoint = mainPanel.width / Float(PanelSize.main.width)
        let glass = PanelSize.mainGlass
        let local = SIMD3<Float>(Float(glass.midX - PanelSize.main.width / 2) * perPoint,
                                 Float(PanelSize.main.height / 2 - glass.midY) * perPoint,
                                 0.03 * mainPanel.width)
        alertPanel.place(at: mp + mr.act(local), facing: mr.act([0, 0, 1]), mount: .float, width: Float(PanelSize.alert.width) * perPoint)
    }

    /// the store changed which windows are open
    func windowsChanged() {
        guard mainPanel != nil else { return }
        syncTree()
        if store.mainOpen && !mainPanel.hasPlace { placeMain() }
        if store.homeOpen && !homePanel.isOpen { placeFacingYou(homePanel, at: spotInFront(0.8)) }
        if store.controlOpen && !controlPanel.isOpen { placeControl() }
        let alertWanted = store.alertItem != nil || (store.approvalShown != nil && (store.placed || store.sampleApproval != nil))
        if alertWanted && !alertPanel.isOpen { placeAlert() }
        if store.selectedID != nil && !cardPanel.isOpen { placeCard() }
        if store.portalOpen && !portalPanel.isOpen {
            makePortalWorld()
            placeFacingYou(portalPanel, at: spotInFront(1.3))
            pin(portalPanel)
        }
        portalPanel.isOpen = store.portalOpen
        portalWorld?.setPlaying(store.portalOpen)
        if store.youtubeOpen && !youtubePanel.isOpen {
            youtube.open()
            placeFacingYou(youtubePanel, at: spotInFront(1.1))
            pin(youtubePanel)
        }
        if !store.youtubeOpen && youtubePanel.isOpen { youtube.pause() }
        youtubePanel.isOpen = store.youtubeOpen
        mainPanel.isOpen = store.mainOpen && store.placed
        homePanel.isOpen = store.homeOpen
        controlPanel.isOpen = store.controlOpen
        alertPanel.isOpen = alertWanted
        cardPanel.isOpen = store.selectedID != nil
        for w in widgetPanels { w.isOpen = store.placed && store.widgetsOpen && !placingAgain }
    }

    /// the world behind the portal, built the first time it opens
    private func makePortalWorld() {
        guard portalWorld == nil else { return }
        portalWorld = PortalWorld(in: portalPanel)
        portalWorld?.show(scene: store.portalScene)
        diagf("AgentBots: portal world built")
    }

    func portalSceneChanged() {
        portalWorld?.show(scene: store.portalScene)
    }

    // MARK: - design reviews from the laptop

    /// `/panel?name=main&tab=family` (a PNG of a window's picture, after putting it in that state:
    /// `tab`, `cardTab=dna|books|thinking`, `agent=<name or prefix>`, `approval=1`, `filter`),
    /// `/theme?main=5294ff&border=3` (change the look live), `/panels` (the window names),
    /// `/colony?url=http://...&token=...` (point the app at an engine)
    private func design(_ path: String, _ q: [String: String], reply: @escaping (String, Data) -> Void) {
        switch path {
        case "/theme":
            Theme.shared.apply(q)
            let t = Theme.shared
            reply("text/plain", Data(String(format: "border %.1f shadow %.1f radius %.1f window %.1f\n", t.border, t.shadow, t.radius, t.windowRadius).utf8))
        case "/panels":
            reply("text/plain", Data((panels.map(\.name).joined(separator: "\n") + "\n").utf8))
        case "/colony":
            if let u = q["url"] { store.setColonyURL(u) }
            if let token = q["token"] { store.setColonyToken(token) }
            let state = store.colonyOnline ? "live" : "offline (\(store.colonyProblem))"
            reply("text/plain", Data("colony engine \(store.colonyURL), \(state), owner token \(store.colonyTokenSet ? "set" : "not set")\n".utf8))
        case "/panel":
            store.preview()
            if let tab = q["tab"], let t = AgentStore.MainTab.named(tab) { store.mainTab = t }
            if let tab = q["cardTab"], let t = AgentStore.Tab.allCases.first(where: { $0.rawValue.lowercased() == tab.lowercased() || "\($0)" == tab }) { store.tab = t }
            if let name = q["agent"], let a = store.colony?.agents.first(where: { $0.name == name }) ?? store.colony?.agents.first(where: { $0.name.hasPrefix(name) }) {
                store.selectedID = a.name
                store.listID = a.name
            }
            store.sampleApproval = q["approval"] != nil ? ColonySample.approval : nil
            if let item = q["alert"] { store.alertItem = marketItems.first { $0.id == item } ?? marketItems.first }
            if let f = q["filter"], let i = Int(f) { store.activityFilter = i }
            let name = q["name"] ?? "main"
            guard let panel = panels.first(where: { $0.name == name }) else {
                reply("text/plain", Data("no window called \(name)\n".utf8))
                return
            }
            if let hover = q["hover"] { panel.gaze.hoveredID = hover }
            // give SwiftUI a moment to apply the state, then draw it
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                MainActor.assumeIsolated {
                    let png = panel.snapshotPNG(scale: Double(q["scale"] ?? "") .map { CGFloat($0) } ?? 2) ?? Data()
                    if q["hover"] != nil { panel.gaze.hoveredID = nil }
                    reply("image/png", png)
                }
            }
        case "/tree":
            store.treeOpen = q["open"] != "0"
            reply("text/plain", Data("family tree \(store.treeOpen ? "shown" : "hidden")\n".utf8))
        case "/fx":
            // a test death, and the rebirth out of its gravestone that follows (the engine still has
            // it alive, so it comes straight back): on the screen only, nothing on-chain
            if let n = q["die"], let a = agents.first(where: { !$0.isDying && ($0.id == n || $0.id.hasPrefix(n)) }) {
                kill(a, cause: "a test death")
                reply("text/plain", Data("\(a.id) dies, then is reborn\n".utf8))
            } else {
                reply("text/plain", Data("/fx?die=<name>; alive: \(agents.filter { !$0.isDying }.map(\.id).joined(separator: ", "))\n".utf8))
            }
        default:
            reply("text/plain", Data("Agent Bots: /panel?name=, /panels, /theme?, /colony?url=, /fx?die=, /stream\n".utf8))
        }
    }

    /// Record My View, from Control Center
    func toggleRecording() {
        recorder.toggle()
    }

    private func makePanels(in container: UIView) {
        let store = self.store
        let watch = [store.objectWillChange]
        // no blurred shadows in this look: each window draws its own hard shadow
        let softShadow: CGImage? = nil
        let glow = PanelArt.glow()
        // the neobrutalist slab: the window's edge is solid black, like the border drawn on it
        let faint = UnlitMaterial(color: .black)
        // a light picture frame, as Apple's widget artwork shows
        let frame = UnlitMaterial(color: .black)
        func whole(_ s: CGSize) -> CGRect { CGRect(origin: .zero, size: s) }

        mainPanel = SpatialPanel("main", size: PanelSize.main, interval: 1,
                                 solid: [PanelSize.mainGlass, PanelSize.mainTabs, PanelSize.mainBar],
                                 edge: .init(rect: PanelSize.mainGlass, radius: 44, depth: 0.008, material: faint),
                                 shadowImage: softShadow, glowImage: glow, watching: watch) { MainWindowView(store: store) }
        cardPanel = SpatialPanel("card", size: PanelSize.card, pixelScale: 2.5, interval: 0.5,
                                 edge: .init(rect: whole(PanelSize.card), radius: 36, depth: 0.03, material: faint),
                                 shadowImage: FaceArt.contactShadow(), glowImage: glow, watching: watch) { ColonyCardView(store: store) }
        homePanel = SpatialPanel("home", size: PanelSize.home, interval: 0.5,
                                 shadowImage: nil, glowImage: glow, watching: watch) { HomeWindowView(store: store) }
        controlPanel = SpatialPanel("control", size: PanelSize.control, pixelScale: 2.5, interval: 0.3,
                                    edge: .init(rect: whole(PanelSize.control), radius: 36, depth: 0.02, material: faint),
                                    shadowImage: nil, glowImage: glow, watching: watch) { ControlCenterView(store: store) }
        alertPanel = SpatialPanel("alert", size: PanelSize.alert, pixelScale: 2.5, interval: 0.3,
                                  edge: .init(rect: whole(PanelSize.alert), radius: 36, depth: 0.03, material: faint),
                                  shadowImage: nil, glowImage: glow, watching: watch) { AlertWindowView(store: store) }
        youtubePanel = SpatialPanel("youtube", size: PanelSize.youtube, interval: 2,
                                    solid: [PanelSize.youtubeOpening, PanelSize.youtubeBar],
                                    shadowImage: softShadow, glowImage: glow, watching: watch) { YouTubeFrameView(store: store) }
        portalPanel = SpatialPanel("portal", size: PanelSize.portal, interval: 1,
                                   solid: [PanelSize.portalOpening, PanelSize.portalSwitch, PanelSize.portalBar],
                                   shadowImage: softShadow, glowImage: glow, watching: watch) { PortalFrameView(store: store) }
        widgetPanels = ColonyWidgetView.Kind.allCases.map { kind in
            SpatialPanel("widget-\(kind.rawValue)", size: PanelSize.widget, pixelScale: 2.5, interval: 2,
                         // the frame is a slab about 7.5% of its width wider than the picture on every side
                         edge: .init(rect: whole(PanelSize.widget).insetBy(dx: -13, dy: -13), radius: 31, depth: 0.07, material: frame),
                         shadowImage: softShadow, glowImage: glow, watching: watch) { ColonyWidgetView(store: store, kind: kind) }
        }
        // back to front: the alert is the last word
        panels = [mainPanel] + widgetPanels + [youtubePanel, portalPanel, cardPanel, homePanel, controlPanel, alertPanel]
        for p in panels {
            p.install(in: container)
            world.addChild(p.root)
            panelByFace[ObjectIdentifier(p.face)] = p
        }
    }

    private func makeLabels() {
        // (each character's name tag and bubble are made with it, in addColonyAgent)
        world.addChild(hint.entity)
        world.addChild(chevron.entity)
        world.addChild(recPill.entity)
        chevron.set("off") { ChevronButton(hover: false) }
        if let mat = Self.sprite(PanelArt.ring()) {
            ring.model = ModelComponent(mesh: .generatePlane(width: 0.16, depth: 0.16), materials: [mat])
            pulseMaterial = mat
        }
        ring.isEnabled = false
        world.addChild(ring)
        if let mat = Self.sprite(PanelArt.snapRim()) {
            snapRim.model = ModelComponent(mesh: .generatePlane(width: 1, height: 1), materials: [mat])
        }
        snapRim.isEnabled = false
        world.addChild(snapRim)
    }

    // MARK: - pointing

    /// what your hand points at, or the middle of the view when there's no hand
    private func pointer(in view: ARView) -> CGPoint {
        hand?.point ?? CGPoint(x: view.bounds.midX, y: view.bounds.midY)
    }

    private func owner(of e: Entity) -> Agent? {
        agents.first { a in
            var cur: Entity? = e
            while let c = cur {
                if c === a.model { return true }
                cur = c.parent
            }
            return false
        }
    }

    /// the nearest window, agent or chevron along the line through a point on the screen
    private func aim(_ p: CGPoint, in view: ARView) -> Aim {
        let hits = view.hitTest(p, query: .all, mask: CollisionGroup.all.subtracting(.sceneUnderstanding))
        for h in hits.sorted(by: { $0.distance < $1.distance }) {
            if h.entity === chevron.entity { return Aim(chevron: true) }
            if h.entity === recPill.entity { return Aim(record: true) }
            if let panel = panelByFace[ObjectIdentifier(h.entity)] {
                // the clear space around a window lets the pointer through
                guard panel.isVisible, let pt = panel.point(atWorld: h.position), panel.blocks(pt) else { continue }
                return Aim(panel: panel, point: pt, pos: h.position)
            }
            if familyTree?.isOpen == true, let n = familyTree?.agent(of: h.entity) { return Aim(treeNode: n) }
            if let a = owner(of: h.entity) { return Aim(agent: a) }
        }
        // A desk toy a couple of metres away is only a few pixels tall: take the nearest agent
        // within a finger's width (on screen) of the point, so a pinch doesn't have to be exact.
        let near = agents.compactMap { a -> (Agent, CGFloat)? in
            let mid = a.topWorld() - SIMD3<Float>(0, a.topY * a.size * 0.5, 0)
            guard let s = view.project(mid) else { return nil }
            return (a, hypot(s.x - p.x, s.y - p.y))
        }.min { $0.1 < $1.1 }
        if let (a, d) = near, d < 44 { return Aim(agent: a) }
        return Aim()
    }

    /// a tap on the screen, or a pinch: press what's there
    private func activate(at p: CGPoint, in view: ARView) {
        let a = aim(p, in: view)
        if a.chevron { store.controlOpen = true; return }
        if a.record { toggleRecording(); return }
        if let panel = a.panel, let pt = a.point {
            if panel.gaze.press(at: pt) {
                panel.pressed()
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
            }
            return
        }
        if let n = a.treeNode {
            store.select(n)
            return
        }
        if !placingAgain, let ag = a.agent {
            ag.boop()
            store.select(ag.id)
            return
        }
        tapRoom(at: p, in: view)
    }

    /// a tap on the room itself: a place to put the agents, or put away what's floating
    private func tapRoom(at point: CGPoint, in view: ARView) {
        if agents.isEmpty || placingAgain {
            guard let spot = standingSpot(at: point, in: view) else { return }
            place(at: spot)
            return
        }
        if store.controlOpen || store.homeOpen {
            store.controlOpen = false
            store.homeOpen = false
            return
        }
        store.select(nil)
    }

    private func updateFocus() {
        if alertPanel.isOpen {
            focus = alertPanel
        } else if let p = touchPanel ?? aimed.panel {
            focus = p
            focusUntil = time + 0.6
        } else if time > focusUntil {
            focus = nil
        }
        for p in panels {
            p.dim = focus == nil || p === focus ? 0 : (alertPanel.isOpen ? 1 : 0.55)
        }
    }

    // MARK: - hands

    private func handChanged(_ h: HandState?) {
        guard let view = arView else { return }
        let was = hand?.pinching ?? false
        hand = store.handTracking ? h : nil
        let now = hand?.pinching ?? false
        let t = CACurrentMediaTime()
        if let h = hand, !now {
            pointerTrail.append((t, h.point))
            pointerTrail.removeAll { t - $0.t > 0.4 }
        }
        if hand == nil { pointerTrail.removeAll() }
        if let h = hand, now, !was {
            // where it pointed about a tenth of a second before the pinch
            let before = pointerTrail.last { t - $0.t >= 0.1 }?.p ?? pointerTrail.first?.p ?? h.point
            pinchBegan(at: before, in: view)
        }
        else if let h = hand, now, was { pinchMoved(to: h.point, in: view) }
        else if was && !now { pinchEnded(in: view) }
        fingertip(hand, in: view)
        poke(hand, in: view)
    }

    /// Point with your index finger and jab it a few centimetres toward a button to press it.
    /// The fingertip moving away from the camera, about 2.5 cm or more within a third of a
    /// second, without sliding sideways. It presses where the finger was when the jab began.
    private func poke(_ h: HandState?, in view: ARView) {
        let t = CACurrentMediaTime()
        // only a fingertip within arm's reach (a far reading is the room behind a thin finger)
        guard let h, !h.pinching, let d = h.indexDepth, d > 0.12, d < 0.8 else {
            pokeTrail.removeAll()
            return
        }
        pokeTrail.append((t, d, h.point))
        pokeTrail.removeAll { t - $0.t > 0.35 }
        guard t > pokeCooldown, pokeTrail.count >= 3, let start = pokeTrail.min(by: { $0.d < $1.d }) else { return }
        let push = d - start.d
        // more than 15 cm in a blink is the depth reading jumping, not a finger
        guard push > 0.025, push < 0.15, t - start.t > 0.05, hypot(h.point.x - start.p.x, h.point.y - start.p.y) < 50 else { return }
        pokeCooldown = t + 0.6
        pokeTrail.removeAll()
        lastClick = (start.p, time)
        diagf("AgentBots: poke %.1f cm at (%.0f, %.0f)", push * 100, start.p.x, start.p.y)
        let a = aim(start.p, in: view)
        if a.chevron {
            store.controlOpen = true
        } else if a.record {
            toggleRecording()
        } else if let panel = a.panel, let pt = a.point {
            guard panel.gaze.press(at: pt) else { return }
            panel.pressed()
        } else if let n = a.treeNode {
            store.select(n)
        } else if !placingAgain, let ag = a.agent {
            ag.boop()
            store.select(ag.id)
        } else if agents.isEmpty || placingAgain {
            tapRoom(at: start.p, in: view)
            return
        } else {
            return
        }
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    private func pinchBegan(at p: CGPoint, in view: ARView) {
        lastPinch = p
        pinchStart = p
        pinchStartTime = time
        pinchCarrying = nil
        lastClick = (p, time)
        let a = aim(p, in: view)
        if a.chevron {
            store.controlOpen = true
            pinchTarget = .none
        } else if a.record {
            toggleRecording()
            pinchTarget = .none
        } else if let panel = a.panel, let pt = a.point {
            if panel.gaze.buttonID(at: pt)?.hasSuffix("-grab") == true, let at = a.pos {
                startDrag(panel, at: p, hit: at, viaHand: true)
                pinchTarget = .dragging
            } else {
                let pressed = panel.gaze.press(at: pt)
                if pressed { panel.pressed() }
                pinchTarget = .panel(panel, a.pos, pressed: pressed)
            }
        } else if let n = a.treeNode {
            store.select(n)
            pinchTarget = .none
        } else if !placingAgain, let ag = a.agent {
            pinchTarget = .agent(ag)
        } else {
            pinchTarget = .room
        }
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    private func pinchMoved(to p: CGPoint, in view: ARView) {
        lastPinch = p
        // a pinch held on a window (not on a button) picks the window up
        if case .panel(let panel, let grabbedAt, let pressed) = pinchTarget, !pressed, let at = grabbedAt, time - pinchStartTime > 0.35 {
            startDrag(panel, at: pinchStart, hit: at, viaHand: true)
            pinchTarget = .dragging
            return
        }
        guard case .agent(let a) = pinchTarget else { return }
        // pinch and move (or pinch and hold) picks it up
        if pinchCarrying == nil && (hypot(p.x - pinchStart.x, p.y - pinchStart.y) > 18 || time - pinchStartTime > 0.45) {
            pinchCarrying = a
            heldDistance = min(1.2, simd_distance(view.cameraTransform.translation, a.topWorld()))
            carryStartDistance = heldDistance
            carryHandDepthAtStart = hand?.indexDepth
            a.pickUp()
            for other in agents where other !== a { other.mood(.surprised, for: 0.6) }
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        }
        if let c = pinchCarrying { carryInHand(c, to: p, in: view) }
    }

    /// carried by a pinch: it stays at the distance you picked it up from and follows your hand
    /// sideways and up and down (as dragging works on visionOS), never sinking into the surface
    /// under it. (A raycast from the hand would hit the hand itself or the floor far behind it.)
    private func carryInHand(_ a: Agent, to point: CGPoint, in view: ARView) {
        guard let ray = view.ray(through: point) else { return }
        // move your hand away to carry it further, back to bring it closer
        if let now = hand?.indexDepth {
            if carryHandDepthAtStart == nil { carryHandDepthAtStart = now }
            if let start = carryHandDepthAtStart {
                let target = pushPull(from: carryStartDistance, handMoved: now - start, range: 0.2...3)
                heldDistance += (target - heldDistance) * 0.25
            }
        }
        var target = ray.origin + simd_normalize(ray.direction) * heldDistance
        if let floor = surfaceBelow(target + [0, 0.2, 0]) {
            target.y = max(target.y, floor + a.topY * a.size + 0.03)
        }
        a.grabTarget = target
    }

    private func pinchEnded(in view: ARView) {
        switch pinchTarget {
        case .agent(let a):
            if let c = pinchCarrying { c.drop(maxThrow: 1.0) } else { a.boop(); store.select(a.id) }
        case .room:
            tapRoom(at: lastPinch, in: view)
        case .dragging:
            finishDrag()
        default:
            break
        }
        pinchTarget = .none
        pinchCarrying = nil
    }

    /// a fingertip near a window within reach: a soft light grows under it, and touching presses
    private func fingertip(_ h: HandState?, in view: ARView) {
        var best: (panel: SpatialPanel, z: Float, point: CGPoint, tip: SIMD3<Float>)?
        if let h, !h.pinching, let d = h.indexDepth, let ray = view.ray(through: h.index) {
            let m = view.cameraTransform.matrix
            let fwd = simd_normalize(-SIMD3<Float>(m.columns.2.x, m.columns.2.y, m.columns.2.z))
            let dir = simd_normalize(ray.direction)
            let tip = ray.origin + dir * (d / max(0.3, simd_dot(dir, fwd)))
            // only windows within arm's reach
            if simd_distance(tip, ray.origin) < 0.8 {
                for p in panels where p.isVisible {
                    let (z, inside) = p.depth(ofWorld: tip)
                    guard inside, z > -0.008, z < 0.1, let pt = p.point(atWorld: tip), p.blocks(pt) else { continue }
                    if best == nil || z < best!.z { best = (p, z, pt, tip) }
                }
            }
        }
        for p in panels where p !== best?.panel { p.showGlow(atWorld: nil, strength: 0) }
        guard let b = best else {
            touchPanel = nil
            touchPoint = nil
            touchArmed = false
            return
        }
        if touchPanel !== b.panel { touchArmed = false }
        touchPanel = b.panel
        touchPoint = b.point
        b.panel.showGlow(atWorld: b.tip, strength: clamp(1 - b.z / 0.1, 0, 1))
        // a touch is a fingertip coming in from a few centimetres out, not one that was already there
        if b.z > 0.03 {
            touchArmed = true
        } else if b.z < 0.012 && touchArmed {
            touchArmed = false
            if b.panel.gaze.press(at: b.point) {
                b.panel.pressed()
                UIImpactFeedbackGenerator(style: .rigid).impactOccurred()
            }
            diagf("AgentBots: fingertip touched %@ at (%.0f, %.0f)", b.panel.name, b.point.x, b.point.y)
        }
    }

    // MARK: - touches on the screen

    nonisolated func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
        false
    }

    @objc private func threeFingerTap(_ g: UITapGestureRecognizer) {
        toggleRecording()
    }

    @objc private func twoFingerTap(_ g: UITapGestureRecognizer) {
        guard store.placed, !placingAgain else { return }
        store.controlOpen = false
        store.homeOpen.toggle()
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    @objc private func tapped(_ g: UITapGestureRecognizer) {
        guard let view = arView else { return }
        lastTap = (g.location(in: view), time)
        activate(at: g.location(in: view), in: view)
    }

    /// carry a picked-up agent just above whatever real surface is under the pointer
    private func carry(_ a: Agent, to point: CGPoint, in view: ARView) {
        guard let ray = view.ray(through: point) else { return }
        if let r = view.raycast(from: point, allowing: .estimatedPlane, alignment: .horizontal).first {
            let p = r.worldTransform.columns.3
            a.grabTarget = SIMD3(p.x, p.y, p.z) + [0, a.topY * a.size + 0.06, 0]
            heldDistance = simd_distance(ray.origin, a.grabTarget)
        } else {
            a.grabTarget = ray.origin + ray.direction * heldDistance
        }
    }

    @objc private func holding(_ g: UILongPressGestureRecognizer) {
        guard let view = arView else { return }
        let point = g.location(in: view)
        switch g.state {
        case .began:
            let aimed = aim(point, in: view)
            if let panel = aimed.panel, let at = aimed.pos {
                startDrag(panel, at: point, hit: at, viaHand: false)
                return
            }
            guard let a = aimed.agent else { return }
            held = a
            heldDistance = simd_distance(view.cameraTransform.translation, a.topWorld())
            a.pickUp()
            for other in agents where other !== a { other.mood(.surprised, for: 0.6) }
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        case .changed:
            if windowDrag != nil, windowDrag?.viaHand == false { windowDrag?.point = point; return }
            guard let a = held else { return }
            carry(a, to: point, in: view)
        case .ended, .cancelled, .failed:
            if windowDrag?.viaHand == false { finishDrag() }
            held?.drop()
            held = nil
        default:
            break
        }
    }

    @objc private func rubbed(_ g: UIPanGestureRecognizer) {
        guard let view = arView else { return }
        let point = g.location(in: view)
        switch g.state {
        case .began:
            // only a rub on the upper half of an agent counts as petting
            guard let a = aim(point, in: view).agent, let face = view.project(a.faceWorld()), point.y < face.y + 30 else { petTarget = nil; return }
            petTarget = a
        case .changed:
            guard let a = petTarget else { return }
            let v = g.translation(in: view)
            a.petMeter += Float(min(70, hypot(v.x, v.y)))
            g.setTranslation(.zero, in: view)
        default:
            petTarget = nil
        }
    }

    private var pinchBase: [Float] = []

    /// pinch the screen to resize all the agents together
    @objc private func pinched(_ g: UIPinchGestureRecognizer) {
        switch g.state {
        case .began:
            pinchBase = agents.map(\.size)
        case .changed:
            for (a, base) in zip(agents, pinchBase) { a.size = min(max(base * Float(g.scale), 0.08), 1.0) }
        case .ended:
            if let a = agents.first { store.agentHeightCM = Double(a.topY * a.size * 100).rounded() }
        default:
            break
        }
    }

    /// set every agent's height in metres (from Settings and Control Center)
    func setAgentHeight(_ h: Float) {
        for a in agents { a.size = min(max(h / a.topY, 0.08), 1.0) }
    }

    /// hide the agents behind real objects (the LiDAR mesh), or always draw them on top
    func setOcclusion(_ on: Bool) {
        guard let view = arView else { return }
        if on { view.environment.sceneUnderstanding.options.insert(.occlusion) }
        else { view.environment.sceneUnderstanding.options.remove(.occlusion) }
    }

    // MARK: - talking

    private func speak(_ agent: Agent, _ text: String) {
        voice.say(text, pitch: agent.spec.pitch, onWord: { [weak agent] in agent?.wordSpoken() }, onEnd: { [weak agent] in agent?.doneSpeaking() })
    }

    /// for "come here": a spot toward you on the agent's own surface, short of where you are
    /// (it stops at the edge of the desk by itself)
    func cameraSpot(for agent: Agent) -> SIMD3<Float> {
        guard let view = arView else { return agent.pos }
        let cam = view.cameraTransform.translation
        var d = SIMD3<Float>(cam.x - agent.pos.x, 0, cam.z - agent.pos.z)
        let dist = simd_length(d)
        guard dist > 1e-3 else { return agent.pos }
        d /= dist
        return agent.pos + d * max(0, min(dist - 0.25, 0.6))
    }

    func listen(to agent: Agent, onText: @escaping (String, Bool) -> Void) {
        agent.listening = true
        agent.play("listen")
        voice.listen { [weak agent] text, done in
            onText(text, done)
            if done {
                agent?.listening = false
                agent?.stop("listen")
            }
        }
    }

    func agent(id: String) -> Agent? { agents.first { $0.id == id } }

    // MARK: - every frame

    private func tick(_ rawDt: Float) {
        guard let view = arView else { return }
        Perf.frame()
        Perf.measure("tick") { tickBody(rawDt, in: view) }
        debugStream.tick(view) { debugMarks(view) }
    }

    /// the notes drawn on the debug stream's frames
    private func debugMarks(_ view: ARView) -> DebugMarks {
        var m = DebugMarks()
        m.viewSize = view.bounds.size
        m.thumb = hand?.thumb
        m.index = hand?.index
        m.pointer = hand?.point
        m.pinching = hand?.pinching ?? false
        if let c = lastClick, time - c.t < 1.2 { m.click = c.p }
        if let t = lastTap, time - t.t < 1.0 { m.touch = t.p }
        var aimText = "nothing"
        if aimed.chevron { aimText = "chevron" }
        else if let p = aimed.panel, let pt = aimed.point { aimText = String(format: "%@ button %@ at (%.0f, %.0f)", p.name, p.gaze.hoveredID ?? "-", pt.x, pt.y) }
        else if let a = aimed.agent { aimText = "agent \(a.id)" }
        var handText = "none"
        if let h = hand {
            handText = (h.pinching ? "PINCH" : "open") + (h.indexDepth.map { String(format: ", fingertip %.2f m", $0) } ?? "")
        }
        var lines = [
            String(format: "t %.1f  %@", time, Perf.summary),
            frameInfo,
            "hand: \(handText)",
            "aim: \(aimText)",
        ]
        if let tp = touchPanel, let pt = touchPoint { lines.append(String(format: "fingertip on %@ at (%.0f, %.0f)", tp.name, pt.x, pt.y)) }
        if let c = pinchCarrying ?? held {
            let cam = view.cameraTransform.translation
            lines.append(String(format: "carrying %@ %.2f m away, target %.2f m away", c.id, simd_distance(cam, c.topWorld()), simd_distance(cam, c.grabTarget)))
        }
        m.lines = lines
        return m
    }

    private func tickBody(_ rawDt: Float, in view: ARView) {
        let dt = min(rawDt, 1 / 30)
        time += dt
        SpatialPanel.frameNo += 1
        let frame = StageFrame(dt: dt, t: time, camera: view.cameraTransform.translation, selectedID: store.selectedID)
        Perf.measure("agents") {
            for a in agents { a.update(frame, others: agents) }
            particles?.update(dt)
            updateLifeFX(dt)
            familyTree?.update(dt: dt) { [unowned self] p in self.labelScale(at: p) }
        }
        if dying.contains(where: { time >= $0.until }) {
            let gone = dying.filter { time >= $0.until }.map { $0.agent }
            dying.removeAll { time >= $0.until }
            for a in gone { removeAgent(a) }
            // a spot came free: anyone waiting for one joins now
            syncCharacters()
        }

        // whatever you point at glows; a fingertip on a window wins over the pointer
        Perf.measure("aim") {
            aimed = aim(pointer(in: view), in: view)
            familyTree?.hover(aimed.treeNode)
        }
        Perf.measure("panels") {
            let cam = view.cameraTransform.translation
            for p in panels {
                p.hover(p === touchPanel ? touchPoint : (p === aimed.panel ? aimed.point : nil))
                // the dot only for your hand (looking with the middle of the view needs none)
                let dotAt = hand != nil && touchPanel == nil && p === aimed.panel ? aimed.pos : nil
                p.showDot(atWorld: dotAt, radius: 0.0045 * simd_distance(cam, dotAt ?? cam))
            }
            updateFocus()
            for p in panels { p.update(dt: dt) }
        }
        // at most one window redrawn per frame, the most urgent first
        let now = CACurrentMediaTime()
        if let next = panels.compactMap({ p in p.renderPriority(now: now).map { (p, $0) } }).max(by: { $0.1 < $1.1 }) {
            Perf.measure("capture") { next.0.render(now: now) }
        }

        Perf.measure("labels") {
            updateLabels(dt)
            updateHint(dt, in: view)
            updateChevron(dt, in: view)
            updateRecordingPill(dt, in: view)
        }

        updateDrag(dt, in: view)
        if portalPanel.isVisible { portalWorld?.update(dt) }
        // the YouTube page stays bent onto its window's opening
        let o = PanelSize.youtubeOpening
        let corners = youtubePanel.opacity > 0.05 ? [CGPoint(x: o.minX, y: o.minY), CGPoint(x: o.maxX, y: o.minY), CGPoint(x: o.maxX, y: o.maxY), CGPoint(x: o.minX, y: o.maxY)].map { youtubePanel.worldPoint(ofPicturePoint: $0) } : nil
        youtube.follow(corners: corners, opacity: youtubePanel.opacity, in: view)
        uiT -= dt
        if uiT <= 0 {
            uiT = 0.25
            Perf.measure("refresh") { store.refresh(from: agents, now: time) }
        }
    }

    /// metres per point for text in the room at a spot, so a point shows as `k` screen points
    private func labelScale(at p: SIMD3<Float>, k: Float = 0.85) -> Float {
        guard let view = arView else { return 0.0006 }
        return k * max(0.15, simd_distance(view.cameraTransform.translation, p)) / screenF
    }

    private func updateLabels(_ dt: Float) {
        for a in agents {
            guard let tag = nameTags[a.id], let bubble = bubbles[a.id] else { continue }
            // the name only while you look at it
            let looking = aimed.agent === a && pinchCarrying == nil && held == nil
            tag.visible = looking
            if looking {
                let energy = store.colony?.agents.first { $0.name == a.id }?.energy
                let detail = energy.map { "\(hbarText($0)) HBAR" } ?? ""
                tag.set("\(a.name)|\(detail)") { NameTag(name: a.name, detail: detail, color: Color(uiColor: a.color)) }
            }
            // what it says, only while it's saying it (a blocked action as a red pill)
            let talking = time < a.bubbleUntil && !a.bubble.isEmpty
            bubble.visible = talking
            if talking {
                let text = a.bubble, alert = a.bubbleAlert
                bubble.set((alert ? "alert|" : "say|") + text, width: 260) {
                    if alert { AlertPill(text: text) } else { SpeechBubble(text: text) }
                }
            }
            let top = a.topWorld()
            var y = top.y + 0.012
            tag.entity.position = [top.x, y + tag.height / 2, top.z]
            if looking { y += tag.height + 0.006 }
            bubble.entity.position = [top.x, y + bubble.height / 2, top.z]
            tag.update(dt: dt, metresPerPoint: labelScale(at: top))
            bubble.update(dt: dt, metresPerPoint: labelScale(at: top))
        }
    }

    /// before the agents are placed: a ring on the surface you're pointing at, and what to do
    private func updateHint(_ dt: Float, in view: ARView) {
        let placing = !store.placed || placingAgain
        let coachingUp = coaching?.isActive ?? false
        hintT -= dt
        if placing && hintT <= 0 {
            hintT = 1 / 15
            ringSpot = standingSpot(at: pointer(in: view), in: view)
        }
        let showRing = placing && !coachingUp && ringSpot != nil
        ring.isEnabled = showRing
        if showRing, let s = ringSpot {
            ring.position = s + [0, 0.003, 0]
            let pulse = 1 + 0.06 * sin(time * 4)
            ring.scale = [pulse, 1, pulse]
        }
        let text = store.status.isEmpty ? "Tap to put your agents here" : store.status
        let problem = !loadProblems.isEmpty || store.status.hasPrefix("AR stopped")
        // tracking trouble that lasts more than a couple of seconds gets said, wherever you are
        let tracking = trackingProblem.flatMap { time - trackingProblemSince > 2 ? $0 : nil }
        let note = toast.flatMap { time < $0.until ? $0.text : nil }
        hint.visible = note != nil || (placing && !coachingUp && (ringSpot != nil || problem)) || (tracking != nil && !coachingUp)
        if hint.visible {
            let say = note ?? tracking ?? text
            hint.set(say, width: 380) { HintPill(text: say) }
            hint.entity.position = note == nil && tracking == nil ? (ringSpot.map { $0 + [0, 0.09, 0] } ?? spotInFront(0.7)) : spotInFront(0.6) + [0, 0.12, 0]
        }
        hint.update(dt: dt, metresPerPoint: labelScale(at: hint.entity.position))
    }

    /// while recording, a red pill rides at the top left of your view with the time; point at it to stop
    private func updateRecordingPill(_ dt: Float, in view: ARView) {
        recPill.visible = store.recording
        if store.recording {
            let seconds = Int(time - recordingSince)
            let lit = aimed.record
            recPill.set("\(seconds)|\(lit)") { RecordingPill(seconds: seconds, hover: lit) }
            let m = view.cameraTransform.matrix
            let fwd = simd_normalize(-SIMD3<Float>(m.columns.2.x, m.columns.2.y, m.columns.2.z))
            let up = simd_normalize(SIMD3<Float>(m.columns.1.x, m.columns.1.y, m.columns.1.z))
            let right = simd_normalize(SIMD3<Float>(m.columns.0.x, m.columns.0.y, m.columns.0.z))
            let d: Float = 0.5
            recPill.entity.position = view.cameraTransform.translation + fwd * d + up * (d * 0.17) - right * (d * 0.42)
        }
        recPill.update(dt: dt, metresPerPoint: labelScale(at: recPill.entity.position))
    }

    /// look up and a chevron appears: pinch or tap it for Control Center
    private func updateChevron(_ dt: Float, in view: ARView) {
        let m = view.cameraTransform.matrix
        let fwd = simd_normalize(-SIMD3<Float>(m.columns.2.x, m.columns.2.y, m.columns.2.z))
        let cam = view.cameraTransform.translation
        // a deliberate look up (about 30 degrees, held for a moment), never while moving a window
        if store.placed && !store.controlOpen && !placingAgain && windowDrag == nil && pinchCarrying == nil {
            if fwd.y > 0.5 { lookingUpSince = lookingUpSince ?? time } else { lookingUpSince = nil }
            if !chevronOn, let since = lookingUpSince, time - since > 0.4 {
                chevronOn = true
                chevron.entity.position = cam + fwd * 0.5
            } else if chevronOn && (fwd.y < 0.25 || simd_distance(cam, chevron.entity.position) > 1.2) {
                chevronOn = false
            }
        } else {
            chevronOn = false
            lookingUpSince = nil
        }
        chevron.visible = chevronOn
        let lit = aimed.chevron
        chevron.set(lit ? "on" : "off") { ChevronButton(hover: lit) }
        chevron.update(dt: dt, metresPerPoint: labelScale(at: chevron.entity.position))
    }
}

/// ARKit's plane classification carries associated values, so it can't be compared directly
enum Surface {
    case floor, table, seat, other

    init(_ c: ARPlaneAnchor.Classification) {
        switch c {
        case .floor: self = .floor
        case .table: self = .table
        case .seat: self = .seat
        default: self = .other
        }
    }
}

// MARK: - particles: hearts, confetti, coins, z's and dust

@MainActor
final class Particles {
    private struct Item { let e: Entity; var vel: SIMD3<Float>; let life: Float; var age: Float; let kind: ParticleKind; let size: Float; var spin: SIMD3<Float> }
    private var items: [Item] = []
    private let root: Entity
    private var heart: UnlitMaterial?
    private var zzz: UnlitMaterial?
    private let colors: [UIColor] = [UIColor(hex: "#57a8f2"), .white, UIColor(hex: "#ff6b9a"), UIColor(hex: "#ffd23f"), UIColor(hex: "#7c6cf0")]

    init(root: Entity) {
        self.root = root
        heart = Self.sprite(FaceArt.heart())
        zzz = Self.sprite(FaceArt.zzz())
    }

    private static func sprite(_ img: CGImage?) -> UnlitMaterial? {
        guard let img, let tex = try? TextureResource.generate(from: img, options: .init(semantic: .color)) else { return nil }
        var m = UnlitMaterial()
        m.color = .init(tint: .white, texture: .init(tex))
        m.blending = .transparent(opacity: .init(floatLiteral: 1))
        return m
    }

    func spawn(_ kind: ParticleKind, at p: SIMD3<Float>, vel: SIMD3<Float>, size s: Float) {
        let e: Entity
        var life: Float = 1.3
        switch kind {
        case .heart, .zzz:
            guard let mat = kind == .heart ? heart : zzz else { return }
            let m = ModelEntity(mesh: .generatePlane(width: 0.08 * s, height: 0.08 * s), materials: [mat])
            m.components.set(BillboardComponent())
            e = m
            life = kind == .zzz ? 2.2 : 1.3
        case .confetti:
            e = ModelEntity(mesh: .generateBox(size: [0.018 * s, 0.03 * s, 0.002]), materials: [SimpleMaterial(color: colors.randomElement()!, roughness: 0.6, isMetallic: false)])
            life = Float.random(in: 1.8...2.6)
        case .coin:
            e = ModelEntity(mesh: .generateCylinder(height: 0.004 * s, radius: 0.018 * s), materials: [SimpleMaterial(color: UIColor(hex: "#f3c24f"), roughness: 0.28, isMetallic: true)])
            life = 1.6
        case .puff:
            e = ModelEntity(mesh: .generateSphere(radius: 0.03 * s), materials: [UnlitMaterial(color: UIColor(white: 1, alpha: 1))])
            life = 0.6
        }
        e.position = p
        e.components.set(OpacityComponent(opacity: kind == .puff ? 0.6 : 1))
        root.addChild(e)
        items.append(Item(e: e, vel: vel, life: life, age: 0, kind: kind, size: s, spin: [Float.random(in: -10...10), Float.random(in: -10...10), Float.random(in: -10...10)]))
    }

    func update(_ dt: Float) {
        for i in items.indices.reversed() {
            items[i].age += dt
            var it = items[i]
            let u = it.age / it.life
            it.e.position += it.vel * dt
            switch it.kind {
            case .heart, .zzz:
                it.e.position.x += sin(it.age * 5) * 0.06 * dt
                it.e.scale = SIMD3(repeating: 0.6 + min(1, u * 4) * 0.6)
                it.e.components.set(OpacityComponent(opacity: u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3))
            case .confetti, .coin:
                it.vel.y -= (it.kind == .coin ? 4 : 2.4) * dt
                it.vel *= 1 - dt * (it.kind == .coin ? 0.3 : 1.2)
                it.e.orientation = simd_quatf(angle: it.spin.x * dt, axis: [1, 0, 0]) * simd_quatf(angle: it.spin.z * dt, axis: [0, 0, 1]) * it.e.orientation
                if u > 0.85 { it.e.scale = SIMD3(repeating: max(0.01, (1 - u) / 0.15)) }
            case .puff:
                it.vel *= 1 - dt * 3
                it.e.scale = SIMD3(repeating: 1 + u * 2.2)
                it.e.components.set(OpacityComponent(opacity: 0.6 * (1 - u)))
            }
            items[i] = it
            if u >= 1 {
                it.e.removeFromParent()
                items.remove(at: i)
            }
        }
    }
}
