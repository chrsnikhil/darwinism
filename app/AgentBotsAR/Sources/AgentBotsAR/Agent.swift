import RealityKit
import UIKit
import simd

// One agent living in the room: its task, its body (the exported character and its named
// joints), and the per-frame brain ported from the Bot class in agent-os-mockup/bots.js.

enum AgentState { case stand, held, air }
enum AgentPhase { case working, done, idle }
enum ParticleKind { case heart, confetti, coin, zzz, puff }

/// What the stage tells every agent each frame.
struct StageFrame {
    let dt: Float
    let t: Float
    let camera: SIMD3<Float>
    let selectedID: String?
}

@MainActor
final class Agent {
    let spec: BotSpec
    let params: ShapeParams
    let model: Entity
    let color: UIColor
    /// 1 = full size (about 75 cm tall); the default 0.16 is a 12 cm desk toy. Pinch to change.
    var size: Float {
        didSet { model.scale = SIMD3(repeating: size) }
    }

    // where it lives
    var station: SIMD3<Float>
    var homeYaw: Float
    var pos: SIMD3<Float>
    var vel = SIMD3<Float>(repeating: 0)
    var yaw: Float
    private(set) var state: AgentState = .stand
    private var walkTarget: SIMD3<Float>?
    private var walkPhase: Float = 0
    private var stayUntil: Float = 0
    private var gentle = false
    private var landedAt: Float = -10
    private var floorY: Float
    // the real surface under it, from the LiDAR mesh
    private var groundY: Float
    private var groundT: Float = 0
    private var lastSafe: SIMD3<Float>
    /// stand a hair above the measured surface so the coarse room mesh doesn't swallow the feet
    static let surfaceLift: Float = 0.001
    /// a soft dark disc on the surface under it: the cue that makes a small AR object look grounded
    var shadow: ModelEntity?

    // held + physics
    var grabTarget = SIMD3<Float>(repeating: 0)
    private var grab = SIMD3<Float>(repeating: 0)
    private var grabVel = SIMD3<Float>(repeating: 0)
    private var grabAcc = SIMD3<Float>(repeating: 0)
    private var heldSince: Float = 0
    private var swing = SIMD4<Float>(repeating: 0) // x, z, vx, vz
    private var squash: Float = 0
    private var squashV: Float = 0
    private var dizzy: Float = 0
    private var lean: Float = 0

    // face
    private var look = SIMD4<Float>(repeating: 0) // yaw, pitch, lx, ly
    private var lids: (Float, Float) = (0.12, 0.12)
    private var faceOverride: (expr: Expr, until: Float)?
    private var nextBlink: Float = 2
    private var blinkAt: Float = -1
    private var lastExpr: Expr = .neutral
    private var mouthKey = ""
    private var glyphKey = ""
    private var screenT: Float = 0

    // talk + pet
    private(set) var talkingUntil: Float = 0
    private var talkPulse: Float = 0
    var listening = false
    var thinkingUntil: Float = 0
    var petMeter: Float = 0
    private(set) var petting = false
    private var heartT: Float = 0
    private(set) var bubble = ""
    private(set) var bubbleUntil: Float = 0
    /// the bubble is a warning (a blocked action): drawn as a red pill
    private(set) var bubbleAlert = false
    var chat: [(fromYou: Bool, text: String)] = []

    // clips
    private struct Playing { let name: String; let clip: Clip; let start: Float; var stopping: Float?; var w: Float; var fired: Set<String> }
    private var playing: [Playing] = []
    private var nextFidget: Float = 8
    private var now: Float = 0

    // task
    private var taskIndex = 0
    private(set) var paused = false
    private(set) var phase: AgentPhase = .working
    private var phaseUntil: Float = 0
    private(set) var steps: [Float] = []
    private(set) var stepIndex = 0
    private var stepElapsed: Float = 0
    private var coinT: Float = 0

    // the body
    private var joints: [Joint: Entity] = [:]
    private var rest: [Joint: SIMD3<Float>] = [:]
    private var top: Entity?
    private struct Eye { let side: Float; let eye: Entity; let pupil: Entity; let lid: Entity; let brow: Entity; let browRest: Transform }
    private var eyes: [Eye] = []
    private var arms: [(upper: Entity, elbow: Entity, fore: Entity, hand: Entity)] = []
    private var props: [PropKind: (entity: Entity, rest: Transform, w: Float)] = [:]
    private var glyphEntity: Entity?
    private var mouthTex: TextureResource?
    private var glyphTex: TextureResource?
    private var badgeTex: TextureResource?
    private var phoneTex: TextureResource?
    private var badgeX: Float = -0.1

    // a colony agent
    /// no "Done: ..." bubbles from its idle work (the colony's events speak instead)
    var quiet = false
    /// what its chest badge shows instead of task progress: its health (0 at the death line, 1
    /// ready to have a child) and its energy in HBAR, which the badge counts toward like a meter
    var badgeRing: Float?
    var badgeEnergy: Float?
    /// what the counter counts: "HBAR", or "USD" when it is the paper book (selection)
    var badgeUnit = "HBAR"
    private var shownEnergy: Float?
    private var shownHealth: Float?
    private var badgeFlash: (up: Bool, until: Float)?
    private var badgeKey = ""
    /// born: it grows in with a bounce (after a delay, when it comes out of a gravestone)
    private var growSince: Float?
    private var growPending = false
    private var growDelay: Float = 0
    /// died: it shivers, topples over, greys, then sinks into the desk
    private(set) var dyingSince: Float?
    private var greyed = false
    var isDying: Bool { dyingSince != nil }
    /// how long a death takes, from the first shiver until it's gone
    static let deathLength: Float = 3.8

    // callbacks into the stage
    var spawn: ((ParticleKind, SIMD3<Float>, SIMD3<Float>) -> Void)?
    var speak: ((Agent, String) -> Void)?
    var surfaceBelow: ((SIMD3<Float>) -> Float?)?
    /// a step of the task finished (true when it was the last one)
    var onStep: ((Agent, String, Bool) -> Void)?

    var id: String { spec.id }
    var name: String { spec.name }
    var topY: Float { params.bodyY + params.height }
    var task: TaskSpec { spec.tasks[taskIndex % spec.tasks.count] }
    var kind: String { task.kind }

    init(spec: BotSpec, params: ShapeParams, model: Entity, size: Float, at spot: SIMD3<Float>, facing: Float) {
        self.spec = spec
        self.params = params
        self.model = model
        self.color = UIColor(hex: spec.color)
        self.size = size
        station = spot
        pos = spot
        floorY = spot.y
        groundY = spot.y
        lastSafe = spot
        homeYaw = facing
        yaw = facing
        model.scale = SIMD3(repeating: size)
        rigUp()
        newTask()
        // start part-way through so the room is already busy
        stepIndex = Int.random(in: 0..<max(1, steps.count - 1))
        stepElapsed = Float.random(in: 0..<steps[stepIndex])
        nextFidget = Float.random(in: 6...11)
        place()
    }

    // MARK: - finding the parts

    private func rigUp() {
        for j in Joint.allCases {
            if let e = model.findEntity(named: j.rawValue) {
                joints[j] = e
                rest[j] = e.position
            }
        }
        top = model.findEntity(named: "top")
        for (side, L) in [(Float(1), "L"), (Float(-1), "R")] {
            if let eye = model.findEntity(named: "eye\(L)"), let pupil = model.findEntity(named: "pupil\(L)"),
               let lid = model.findEntity(named: "lid\(L)"), let brow = model.findEntity(named: "brow\(L)") {
                eyes.append(Eye(side: side, eye: eye, pupil: pupil, lid: lid, brow: brow, browRest: brow.transform))
            }
            if let upper = model.findEntity(named: "upper\(L)"), let elbow = joints[side > 0 ? .elbowL : .elbowR],
               let fore = model.findEntity(named: "fore\(L)"), let hand = joints[side > 0 ? .handL : .handR] {
                arms.append((upper, elbow, fore, hand))
            }
        }
        for kind in PropKind.allCases {
            if let e = model.findEntity(named: "prop_\(kind.rawValue)") {
                props[kind] = (e, e.transform, 0)
                e.isEnabled = false
            }
        }
        glyphEntity = model.findEntity(named: "eyeGlyphs")
        glyphEntity?.isEnabled = false
        // its own copy of each printed part: clones of one character share the template's
        // textures, so two watchers would draw over each other's mouth and badge
        mouthTex = model.findEntity(named: "mouth").flatMap(Self.ownTexture)
        glyphTex = glyphEntity.flatMap(Self.ownTexture)
        badgeTex = model.findEntity(named: "badgeFace").flatMap(Self.ownTexture)
        phoneTex = model.findEntity(named: "phoneScreen").flatMap(Self.ownTexture)
        if let badge = model.findEntity(named: "badge") { badgeX = badge.position.x }
        // one capsule to tap, grab and pet
        let h = topY
        model.components.set(CollisionComponent(shapes: [
            ShapeResource.generateCapsule(height: h, radius: 0.25).offsetBy(translation: [0, h / 2, 0]),
        ]))
    }

    /// the texture a printed part uses, so it can be redrawn in place
    static func texture(in e: Entity) -> TextureResource? {
        if let m = e.components[ModelComponent.self] {
            for mat in m.materials {
                if let p = mat as? PhysicallyBasedMaterial, let t = p.baseColor.texture?.resource { return t }
                if let u = mat as? UnlitMaterial, let t = u.color.texture?.resource { return t }
            }
        }
        for c in e.children {
            if let t = texture(in: c) { return t }
        }
        return nil
    }

    /// Give this clone its own copy of a printed part's texture (blank until it's first drawn).
    static func ownTexture(in e: Entity) -> TextureResource? {
        if var m = e.components[ModelComponent.self] {
            for i in m.materials.indices {
                if var p = m.materials[i] as? PhysicallyBasedMaterial, let t = p.baseColor.texture?.resource {
                    guard let own = blank(like: t) else { return t }
                    p.baseColor.texture = MaterialParameters.Texture(own)
                    m.materials[i] = p
                    e.components.set(m)
                    return own
                }
                if var u = m.materials[i] as? UnlitMaterial, let t = u.color.texture?.resource {
                    guard let own = blank(like: t) else { return t }
                    u.color.texture = MaterialParameters.Texture(own)
                    m.materials[i] = u
                    e.components.set(m)
                    return own
                }
            }
        }
        for c in e.children {
            if let t = ownTexture(in: c) { return t }
        }
        return nil
    }

    private static func blank(like t: TextureResource) -> TextureResource? {
        guard t.width > 0, t.height > 0, let img = FaceArt.clear(CGSize(width: t.width, height: t.height)) else { return nil }
        return try? TextureResource(image: img, options: .init(semantic: .color))
    }

    /// Change the colour of every plain (untextured) material under `root`: `f` gets the current
    /// colour and returns the new one, or nil to leave it. Returns how many it changed.
    @discardableResult
    static func recolor(_ root: Entity, _ f: (UIColor) -> UIColor?) -> Int {
        var n = 0
        if var m = root.components[ModelComponent.self] {
            var changed = false
            for i in m.materials.indices {
                if var p = m.materials[i] as? PhysicallyBasedMaterial, p.baseColor.texture == nil, let c = f(p.baseColor.tint) {
                    p.baseColor.tint = c
                    m.materials[i] = p
                    changed = true
                } else if var p = m.materials[i] as? SimpleMaterial, p.color.texture == nil, let c = f(p.color.tint) {
                    p.color.tint = c
                    m.materials[i] = p
                    changed = true
                } else if var u = m.materials[i] as? UnlitMaterial, u.color.texture == nil, let c = f(u.color.tint) {
                    u.color.tint = c
                    m.materials[i] = u
                    changed = true
                }
            }
            if changed {
                root.components.set(m)
                n += 1
            }
        }
        for c in root.children { n += recolor(c, f) }
        return n
    }

    /// Paint the character's body in the genome's colour: every material close to the
    /// template's main colour (or its dark second colour) takes the new one. The exported
    /// colours may come back as sRGB or as linear values, so both are tried.
    @discardableResult
    func tint(_ body: UIColor, from main: UIColor, second: UIColor) -> Int {
        let dark = body.mixed(with: .black, 0.55)
        let pairs: [(from: UIColor, to: UIColor)] = [(main, body), (second, dark)]
        let n = Self.recolor(model) { c in
            for p in pairs {
                if c.near(p.from) { return p.to }
                if c.near(p.from.linear) { return p.to.linear }
            }
            return nil
        }
        if n > 0 { return n }
        // nothing matched exactly (the colours came back in another space): take every saturated
        // material of the template's hue, the darker ones as the second colour
        var mh: CGFloat = 0, ms: CGFloat = 0, mb: CGFloat = 0, ma: CGFloat = 0
        var sh: CGFloat = 0, ss: CGFloat = 0, sb: CGFloat = 0, sa: CGFloat = 0
        _ = main.getHue(&mh, saturation: &ms, brightness: &mb, alpha: &ma)
        _ = second.getHue(&sh, saturation: &ss, brightness: &sb, alpha: &sa)
        let mid = (mb + sb) / 2
        return Self.recolor(model) { c in
            var h: CGFloat = 0, s: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
            guard c.getHue(&h, saturation: &s, brightness: &b, alpha: &a), s > 0.25 else { return nil }
            let d = abs(h - mh)
            guard min(d, 1 - d) < 0.07 else { return nil }
            return b < mid ? dark : body
        }
    }

    /// a newcomer: it starts tiny and grows in with a bounce after `delay` seconds; a newborn's
    /// badge counts up from nothing
    func appear(delay: Float = 0, countUp: Bool = false) {
        growPending = true
        growDelay = delay
        model.scale = SIMD3(repeating: size * 0.01)
        if countUp {
            shownEnergy = 0
            shownHealth = 0
        }
    }

    /// apoptosis: it shivers as its counter runs out, topples over and greys, then sinks into the
    /// desk (the stage removes it once it's gone, after `deathLength`)
    func die() {
        guard dyingSince == nil else { return }
        dyingSince = now
        paused = true
        walkTarget = nil
        for p in playing { stop(p.name) }
        mood(.sad, for: 30)
    }

    private func place() {
        model.position = pos
        model.orientation = euler([-swing.y, yaw, swing.x])
    }

    // MARK: - task

    func newTask() {
        steps = task.steps.map { _ in Float.random(in: 3.4...5.8) }
        stepIndex = 0
        stepElapsed = 0
    }

    var progress: Float {
        if phase == .done { return 1 }
        if phase == .idle { return 0 }
        let total = steps.reduce(0, +)
        let done = steps.prefix(stepIndex).reduce(0, +)
        return clamp((done + min(stepElapsed, steps[stepIndex])) / total, 0, 1)
    }

    var eta: Float { max(0, steps.suffix(from: stepIndex).reduce(0, +) - stepElapsed) }

    var status: String {
        if paused { return "Paused" }
        switch phase {
        case .done: return "Done"
        case .idle: return "Idle"
        case .working:
            if state != .stand { return "Interrupted" }
            if hasClip("sleep") { return "Napping" }
            if atStation { return "Working" }
            return now < stayUntil ? "With you" : "Walking back"
        }
    }

    var atStation: Bool { state == .stand && simd_distance(SIMD2(pos.x, pos.z), SIMD2(station.x, station.z)) < 0.08 * size }
    private var canWork: Bool { atStation && walkTarget == nil && !hasClip("sleep") && !paused }

    func setPaused(_ p: Bool) {
        paused = p
        play(p ? "yes" : "thumbsUp")
    }

    private func updateTask(_ dt: Float) {
        if paused { return }
        switch phase {
        case .idle:
            if now > phaseUntil { phase = .working; newTask() }
        case .done:
            if now > phaseUntil {
                phase = .idle
                taskIndex += 1
                // the next job's steps from the start (the next job can have fewer steps)
                newTask()
                phaseUntil = now + Float.random(in: 4...6.5)
            }
        case .working:
            guard canWork else { return }
            stepElapsed += dt
            if stepElapsed >= steps[stepIndex] {
                stepElapsed = 0
                let finishedStep = task.steps[stepIndex]
                stepIndex += 1
                onStep?(self, finishedStep, stepIndex >= steps.count)
                if stepIndex >= steps.count {
                    phase = .done
                    phaseUntil = now + 4.2
                    stepIndex = steps.count - 1
                    stepElapsed = steps[stepIndex]
                    play("celebrate")
                    if !quiet { say("Done: \(lowerFirst(task.title)).", speak: false) }
                }
            }
        }
    }

    // MARK: - clips

    func hasClip(_ name: String) -> Bool { playing.contains { $0.name == name && $0.stopping == nil } }

    func play(_ name: String) {
        guard let clip = clips[name] else { return }
        if clip.loop && hasClip(name) { return }
        playing.removeAll { $0.name == name }
        if !layeredClips.contains(name) {
            for i in playing.indices where !layeredClips.contains(playing[i].name) && playing[i].stopping == nil { playing[i].stopping = now }
        }
        playing.append(Playing(name: name, clip: clip, start: now, stopping: nil, w: 0, fired: []))
    }

    func stop(_ name: String) {
        for i in playing.indices where playing[i].name == name && playing[i].stopping == nil { playing[i].stopping = now }
    }

    // MARK: - interactions

    func mood(_ e: Expr, for seconds: Float) { faceOverride = (e, now + seconds) }

    func topWorld() -> SIMD3<Float> {
        top?.position(relativeTo: nil) ?? (model.position(relativeTo: nil) + [0, topY * size, 0])
    }

    func faceWorld() -> SIMD3<Float> {
        joints[.face]?.position(relativeTo: nil) ?? topWorld()
    }

    func pickUp() {
        state = .held
        walkTarget = nil
        heldSince = now
        grab = topWorld()
        grabTarget = grab
        grabVel = .zero
        grabAcc = .zero
        swing.z = 0
        swing.w = 0
        petting = false
        for p in playing where p.name != "talk" { stop(p.name) }
        mood(.surprised, for: 0.7)
    }

    /// let go; `maxThrow` caps how fast it leaves your hand (m/s)
    func drop(maxThrow: Float = 2.5) {
        guard state == .held else { return }
        state = .air
        gentle = false
        pos = model.position(relativeTo: nil)
        let v = grabVel
        vel = simd_length(v) > maxThrow ? simd_normalize(v) * maxThrow : v
        floorY = surfaceBelow?(pos + [0, 0.05, 0]) ?? station.y
    }

    func hop(_ strength: Float = 1.4) {
        guard state == .stand else { return }
        state = .air
        gentle = true
        floorY = pos.y
        vel = [0, strength * sqrt(size), 0]
        squashV += 1.2
    }

    func boop() {
        squashV += 3.5
        play("boop")
        mood(.happy, for: 1.8)
    }

    private func land(_ impact: Float, others: [Agent]) {
        squashV += min(8, impact * 2.6)
        landedAt = now
        groundY = pos.y
        lastSafe = pos
        // dropped on a different surface (a table, the sofa): that becomes its new spot
        if abs(pos.y - station.y) > 0.08 {
            station = pos
            stayUntil = 0
        }
        if gentle { return }
        mood(.oof, for: 0.6)
        let n = Int(clamp(impact * 3, 4, 12))
        for i in 0..<n {
            let a = Float(i) / Float(n) * 2 * .pi
            let k = min(1.6, impact * 0.5) * size
            spawn?(.puff, pos + [cos(a) * 0.1 * size, 0.03, sin(a) * 0.1 * size], [cos(a) * Float.random(in: 0.4...0.9) * k, Float.random(in: 0.05...0.15), sin(a) * Float.random(in: 0.4...0.9) * k])
        }
        for b in others where b !== self && b.state == .stand {
            if simd_distance(SIMD2(b.pos.x, b.pos.z), SIMD2(pos.x, pos.z)) < 0.5 * size {
                b.mood(.surprised, for: 0.7)
                b.hop(1.1)
                var away = SIMD3<Float>(b.pos.x - pos.x, 0, b.pos.z - pos.z)
                if simd_length(away) > 1e-4 { away = simd_normalize(away) }
                b.vel.x = away.x * 0.9 * size
                b.vel.z = away.z * 0.9 * size
            }
        }
    }

    func walk(to target: SIMD3<Float>, stay seconds: Float = 0) {
        guard state == .stand else { return }
        walkTarget = target
        stayUntil = now + seconds
        stop("sleep")
    }

    func say(_ text: String, speak voice: Bool = true, alert: Bool = false) {
        bubble = text
        bubbleAlert = alert
        bubbleUntil = now + 2.4 + Float(text.count) * 0.045
        if voice {
            talkingUntil = now + 0.9 + Float(text.split(separator: " ").count) * 0.33
            play("talk")
            speak?(self, text)
        }
    }

    func wordSpoken() { talkPulse = 1 }
    func doneSpeaking() { talkingUntil = min(talkingUntil, now + 0.15) }

    // MARK: - the per-frame brain

    func update(_ f: StageFrame, others: [Agent]) {
        let dt = f.dt, t = f.t
        now = t
        updateTask(dt)
        let selected = f.selectedID == id
        let talking = now < talkingUntil

        // ---- whole-body motion
        switch state {
        case .held:
            let prev = grab
            grab.x = damp(grab.x, grabTarget.x, 14, dt)
            grab.y = damp(grab.y, grabTarget.y, 14, dt)
            grab.z = damp(grab.z, grabTarget.z, 14, dt)
            // no teleporting: a jumpy target (a hand-tracking blip) can't fling it across the room
            let maxStep: Float = 1.6 * dt
            if simd_distance(grab, prev) > maxStep { grab = prev + simd_normalize(grab - prev) * maxStep }
            let v = (grab - prev) / max(dt, 1e-3)
            var a = (v - grabVel) / max(dt, 1e-3)
            // a desk toy swings less wildly than a full-size one for the same jiggle
            let maxA: Float = 60 * min(1, size / 0.6)
            if simd_length(a) > maxA { a = simd_normalize(a) * maxA }
            grabAcc += (a - grabAcc) * 0.25
            grabVel = v
            // a pendulum hanging from your fingertip
            let L = 0.5 * size, g: Float = 9.8, c: Float = 1.6
            swing.z += (-(g / L) * sin(swing.x) - c * swing.z - (grabAcc.x / L) * cos(swing.x)) * dt
            swing.w += (-(g / L) * sin(swing.y) - c * swing.w - (grabAcc.z / L) * cos(swing.y)) * dt
            swing.x = clamp(swing.x + swing.z * dt, -1.25, 1.25)
            swing.y = clamp(swing.y + swing.w * dt, -1.0, 1.0)
            yaw = damp(yaw, homeYaw + swing.w * 0.25, 4, dt)
            let q = euler([-swing.y, yaw, swing.x])
            model.position = grab - q.act([0, topY * size, 0])
            model.orientation = q
            dizzy = clamp(dizzy + (abs(swing.z) + abs(swing.w)) * dt * 0.6 - dt * 0.25, 0, 2.2)
            squash = damp(squash, -0.1, 10, dt)
        case .air:
            vel.y -= 9.8 * dt
            pos += vel * dt
            swing.z += (-70 * swing.x - 9 * swing.z) * dt
            swing.w += (-70 * swing.y - 9 * swing.w) * dt
            swing.x += swing.z * dt
            swing.y += swing.w * dt
            yaw = damp(yaw, homeYaw, 3, dt)
            if pos.y <= floorY && vel.y < 0 {
                let impact = -vel.y / sqrt(size)
                pos.y = floorY
                if impact > 1.8 && !gentle {
                    vel.y = -vel.y * 0.3
                    vel.x *= 0.55
                    vel.z *= 0.55
                    land(impact, others: others)
                } else {
                    vel = .zero
                    state = .stand
                    land(impact, others: others)
                }
            }
            model.position = pos
            model.orientation = euler([-swing.y, yaw, swing.x])
        case .stand:
            pos.x += vel.x * dt
            pos.z += vel.z * dt
            vel.x = damp(vel.x, 0, 4, dt)
            vel.z = damp(vel.z, 0, 4, dt)
            if dyingSince == nil && walkTarget == nil && phase != .idle && !atStation && now - landedAt > 1.6 && now > stayUntil && !hasClip("sleep") && !talking {
                walkTarget = station
            }
            var facing: Float?
            if let target = walkTarget {
                var d = SIMD3<Float>(target.x - pos.x, 0, target.z - pos.z)
                let dist = simd_length(d)
                if dist < 0.03 * size {
                    walkTarget = nil
                } else {
                    d /= dist
                    let speed = min(0.45 * size, dist * 2 + 0.12 * size)
                    pos += d * speed * dt
                    walkPhase += dt * speed / size * 22
                    facing = atan2(d.x, d.z)
                }
            }
            for b in others where b !== self && b.state != .held {
                let dx = pos.x - b.pos.x, dz = pos.z - b.pos.z
                let d = hypot(dx, dz), r = 0.5 * size
                if d > 0 && d < r && abs(pos.y - b.pos.y) < 0.1 {
                    pos.x += dx / d * (r - d) * 0.5
                    pos.z += dz / d * (r - d) * 0.5
                }
            }
            // stay on the real surface: step up and down small things (a book, a mousepad)
            // and stop at the edge of the desk instead of walking off into the air
            groundT -= dt
            if groundT <= 0, let probe = surfaceBelow {
                groundT = 0.12
                if let h = probe(pos + [0, 0.06, 0]) {
                    let dh = h - groundY
                    if abs(dh) < 0.05 {
                        groundY = h
                        lastSafe = pos
                    } else if dh < 0 {
                        // a drop: the edge of whatever it's standing on
                        pos.x = lastSafe.x
                        pos.z = lastSafe.z
                        vel = .zero
                        if walkTarget != nil {
                            walkTarget = nil
                            stayUntil = now + 6
                            mood(.surprised, for: 0.8)
                        }
                    }
                }
            }
            pos.y = damp(pos.y, groundY + Self.surfaceLift, 12, dt)
            swing.x = damp(swing.x, 0, 8, dt)
            swing.y = damp(swing.y, 0, 8, dt)
            // face the walk; otherwise turn toward you, fully when you're talking to it
            let toCam = atan2(f.camera.x - pos.x, f.camera.z - pos.z)
            let want = facing ?? (homeYaw + clamp(wrap(toCam - homeYaw), -1.2, 1.2) * (selected || talking ? 1 : (params.slide ? 0.35 : 0.6)))
            yaw += wrap(want - yaw) * (1 - exp(-(facing != nil ? 7 : 2.5) * dt))
            model.position = pos
            model.orientation = euler([-swing.y, yaw, swing.x])
            dizzy = max(0, dizzy - dt * 0.5)
            if dyingSince == nil && now > nextFidget && phase != .working && walkTarget == nil && playing.isEmpty && !petting && !talking {
                nextFidget = now + Float.random(in: 7...12)
                play(["stretch", "checkPhone", "lookAround", "yawn", "wave", "jump"].randomElement()!)
            }
        }

        // ---- base pose: physics state, walking, work, idle
        var P = Pose.base()
        let held = state == .held
        let airborne = state == .air && !gentle
        let working = phase == .working && canWork
        var want: [PropKind: Float] = [:]
        let s = params
        if held {
            P[.shoulderL] = [-0.3, 0, 2.3 + sin(t * 11) * 0.4]
            P[.shoulderR] = [-0.3, 0, -2.3 - sin(t * 11 + 1.3) * 0.4]
            P[.hipL] = [sin(t * 13) * 0.8, 0, 0.1]
            P[.hipR] = [sin(t * 13 + .pi) * 0.8, 0, -0.1]
            P[.kneeL] = [0.4 + sin(t * 13) * 0.4, 0, 0]
            P[.kneeR] = [0.4 + sin(t * 13 + .pi) * 0.4, 0, 0]
        } else if airborne {
            P[.shoulderL] = [-0.2, 0, 2.5]
            P[.shoulderR] = [-0.2, 0, -2.5]
            P.both(.hipL, .hipR, [-0.5, 0, 0.1])
            P.both(.kneeL, .kneeR, [0.9, 0, 0])
        } else if walkTarget != nil {
            // a bouncy waddle
            let ph = walkPhase
            P[.hipL] = [0.6 * sin(ph), 0, 0.04]
            P[.hipR] = [0.6 * sin(ph + .pi), 0, -0.04]
            P[.kneeL] = [0.1 + 0.7 * max(0, sin(ph - 0.9)), 0, 0]
            P[.kneeR] = [0.1 + 0.7 * max(0, sin(ph + .pi - 0.9)), 0, 0]
            P[.ankleL] = [-(P[.hipL].x + P[.kneeL].x) * 0.5, 0, 0]
            P[.ankleR] = [-(P[.hipR].x + P[.kneeR].x) * 0.5, 0, 0]
            P[.shoulderL] = [-0.6 * sin(ph), 0, 0.25]
            P[.shoulderR] = [-0.6 * sin(ph + .pi), 0, -0.25]
            P[.body] = [0.08, 0, 0.1 * sin(ph)]
            P.squash = 0.05 * abs(cos(ph))
        } else if working && kind == "scan" {
            // binoculars up, sweeping the room
            want[.binoculars] = 1
            P.hold(s, left: s.spots.binoL.v3, right: s.spots.binoR.v3)
            P[.body] = [-0.04, 0.45 * sin(t * 0.9), 0]
            P[.face] = [-0.05, 0, 0]
        } else if working && kind == "phone" {
            want[.phone] = 1
            let ph = s.spots.phone.v3
            P.hold(s, left: ph + [0.045, 0.006 * sin(t * 19), 0], right: ph + [-0.045, 0.006 * sin(t * 16), 0])
            P[.face] = [0.45, 0, 0]
            P[.body] = [0.1, 0, 0]
        } else if working && kind == "read" {
            want[.newspaper] = 1
            let pa = s.spots.paper.v3
            P.hold(s, left: pa + [0.165, 0, -0.03], right: pa + [-0.165, 0, -0.03])
        } else if working && kind == "count" {
            // flicking through a stack of cash; coins pop out
            want[.cash] = 1
            let c = s.spots.cash.v3
            let flick = max(0, sin(t * 12))
            P.hold(s, left: c + [0.03, -0.01, 0], right: c + [-0.07, 0.03 * flick, 0.01])
        } else {
            P.squash = sin(t * 1.8) * 0.015
            P[.body] = [0, 0, sin(t * 0.5 + Float(id.count)) * 0.04]
            P[.shoulderL] = [0.04 + sin(t * 1.3) * 0.04, 0, 0.2]
            P[.shoulderR] = [0.04 - sin(t * 1.3) * 0.04, 0, -0.2]
        }

        // ---- clip layers
        var clipFace: Expr?
        var clipMouth: Mouth?
        if !held && !airborne {
            let busy = playing.contains { !layeredClips.contains($0.name) && $0.w > 0.15 }
            let ctx = ClipCtx(params: s, busy: busy, badgeX: badgeX)
            for i in playing.indices {
                let c = playing[i].clip
                let el = now - playing[i].start
                let u = c.loop ? el.truncatingRemainder(dividingBy: c.dur) / c.dur : clamp(el / c.dur, 0, 1)
                var w = c.loop ? clamp(el / 0.3, 0, 1) : envelope(u, c.env.0, c.env.1)
                if let st = playing[i].stopping { w *= clamp(1 - (now - st) / 0.3, 0, 1) }
                playing[i].w = w
                var out = ClipOut()
                c.fn(u, el, &out, ctx)
                P.blend(out, w)
                if w > 0.4 {
                    clipFace = c.face ?? clipFace
                    clipMouth = c.mouth ?? clipMouth
                    if let p = c.prop { want[p] = 1 }
                }
                for (at, ev) in c.events {
                    let key = c.loop ? "\(ev)\(at)\(Int(el / c.dur))" : "\(ev)\(at)"
                    if u >= at && !playing[i].fired.contains(key) {
                        playing[i].fired.insert(key)
                        fx(ev)
                    }
                }
                // a gesture puts the work props down
                if w > 0.3 && !layeredClips.contains(playing[i].name) && c.prop == nil { want.removeAll() }
            }
            playing.removeAll { p in
                if let st = p.stopping { return now - st >= 0.3 }
                return !p.clip.loop && now - p.start >= p.clip.dur
            }
        }

        // ---- petting: leans into your finger
        petMeter = max(0, petMeter - 300 * dt)
        if !petting && petMeter > 170 && state == .stand { petting = true }
        else if petting && (petMeter < 40 || state != .stand) { petting = false; if state == .stand { mood(.happy, for: 1.6) } }
        var leanTarget: Float = 0
        if petting {
            leanTarget = sin(t * 4) * 0.18 + sin(t * 9) * 0.04
            P.squash = 0.06 + sin(t * 8) * 0.03
            P[.shoulderL] = [-0.2, 0, 0.7 + sin(t * 8) * 0.15]
            P[.shoulderR] = [-0.2, 0, -0.7 - sin(t * 8) * 0.15]
            want.removeAll()
            heartT -= dt
            if heartT <= 0 {
                heartT = 0.28
                spawn?(.heart, topWorld() + [Float.random(in: -0.12...0.12) * size, 0.06, Float.random(in: -0.03...0.06) * size], [Float.random(in: -0.05...0.05), 0.42, 0])
            }
        }
        lean = damp(lean, leanTarget, 8, dt)
        if held || airborne { want.removeAll() }

        // ---- where to look: at you, mostly
        let faceH = s.bodyY + s.faceY
        var local = model.convert(position: f.camera, from: nil)
        local.y -= faceH
        let wantYaw = atan2(local.x, local.z)
        let wantPitch = atan2(local.y, hypot(local.x, local.z))
        let busy = working || playing.contains { $0.w > 0.5 && !layeredClips.contains($0.name) }
        look.x = damp(look.x, clamp(wantYaw, -0.75, 0.75), 6, dt)
        look.y = damp(look.y, clamp(wantPitch, -0.35, 0.45), 6, dt)
        look.z = damp(look.z, clamp(wantYaw / 0.8, -1, 1), 10, dt)
        look.w = damp(look.w, clamp(-wantPitch / 0.5, -1, 1), 10, dt)
        let lookW: Float = busy ? 0.25 : 1

        // ---- apply the pose
        for (j, e) in joints { e.orientation = euler(P[j]) }
        if let face = joints[.face] {
            if s.slide {
                face.orientation = euler([P[.face].x * 0.5 - look.y * 0.25 * lookW, P[.face].y + look.x * 0.45 * lookW, P[.face].z + lean])
            } else {
                face.orientation = euler([0, 0, P[.face].z + lean])
            }
        }
        if let body = joints[.body] {
            var b = P[.body]
            if !s.slide { b.y += P[.face].y * 0.6 }
            b.z += lean * 0.4
            body.orientation = euler(b)
        }
        // rubber-hose arms
        let reach = (held || airborne) ? 1 : P.reach
        for arm in arms {
            let k = arm.upper.scale.y + (reach - arm.upper.scale.y) * (1 - exp(-8 * dt))
            arm.upper.scale.y = k
            arm.upper.position.y = -0.045 * k
            arm.elbow.position.y = -0.085 * k
            arm.fore.scale.y = k
            arm.fore.position.y = -0.035 * k
            arm.hand.position.y = -0.075 * k
        }
        // squash and stretch keeps the volume
        squashV += (-170 * squash - 10 * squashV) * dt
        squash = clamp(squash + squashV * dt, -0.3, 0.45)
        let sq = clamp(squash + P.squash, -0.35, 0.5)
        joints[.body]?.scale = [1 + sq * 0.45, 1 - sq * 0.7, 1 + sq * 0.45]
        // foot planting: drop the body until the lowest sole touches the surface
        joints[.body]?.position.y = s.bodyY
        joints[.hipL]?.position.y = s.hipY
        joints[.hipR]?.position.y = s.hipY
        if state == .stand, let al = joints[.ankleL], let ar = joints[.ankleR] {
            var low = Float.infinity
            for a in [al, ar] {
                for p: SIMD3<Float> in [[0, -0.031, -0.035], [0, -0.031, 0.07]] {
                    low = min(low, a.convert(position: p, to: model).y)
                }
            }
            joints[.body]?.position.y -= low
            joints[.hipL]?.position.y -= low
            joints[.hipR]?.position.y -= low
        }
        let lift = max(0, P.lift)
        joints[.body]?.position.y += lift
        joints[.hipL]?.position.y += lift
        joints[.hipR]?.position.y += lift

        // ---- props pop in and out
        for (kind, entry) in props {
            var p = entry
            p.w = damp(p.w, want[kind] ?? 0, 10, dt)
            props[kind] = p
            let w = smooth(p.w)
            p.entity.isEnabled = p.w > 0.02
            var tr = p.rest
            tr.scale = p.rest.scale * max(0.001, w)
            if kind == .binoculars { tr.translation.y -= 0.12 * (1 - w) }
            p.entity.transform = tr
        }
        if let cash = props[.cash], cash.w > 0.6, working {
            coinT -= dt
            if coinT <= 0 {
                coinT = Float.random(in: 0.35...0.9)
                let from = joints[.handR]?.position(relativeTo: nil) ?? topWorld()
                spawn?(.coin, from, [Float.random(in: -0.4...0.4) * size, Float.random(in: 1.0...1.6) * sqrt(size), Float.random(in: 0.1...0.5) * size])
            }
        }

        // ---- face
        let ov = faceOverride.flatMap { now < $0.until ? $0.expr : nil }
        var expr: Expr = .neutral
        var mouth: Mouth?
        if held { expr = dizzy > 0.75 ? .dizzy : now - heldSince < 0.65 ? .surprised : abs(swing.z) + abs(swing.w) > 3 ? .surprised : .happy }
        else if let ov { expr = ov }
        else if petting { expr = .love }
        else if dizzy > 0.75 { expr = .dizzy }
        else if now < thinkingUntil { expr = .think }
        else if listening { expr = .listen }
        else if let cf = clipFace { expr = cf }
        else if working { expr = .focus }
        if !held && ov == nil && !petting { mouth = clipMouth }
        lastExpr = expr
        let E = expressions[expr] ?? ExprLook()
        var mouthKind = mouth ?? E.mouth
        var amp: Float = 0
        if talking {
            mouthKind = .talk
            talkPulse = max(0, talkPulse - dt * 5)
            amp = clamp(0.25 + 0.45 * abs(sin(t * 17)) * (0.6 + 0.4 * sin(t * 5.3)) + talkPulse * 0.5, 0, 1)
        } else if hasClip("talk") {
            stop("talk")
        }
        if t > nextBlink { blinkAt = t; nextBlink = t + Float.random(in: 2.2...5.2) }
        let bt = (t - blinkAt) / 0.14
        let blink: Float = bt >= 0 && bt < 1 ? sin(bt * .pi) : 0
        let glyph = E.glyph
        for (i, eye) in eyes.enumerated() {
            let base = eye.side < 0 ? E.lid.0 : E.lid.1
            let lidWant = glyph != nil ? 1 : max(base, blink)
            if i == 0 { lids.0 = damp(lids.0, lidWant, 22, dt) } else { lids.1 = damp(lids.1, lidWant, 22, dt) }
            let lid = i == 0 ? lids.0 : lids.1
            eye.eye.isEnabled = glyph == nil
            eye.lid.orientation = simd_quatf(angle: -.pi / 2 + lid * .pi * 0.98, axis: [1, 0, 0])
            eye.pupil.position = [
                clamp(look.z * 0.018 * lookW + P[.face].y * 0.02, -0.02, 0.02),
                clamp(look.w * -0.016 * lookW - P[.face].x * 0.05, -0.022, 0.02),
                0.02,
            ]
            eye.pupil.scale = [E.pupil, E.pupil, 1]
            let asym = eye.side > 0 ? E.browAsym : 0
            var tr = eye.browRest
            tr.translation.y += E.browY + asym - lid * 0.01
            tr.rotation = eye.browRest.rotation * simd_quatf(angle: -eye.side * E.tilt, axis: [0, 0, 1])
            eye.brow.transform = tr
        }
        glyphEntity?.isEnabled = glyph != nil
        let gKey = glyph.map { g in "\(g)\(g == .love || g == .dizzy ? Int(t * 20) : 0)" } ?? ""
        if gKey != glyphKey, let glyph, let tex = glyphTex, let img = FaceArt.glyphs(glyph, eyeX: s.eyeX, t: t) {
            glyphKey = gKey
            try? tex.replace(withImage: img, options: .init(semantic: .color))
        } else if glyph == nil {
            glyphKey = ""
        }
        let mKey = "\(mouthKind)\(mouthKind == .talk ? Int(amp * 12) : mouthKind == .wave ? Int(t * 20) : 0)"
        if mKey != mouthKey, let tex = mouthTex, let img = FaceArt.mouth(mouthKind, amp: amp, t: t) {
            mouthKey = mKey
            try? tex.replace(withImage: img, options: .init(semantic: .color))
        }

        // ---- contact shadow: on the surface below, softer and smaller the higher it is
        if let shadow {
            let at = model.position(relativeTo: nil)
            let ground = state == .air ? floorY : groundY
            let up = max(0, at.y - ground) / max(0.05, topY * size)
            let k = clamp(1 - up * 0.6, 0.25, 1)
            shadow.position = [at.x, ground + 0.002, at.z]
            shadow.scale = SIMD3(repeating: size * (0.9 + up * 0.4))
            shadow.components.set(OpacityComponent(opacity: k))
        }

        // ---- born: grow in with a bounce; died: sink and fade
        if growPending {
            growPending = false
            growSince = now + growDelay
        }
        if let g = growSince {
            let u = (now - g) / 0.7
            if u < 0 {
                model.scale = SIMD3(repeating: size * 0.01)
            } else if u >= 1 {
                growSince = nil
                model.scale = SIMD3(repeating: size)
            } else {
                // ease out with an overshoot
                let c: Float = 2.2, k = u - 1
                model.scale = SIMD3(repeating: size * max(0.01, 1 + (c + 1) * k * k * k + c * k * k))
            }
        }
        if let d = dyingSince {
            // (the pose was set afresh above this frame, so these turns don't build up)
            let u = now - d
            if u < 0.9 {
                // it shivers, harder as the end comes
                model.orientation = model.orientation * simd_quatf(angle: sin(u * 48) * (0.03 + 0.08 * u / 0.9), axis: [0, 0, 1])
            } else {
                // then topples onto its back, with a small bounce as it lands, and greys
                let k = clamp((u - 0.9) / 0.5, 0, 1)
                let bounce = u > 1.4 ? sin(clamp((u - 1.4) / 0.35, 0, 1) * .pi) * 0.14 : 0
                model.orientation = model.orientation * simd_quatf(angle: -(k * k * 1.5 - bounce), axis: [1, 0, 0])
                if !greyed {
                    greyed = true
                    Self.recolor(model) { c in
                        var w: CGFloat = 0, a: CGFloat = 0
                        _ = c.getWhite(&w, alpha: &a)
                        return UIColor(white: 0.25 + w * 0.5, alpha: a)
                    }
                }
            }
            // last, it sinks into the desk and fades
            let s = clamp((u - 2.7) / 1.0, 0, 1)
            let e = s * s * (3 - 2 * s)
            model.position -= SIMD3<Float>(0, e * topY * size * 0.5, 0)
            model.components.set(OpacityComponent(opacity: 1 - e))
            shadow?.components.set(OpacityComponent(opacity: max(0, 1 - 1.5 * e)))
        }

        // ---- badge + phone screen, a few times a second
        screenT -= dt
        if screenT <= 0 {
            screenT = badgeRing != nil ? 0.1 : 0.25
            if let health = badgeRing {
                drawHealthBadge(health)
            } else {
                let st: FaceArt.BadgeState = paused ? .paused : phase == .done ? .done : phase == .idle ? .idle : .work
                if let tex = badgeTex, let img = FaceArt.badge(pct: progress, state: st, color: color) {
                    try? tex.replace(withImage: img, options: .init(semantic: .color))
                }
            }
            if let phone = props[.phone], phone.w > 0.02, let tex = phoneTex,
               let img = FaceArt.phone(name: name, step: phase == .working ? task.steps[stepIndex] : status, pct: progress, color: color) {
                try? tex.replace(withImage: img, options: .init(semantic: .color))
            }
        }
    }

    /// the health meter: the counter steps toward its HBAR like a meter (a fifth of the way, at
    /// least a cent, each tenth of a second), the rim flashing red as it falls and green as it
    /// rises; dying, it runs down to nothing. Redrawn only when what it shows changes.
    private func drawHealthBadge(_ health: Float) {
        guard let tex = badgeTex else { return }
        let target = isDying ? 0 : (badgeEnergy ?? 0)
        let from = shownEnergy ?? target
        if abs(target - from) >= 0.005 {
            let step = max(0.01, abs(target - from) * 0.2)
            shownEnergy = target > from ? min(target, from + step) : max(target, from - step)
            badgeFlash = (target > from, now + 0.45)
        } else {
            shownEnergy = target
        }
        let wantHealth = isDying ? 0 : health
        let h = shownHealth ?? wantHealth
        shownHealth = abs(wantHealth - h) < 0.01 ? wantHealth : h + (wantHealth - h) * 0.25
        let v = shownEnergy ?? 0
        let dollars = badgeUnit == "USD"
        let digits = dollars ? (v >= 100 ? String(format: "%.0f", v) : String(format: "%.1f", v))
            : v >= 100 ? String(format: "%.0f", v) : v >= 10 ? String(format: "%.1f", v) : String(format: "%.2f", v)
        let text = dollars ? "$" + digits : digits
        let flash = badgeFlash.map { now < $0.until ? ($0.up ? 1 : -1) : 0 } ?? 0
        let shown = shownHealth ?? 0
        let key = "\(Int((shown * 40).rounded()))|\(text)|\(flash)|\(isDying)"
        guard key != badgeKey, let img = FaceArt.healthBadge(health: shown, value: text, unit: badgeUnit, flash: flash, dead: isDying && v <= 0.005) else { return }
        badgeKey = key
        try? tex.replace(withImage: img, options: .init(semantic: .color))
    }

    private func fx(_ ev: ClipEvent) {
        let top = topWorld()
        switch ev {
        case .confetti:
            for _ in 0..<46 {
                spawn?(.confetti, top + [0, 0.1 * size, 0], [Float.random(in: -1...1) * size, Float.random(in: 1.4...2.6) * sqrt(size), Float.random(in: -0.6...0.9) * size])
            }
        case .zzz:
            spawn?(.zzz, top + [0.12 * size, 0.05, 0], [0.05, 0.22, 0])
        }
    }

    // MARK: - talking: replies come from the live task state

    func reply(to raw: String, cameraSpot: SIMD3<Float>) -> (text: String, action: String?) {
        let q = raw.lowercased()
        let pct = Int((progress * 100).rounded())
        let step = task.steps.indices.contains(stepIndex) ? task.steps[stepIndex] : ""
        let left = max(0, steps.count - stepIndex)
        let etaText = eta < 60 ? "\(max(1, Int(eta.rounded()))) seconds" : "\(Int((eta / 60).rounded())) minutes"
        func has(_ pattern: String) -> Bool { q.range(of: pattern, options: .regularExpression) != nil }

        if has("\\b(pause|stop|wait|hold on|hold up)\\b") {
            paused = true
            return ("Okay, pausing at \(pct) percent.", "yes")
        }
        if has("\\b(resume|continue|carry on|keep going|unpause|go on)\\b") {
            paused = false
            return (phase == .working ? "Back to it. \(step)." : "Ready when the next job comes in.", "thumbsUp")
        }
        if has("dance|party|groove|boogie") { return ("Watch this.", "dance") }
        if has("\\bjump\\b") { return ("Hup!", "jump") }
        if has("\\b(come|over here)\\b") {
            walk(to: [cameraSpot.x, pos.y, cameraSpot.z], stay: 9)
            return ("On my way.", nil)
        }
        if has("go back|go home|back to work|your spot") {
            walk(to: station)
            return ("Heading back to my spot.", nil)
        }
        if has("\\b(sleep|nap|rest)\\b") { return ("A short nap, then.", "sleep") }
        if has("\\b(wave|say hi)\\b") { return ("Hi there!", "wave") }
        if has("how long|\\beta\\b|when.*(done|finish|ready)|time left") {
            return (phase == .working ? "About \(etaText) to go." : phase == .done ? "Already done." : "Nothing running right now.", "checkPhone")
        }
        if has("progress|how far|status|percent|how.*going|how are you doing") {
            let text = phase == .working ? "\(pct) percent done. \(left) \(left == 1 ? "step" : "steps") left, about \(etaText)." :
                phase == .done ? "Finished: \(lowerFirst(task.title))." : "Idle for a moment. The next job starts soon."
            return (text, "point")
        }
        if has("what.*(doing|working|up to)|current task|your task|\\bjob\\b") {
            let text = phase == .working ? "I'm on \"\(task.title)\". Right now: \(lowerFirst(step))." :
                phase == .done ? "I just finished \"\(task.title)\"." : "Taking a short break between jobs."
            return (text, "point")
        }
        if has("next|after that") {
            let next = stepIndex + 1 < task.steps.count ? task.steps[stepIndex + 1] : nil
            return (next.map { "Next: \(lowerFirst($0))." } ?? "That was the last step.", "think")
        }
        if has("who are you|your name|what are you") { return ("I'm \(name), \(spec.ens). \(spec.role)", "bow") }
        if has("joke|funny") { return ("Why did the agent cross the chain? The gas was cheaper on the other side.", "shrug") }
        if has("good|great|nice|thanks|thank you|love|awesome|well done|cute") { return ("Thank you! That means a lot.", "celebrate") }
        if has("\\b(hi|hello|hey|yo|sup)\\b") {
            return ("Hi! I'm \(name). " + (phase == .working ? "I'm \(pct) percent through \"\(task.title)\"." : "I have a moment, ask me anything."), "wave")
        }
        if has("flex|strong") { return ("Fully charged.", "flex") }
        return ("I can tell you my task, my progress and how long is left. I can also pause, dance, jump, nap or come over.", "shrug")
    }

    /// Ask the agent something: it thinks for a beat, answers out loud and acts it out.
    func converse(_ text: String, cameraSpot: SIMD3<Float>, then: @escaping () -> Void) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        chat.append((true, trimmed))
        thinkingUntil = now + 0.65
        play("think")
        then()
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 700_000_000)
            self.stop("think")
            let (answer, action) = self.reply(to: trimmed, cameraSpot: cameraSpot)
            self.chat.append((false, answer))
            if let action {
                self.play(action)
                if clips[action]?.loop == true {
                    let name = action
                    Task { @MainActor in
                        try? await Task.sleep(nanoseconds: name == "sleep" ? 9_000_000_000 : 6_000_000_000)
                        self.stop(name)
                    }
                }
            }
            self.say(answer)
            then()
        }
    }
}

// MARK: - helpers

extension UIColor {
    /// within a few percent per channel
    func near(_ o: UIColor, tolerance: CGFloat = 0.05) -> Bool {
        var r1: CGFloat = 0, g1: CGFloat = 0, b1: CGFloat = 0, a1: CGFloat = 0
        var r2: CGFloat = 0, g2: CGFloat = 0, b2: CGFloat = 0, a2: CGFloat = 0
        guard getRed(&r1, green: &g1, blue: &b1, alpha: &a1), o.getRed(&r2, green: &g2, blue: &b2, alpha: &a2) else { return false }
        return abs(r1 - r2) < tolerance && abs(g1 - g2) < tolerance && abs(b1 - b2) < tolerance
    }

    /// the same numbers taken as linear light (how an exporter may have written the colour)
    var linear: UIColor {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        _ = getRed(&r, green: &g, blue: &b, alpha: &a)
        func lin(_ c: CGFloat) -> CGFloat { c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
        return UIColor(red: lin(r), green: lin(g), blue: lin(b), alpha: a)
    }

    func mixed(with o: UIColor, _ k: CGFloat) -> UIColor {
        var r1: CGFloat = 0, g1: CGFloat = 0, b1: CGFloat = 0, a1: CGFloat = 0
        var r2: CGFloat = 0, g2: CGFloat = 0, b2: CGFloat = 0, a2: CGFloat = 0
        _ = getRed(&r1, green: &g1, blue: &b1, alpha: &a1)
        _ = o.getRed(&r2, green: &g2, blue: &b2, alpha: &a2)
        return UIColor(red: r1 + (r2 - r1) * k, green: g1 + (g2 - g1) * k, blue: b1 + (b2 - b1) * k, alpha: a1)
    }
}

func lowerFirst(_ s: String) -> String { s.prefix(1).lowercased() + s.dropFirst() }

/// wrap an angle into -pi...pi
func wrap(_ a: Float) -> Float { atan2(sin(a), cos(a)) }
