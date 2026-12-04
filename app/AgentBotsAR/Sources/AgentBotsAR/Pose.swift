import Foundation
import simd

// Port of the pose and clip system in agent-os-mockup/bots.js.
// A pose is joint -> Euler XYZ radians (q = qx * qy * qz), plus lift (a raise off the
// surface; feet are planted automatically), squash (squash and stretch) and reach (how far
// the rubber-hose arms stretch). Conventions: shoulder/hip x < 0 swings forward;
// shoulderL z > 0 raises the left arm sideways (mirrored on the right); elbow x < 0 bends;
// knee x > 0 bends; body x > 0 leans forward; face x > 0 looks down, y > 0 turns to its left.

enum Joint: String, CaseIterable {
    case body, face, shoulderL, elbowL, handL, shoulderR, elbowR, handR, hipL, kneeL, ankleL, hipR, kneeR, ankleR
}

struct Pose {
    var rot: [Joint: SIMD3<Float>] = [:]
    var lift: Float = 0
    var squash: Float = 0
    var reach: Float = 1

    subscript(_ j: Joint) -> SIMD3<Float> {
        get { rot[j] ?? .zero }
        set { rot[j] = newValue }
    }

    static func base() -> Pose {
        var p = Pose()
        p[.shoulderL] = [0.04, 0, 0.2]
        p[.shoulderR] = [0.04, 0, -0.2]
        p[.elbowL] = [-0.2, 0, 0]
        p[.elbowR] = [-0.2, 0, 0]
        return p
    }

    /// write a left-side value and its mirror on the right
    mutating func both(_ l: Joint, _ r: Joint, _ v: SIMD3<Float>) {
        self[l] = v
        self[r] = SIMD3(v.x, -v.y, -v.z)
    }

    /// point both arms at two spots and stretch them to reach
    mutating func hold(_ s: ShapeParams, left l: SIMD3<Float>, right r: SIMD3<Float>) {
        let a = Reach.solve(s, left: true, to: l)
        let b = Reach.solve(s, left: false, to: r)
        self[.shoulderL] = a.shoulder
        self[.elbowL] = a.elbow
        self[.shoulderR] = b.shoulder
        self[.elbowR] = b.elbow
        reach = max(a.k, b.k)
    }

    /// blend a clip's output over this pose by weight w
    mutating func blend(_ c: ClipOut, _ w: Float) {
        for (j, v) in c.rot { self[j] = lerp3(self[j], v, w) }
        if let v = c.lift { lift += (v - lift) * w }
        if let v = c.squash { squash += (v - squash) * w }
        if let v = c.reach { reach += (v - reach) * w }
    }
}

/// What a clip writes: only the joints it cares about.
struct ClipOut {
    var rot: [Joint: SIMD3<Float>] = [:]
    var lift: Float?
    var squash: Float?
    var reach: Float?

    subscript(_ j: Joint) -> SIMD3<Float> {
        get { rot[j] ?? .zero }
        set { rot[j] = newValue }
    }

    mutating func both(_ l: Joint, _ r: Joint, _ v: SIMD3<Float>) {
        rot[l] = v
        rot[r] = SIMD3(v.x, -v.y, -v.z)
    }

    mutating func hold(_ s: ShapeParams, left l: SIMD3<Float>, right r: SIMD3<Float>) {
        let a = Reach.solve(s, left: true, to: l)
        let b = Reach.solve(s, left: false, to: r)
        rot[.shoulderL] = a.shoulder
        rot[.elbowL] = a.elbow
        rot[.shoulderR] = b.shoulder
        rot[.elbowR] = b.elbow
        reach = max(a.k, b.k)
    }
}

/// Point an arm straight at a spot (body space) and say how much it has to stretch: the
/// rubber-hose arms of cartoon mascots.
enum Reach {
    static let armLength: Float = 0.172

    static func solve(_ s: ShapeParams, left: Bool, to t: SIMD3<Float>) -> (shoulder: SIMD3<Float>, elbow: SIMD3<Float>, k: Float) {
        let side: Float = left ? 1 : -1
        var d = SIMD3<Float>(t.x - s.shoulderX * side, t.y - s.shoulderY, t.z)
        let len = simd_length(d)
        d /= max(len, 1e-4)
        let c = asin(min(max(d.x, -1), 1))
        let cc = max(1e-3, cos(c))
        let a = atan2(-d.z / cc, -d.y / cc)
        return ([a, 0, c], [-0.12, 0, 0], len / armLength)
    }
}

// MARK: - Clips

struct ClipCtx {
    let params: ShapeParams
    let busy: Bool        // a gesture is already playing (talk and listen hold back)
    let badgeX: Float     // which side the progress badge is pinned on
}

enum ClipEvent { case confetti, zzz }
enum PropKind: String, CaseIterable { case binoculars, newspaper, cash, phone }

struct Clip {
    var dur: Float
    var loop = false
    var env: (Float, Float) = (0.15, 0.8)
    var face: Expr?
    var mouth: Mouth?
    var prop: PropKind?
    var events: [(Float, ClipEvent)] = []
    var fn: (_ u: Float, _ t: Float, _ p: inout ClipOut, _ ctx: ClipCtx) -> Void
}

let layeredClips: Set<String> = ["talk", "listen"]

let clips: [String: Clip] = {
    var c: [String: Clip] = [:]
    c["wave"] = Clip(dur: 2.4, env: (0.12, 0.82), face: .happy) { _, t, p, _ in
        let w = sin(t * 11)
        p[.shoulderL] = [-0.2, 0, 2.6 + w * 0.12]
        p[.elbowL] = [0, 0, 0.5 + w * 0.45]
        p[.handL] = [0, 0, w * 0.3]
        p[.body] = [0, 0.12, -0.08]
        p[.face] = [0, 0.15, -0.1]
    }
    c["thumbsUp"] = Clip(dur: 2.2, env: (0.15, 0.8), face: .wink) { _, _, p, _ in
        p[.shoulderR] = [-1.3, 0, -0.15]
        p[.elbowR] = [-0.9, 0, 0]
        p[.handR] = [0, -1.4, 0]
        p[.body] = [0, -0.1, 0.06]
        p[.face] = [0, -0.1, 0.1]
    }
    c["yes"] = Clip(dur: 1.5, env: (0.1, 0.85), face: .happy) { _, t, p, _ in
        p[.body] = [0.12 * sin(t * 13), 0, 0]
        p[.face] = [0.2 * sin(t * 13), 0, 0]
    }
    c["no"] = Clip(dur: 1.5, env: (0.1, 0.85), face: .sad) { _, t, p, _ in
        p[.body] = [0.04, 0.3 * sin(t * 12), 0]
        p[.face] = [0, 0.25 * sin(t * 12), 0]
    }
    c["point"] = Clip(dur: 2.6, env: (0.15, 0.82), face: .happy, mouth: .smile) { _, _, p, ctx in
        // points at its own progress badge, across the body
        let right = ctx.badgeX < 0
        let k: Float = right ? 1 : -1
        p[right ? .shoulderL : .shoulderR] = [-0.7, 0, -0.55 * k]
        p[right ? .elbowL : .elbowR] = [-1.5, 0, 0]
        p[.face] = [0.3, -0.25 * k, 0]
        p[.body] = [0.08, 0, 0]
    }
    c["shrug"] = Clip(dur: 1.8, env: (0.15, 0.78), face: .think) { _, _, p, _ in
        p.both(.shoulderL, .shoulderR, [0.1, 0, 0.8])
        p.both(.elbowL, .elbowR, [-1.3, 0, 0])
        p[.body] = [0, 0, 0.08]
        p[.face] = [0, 0, 0.18]
        p.squash = -0.05
    }
    c["think"] = Clip(dur: 3.0, env: (0.15, 0.82), face: .think) { _, _, p, _ in
        p[.shoulderR] = [-1.0, 0, 0.35]
        p[.elbowR] = [-2.2, 0, 0]
        p[.shoulderL] = [-0.4, 0, -0.3]
        p[.elbowL] = [-1.4, 0, 0]
        p[.face] = [-0.08, 0.14, 0.12]
        p[.body] = [0, 0.1, 0.04]
    }
    c["celebrate"] = Clip(dur: 2.6, env: (0.08, 0.85), face: .happy, mouth: .grin, events: [(0.35, .confetti)]) { u, t, p, _ in
        let crouch: Float = u < 0.2 ? smooth(u / 0.2) : u < 0.3 ? 1 - (u - 0.2) / 0.1 : 0
        let jump = max(0, sin(Float.pi * clamp((u - 0.26) / 0.34, 0, 1)))
        p.lift = 0.2 * jump
        p.squash = 0.22 * crouch - 0.12 * jump
        p.both(.hipL, .hipR, [-0.4 * crouch, 0, 0.1 * jump])
        p.both(.kneeL, .kneeR, [0.8 * crouch, 0, 0])
        let pump = sin(t * 14) * 0.15
        p[.shoulderL] = [-0.1, 0, 2.6 + pump]
        p[.shoulderR] = [-0.1, 0, -2.6 - pump]
        p.both(.elbowL, .elbowR, [-0.2, 0, 0])
        p[.face] = [-0.12, 0, 0]
    }
    c["dance"] = Clip(dur: 4.0, loop: true, face: .happy, mouth: .grin) { _, t, p, _ in
        let b = t * 2 * .pi * 2
        let s = sin(b / 2)
        p[.body] = [0, 0.25 * s, 0.14 * s]
        p.squash = 0.06 * abs(sin(b))
        p.both(.kneeL, .kneeR, [0.3 + 0.2 * sin(b), 0, 0])
        p.both(.hipL, .hipR, [-0.15 - 0.1 * sin(b), 0, 0.06])
        p[.shoulderL] = [-0.6 - 0.6 * s, 0, 0.7 + 1.0 * max(0, s)]
        p[.shoulderR] = [-0.6 + 0.6 * s, 0, -0.7 - 1.0 * max(0, -s)]
        p.both(.elbowL, .elbowR, [-1.2, 0, 0])
        p[.face] = [0.1 * sin(b), 0.15 * s, 0.12 * s]
    }
    c["sad"] = Clip(dur: 2.8, env: (0.2, 0.8), face: .sad) { _, _, p, _ in
        p[.body] = [0.22, 0, 0]
        p[.face] = [0.3, 0, 0.1]
        p.both(.shoulderL, .shoulderR, [0.1, 0, 0.06])
        p.squash = 0.06
    }
    c["stretch"] = Clip(dur: 3.0, env: (0.2, 0.8), face: .sleepy, mouth: .o) { _, _, p, _ in
        p[.shoulderL] = [-0.2, 0, 2.9]
        p[.shoulderR] = [-0.2, 0, -2.9]
        p.both(.elbowL, .elbowR, [0, 0, 0])
        p[.body] = [-0.12, 0, 0]
        p[.face] = [-0.2, 0, 0]
        p.squash = -0.12
        p.both(.ankleL, .ankleR, [0.4, 0, 0])
    }
    c["checkPhone"] = Clip(dur: 2.6, env: (0.15, 0.82), face: .focus, prop: .phone) { _, _, p, ctx in
        let ph = ctx.params.spots.phone.v3
        p.hold(ctx.params, left: ph + [0.04, 0, 0], right: ph - [0.04, 0, 0])
        p[.face] = [0.45, 0, 0]
        p[.body] = [0.08, 0, 0]
    }
    c["bow"] = Clip(dur: 2.2, env: (0.18, 0.8), face: .happy, mouth: .smile) { _, _, p, _ in
        p[.body] = [0.55, 0, 0]
        p[.face] = [0.2, 0, 0]
        p[.shoulderR] = [-0.5, 0, 0.4]
        p[.elbowR] = [-1.5, 0, 0]
    }
    c["flex"] = Clip(dur: 2.4, env: (0.15, 0.82), face: .focus, mouth: .grin) { _, t, p, _ in
        let pulse = sin(t * 9) * 0.08
        p[.shoulderL] = [0, 0, 1.5]
        p[.shoulderR] = [0, 0, -1.5]
        p[.elbowL] = [0, 0, 1.8 + pulse]
        p[.elbowR] = [0, 0, -1.8 - pulse]
        p.squash = -0.06
    }
    c["sleep"] = Clip(dur: 6, loop: true, face: .sleepy, mouth: .flat, events: [(0.1, .zzz), (0.45, .zzz), (0.8, .zzz)]) { _, t, p, _ in
        // sits down; foot planting lowers it onto the surface
        p.both(.hipL, .hipR, [-1.5, 0, 0.15])
        p.both(.kneeL, .kneeR, [0.1, 0, 0])
        p[.body] = [0.12 + sin(t * 1.4) * 0.03, 0, 0.06]
        p[.face] = [0.3, 0, 0.18]
        p.both(.shoulderL, .shoulderR, [-0.3, 0, 0.25])
        p.squash = 0.04 * sin(t * 1.4)
    }
    c["boop"] = Clip(dur: 0.8, env: (0.1, 0.6), face: .surprised) { _, _, p, _ in
        p[.body] = [-0.18, 0, 0]
        p[.face] = [-0.15, 0, 0]
        p[.shoulderL] = [-0.4, 0, 0.9]
        p[.shoulderR] = [-0.4, 0, -0.9]
    }
    c["talk"] = Clip(dur: 3, loop: true) { _, t, p, ctx in
        if ctx.busy { return }
        p[.shoulderR] = [-0.8 - 0.25 * sin(t * 3), 0, -0.3]
        p[.elbowR] = [-1.0 - 0.3 * sin(t * 4.3), 0, 0]
        p[.shoulderL] = [-0.4 * max(0, sin(t * 2.1 + 1)), 0, 0.3]
        p[.body] = [0.04 * sin(t * 7), 0.06 * sin(t * 1.3), 0]
        p.squash = 0.025 * sin(t * 9)
    }
    c["listen"] = Clip(dur: 3, loop: true, face: .listen) { _, _, p, ctx in
        p[.face] = [0.05, 0.1, 0.22]
        if ctx.busy { return }
        p[.body] = [0.06, 0, 0.08]
    }
    c["lookAround"] = Clip(dur: 3.0, env: (0.1, 0.9)) { u, _, p, _ in
        p[.face] = [0.05, 0.5 * sin(u * 2 * .pi), 0]
        p[.body] = [0, 0.25 * sin(u * 2 * .pi), 0]
    }
    c["yawn"] = Clip(dur: 2.6, env: (0.2, 0.8), face: .sleepy, mouth: .o) { _, _, p, _ in
        p[.shoulderL] = [-0.3, 0, 1.6]
        p[.shoulderR] = [-0.3, 0, -1.6]
        p[.elbowL] = [0, 0, 1.3]
        p[.elbowR] = [0, 0, -1.3]
        p[.face] = [-0.2, 0, 0]
        p.squash = -0.1
    }
    c["spin"] = Clip(dur: 1.6, env: (0.001, 0.999), face: .happy, mouth: .grin) { u, _, p, _ in
        p[.body] = [0, 2 * .pi * smooth(u), 0]
        p.lift = 0.08 * sin(.pi * u)
        p[.shoulderL] = [-0.1, 0, 1.3]
        p[.shoulderR] = [-0.1, 0, -1.3]
    }
    c["jump"] = Clip(dur: 1.2, env: (0.05, 0.9), face: .surprised, mouth: .grin) { u, _, p, _ in
        let crouch: Float = u < 0.25 ? smooth(u / 0.25) : u < 0.33 ? 1 - (u - 0.25) / 0.08 : 0
        let air = max(0, sin(Float.pi * clamp((u - 0.3) / 0.45, 0, 1)))
        let land: Float = u > 0.75 ? sin(Float.pi * clamp((u - 0.75) / 0.2, 0, 1)) : 0
        p.lift = 0.28 * air
        p.squash = 0.25 * crouch - 0.15 * air + 0.2 * land
        p.both(.kneeL, .kneeR, [0.9 * crouch, 0, 0])
        p.both(.hipL, .hipR, [-0.45 * crouch, 0, 0.15 * air])
        p[.shoulderL] = [-0.2, 0, 0.4 + 1.6 * air]
        p[.shoulderR] = [-0.2, 0, -0.4 - 1.6 * air]
    }
    return c
}()

/// The Moves tab, in order.
let moveButtons: [(String, String)] = [
    ("wave", "Wave"), ("dance", "Dance"), ("thumbsUp", "Thumbs up"), ("celebrate", "Celebrate"), ("spin", "Spin"), ("jump", "Jump"),
    ("point", "Show progress"), ("think", "Think"), ("shrug", "Shrug"), ("flex", "Flex"), ("stretch", "Stretch"), ("bow", "Bow"),
    ("checkPhone", "Check phone"), ("lookAround", "Look around"), ("yawn", "Yawn"), ("yes", "Nod"), ("no", "Shake head"), ("sleep", "Sleep"),
]

// MARK: - Faces

enum Expr: String { case neutral, happy, love, surprised, dizzy, oof, sleepy, sad, focus, think, wink, listen, squint }
enum Glyph: String { case happy, love, dizzy, oof }
enum Mouth: String { case grin, talk, smile, smallsmile, frown, o, osmall, wave, side, flat }

/// lid: 0 open, 1 closed, for the eye on the right (-X) then the left (+X);
/// brows: lift and inner tilt (+ = worried); glyph replaces the eyes with a printed shape.
struct ExprLook {
    var lid: (Float, Float) = (0.12, 0.12)
    var glyph: Glyph?
    var browY: Float = 0
    var tilt: Float = 0
    var pupil: Float = 1
    var mouth: Mouth = .smallsmile
    var browAsym: Float = 0
}

let expressions: [Expr: ExprLook] = [
    .neutral: ExprLook(),
    .happy: ExprLook(glyph: .happy, browY: 0.01, mouth: .grin),
    .love: ExprLook(glyph: .love, browY: 0.012, tilt: 0.1, mouth: .smile),
    .surprised: ExprLook(lid: (0, 0), browY: 0.022, tilt: 0.05, pupil: 0.7, mouth: .o),
    .dizzy: ExprLook(glyph: .dizzy, browY: 0.006, tilt: 0.2, mouth: .wave),
    .oof: ExprLook(glyph: .oof, browY: -0.004, tilt: -0.3, mouth: .o),
    .sleepy: ExprLook(lid: (0.72, 0.72), browY: -0.006, mouth: .flat),
    .sad: ExprLook(lid: (0.35, 0.35), browY: 0.006, tilt: 0.45, pupil: 1.05, mouth: .frown),
    .focus: ExprLook(lid: (0.3, 0.3), browY: -0.004, tilt: -0.18, mouth: .flat),
    .think: ExprLook(lid: (0.3, 0.12), browY: 0.004, tilt: -0.15, mouth: .side, browAsym: 0.016),
    .wink: ExprLook(lid: (1, 0.08), browY: 0.008, mouth: .grin),
    .listen: ExprLook(lid: (0, 0), browY: 0.014, tilt: 0.1, pupil: 1.15, mouth: .osmall),
    .squint: ExprLook(lid: (0.6, 0.6), browY: -0.004, tilt: -0.2, mouth: .flat),
]

// MARK: - Maths

@inline(__always) func clamp(_ v: Float, _ a: Float, _ b: Float) -> Float { min(max(v, a), b) }
@inline(__always) func smooth(_ u: Float) -> Float { let c = clamp(u, 0, 1); return c * c * (3 - 2 * c) }
@inline(__always) func damp(_ a: Float, _ b: Float, _ k: Float, _ dt: Float) -> Float { a + (b - a) * (1 - exp(-k * dt)) }
@inline(__always) func envelope(_ u: Float, _ a: Float, _ b: Float) -> Float { smooth(u / a) * (1 - smooth((u - b) / (1 - b))) }
@inline(__always) func lerp3(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ t: Float) -> SIMD3<Float> { a + (b - a) * t }

/// Euler XYZ (three.js order) to a quaternion
@inline(__always) func euler(_ v: SIMD3<Float>) -> simd_quatf {
    simd_quatf(angle: v.x, axis: [1, 0, 0]) * simd_quatf(angle: v.y, axis: [0, 1, 0]) * simd_quatf(angle: v.z, axis: [0, 0, 1])
}
