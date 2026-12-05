import RealityKit
import SwiftUI
import UIKit

// What a death and a birth look like in the room beyond the characters themselves: the ghost that
// leaves a body, the gravestone left where it fell, and the pulse on the floor when a newcomer
// arrives (out of a gravestone, when there is one: a death followed by a birth reads as a rebirth).

/// a white, see-through copy of a body that floats up, swaying, and fades
@MainActor
final class Ghost {
    let entity: Entity
    private let start: SIMD3<Float>
    private let rise: Float
    private var age: Float = 0
    private let life: Float = 2.2

    /// `upright`: the body's transform before it fell; `height`: the body's height in metres
    init(of model: Entity, upright: Transform, height: Float) {
        entity = model.clone(recursive: true)
        Agent.recolor(entity) { _ in UIColor(white: 0.97, alpha: 1) }
        // a ghost can't be pointed at or picked up
        func untouchable(_ e: Entity) {
            e.components.remove(CollisionComponent.self)
            for c in e.children { untouchable(c) }
        }
        untouchable(entity)
        entity.transform = upright
        start = upright.translation
        rise = height * 2.4
        entity.components.set(OpacityComponent(opacity: 0.7))
    }

    /// false once it has gone
    func update(_ dt: Float) -> Bool {
        age += dt
        let u = min(1, age / life)
        let up = 1 - (1 - u) * (1 - u)
        entity.position = start + [sin(age * 4.5) * 0.05 * rise, rise * up, 0]
        entity.components.set(OpacityComponent(opacity: 0.7 * (1 - u * u)))
        guard u < 1 else {
            entity.removeFromParent()
            return false
        }
        return true
    }
}

/// a rounded grey stone with the dead agent's name, standing where it fell; a newcomer of the same
/// kind bursts out of it (the stone shakes, then goes)
@MainActor
final class Gravestone {
    let entity = Entity()
    /// the dead agent's species shape, so its own kind is reborn here first
    let shape: String
    let slot: Int?
    let spot: SIMD3<Float>
    let made: Float
    private(set) var claimed = false
    private(set) var gone = false
    private let body = Entity()
    private var rise: Float = 0
    private var shakeSince: Float?
    private var sinkSince: Float?
    /// how long an unclaimed stone stays before it sinks away
    private let keep: Float = 75

    init(name: String, cause: String, shape: String, slot: Int?, at spot: SIMD3<Float>, yaw: Float, height h: Float, now: Float) {
        self.shape = shape
        self.slot = slot
        self.spot = spot
        made = now
        let w = h * 0.55, sh = h * 0.72, d = h * 0.11
        // symmetric, so it doesn't matter which way up the extrusion comes out
        let path = Path(roundedRect: CGRect(x: CGFloat(-w / 2), y: CGFloat(-sh / 2), width: CGFloat(w), height: CGFloat(sh)), cornerRadius: CGFloat(w * 0.42), style: .continuous)
        var o = MeshResource.ShapeExtrusionOptions()
        o.extrusionMethod = .linear(depth: d)
        o.chamferRadius = d * 0.25
        let mesh = (try? MeshResource(extruding: path, extrusionOptions: o)) ?? .generateBox(size: [w, sh, d], cornerRadius: d * 0.3)
        let stone = ModelEntity(mesh: mesh, materials: [SimpleMaterial(color: UIColor(white: 0.6, alpha: 1), roughness: 0.95, isMetallic: false)])
        let b = mesh.bounds
        // its lower corners a little into the ground, so it stands like a real stone
        stone.position = [-b.center.x, -b.min.y - sh * 0.1, -b.center.z]
        body.addChild(stone)
        if let img = FaceArt.epitaph(name: name, cause: cause), let tex = try? TextureResource(image: img, options: .init(semantic: .color)) {
            var m = UnlitMaterial()
            m.color = .init(tint: .white, texture: .init(tex))
            m.blending = .transparent(opacity: .init(floatLiteral: 1))
            let tw = w * 0.86
            let words = ModelEntity(mesh: .generatePlane(width: tw, height: tw * 1.25), materials: [m])
            words.position = [0, sh * 0.45, b.max.z - b.center.z + 0.0008]
            body.addChild(words)
        }
        entity.addChild(body)
        entity.position = spot
        entity.orientation = simd_quatf(angle: yaw, axis: [0, 1, 0])
        body.scale = [1, 0.001, 1]
    }

    /// a newcomer is coming out of it: it shakes, then goes (after `burstAfter`)
    func claim(now: Float) {
        claimed = true
        shakeSince = now
    }
    static let burstAfter: Float = 0.7

    func update(_ dt: Float, now: Float) {
        guard !gone else { return }
        // it rises out of the ground with a small overshoot
        if rise < 1 {
            rise = min(1, rise + dt / 0.55)
            let k = rise - 1, c: Float = 1.8
            body.scale = [1, max(0.001, 1 + (c + 1) * k * k * k + c * k * k), 1]
        }
        if let s = shakeSince {
            let u = now - s
            body.orientation = simd_quatf(angle: sin(u * 55) * 0.09 * min(1, u / 0.3), axis: [0, 0, 1])
            if u >= Self.burstAfter { finish() }
        } else if sinkSince == nil, now - made > keep {
            sinkSince = now
        }
        if let s = sinkSince {
            let u = min(1, (now - s) / 1.2)
            body.scale = [1, max(0.001, 1 - u), 1]
            if u >= 1 { finish() }
        }
    }

    func finish() {
        gone = true
        entity.removeFromParent()
    }
}

/// a ring on the floor that spreads out and fades: something arrived here
@MainActor
final class RingPulse {
    let entity: ModelEntity
    private var age: Float = 0
    private let from: Float, to: Float
    private let life: Float = 0.9

    init(material: RealityKit.Material, at p: SIMD3<Float>, from: Float, to: Float) {
        entity = ModelEntity(mesh: .generatePlane(width: 1, depth: 1), materials: [material])
        entity.position = p + [0, 0.003, 0]
        entity.scale = [from, 1, from]
        self.from = from
        self.to = to
    }

    func update(_ dt: Float) -> Bool {
        age += dt
        let u = min(1, age / life)
        let s = from + (to - from) * (1 - (1 - u) * (1 - u))
        entity.scale = [s, 1, s]
        entity.components.set(OpacityComponent(opacity: 1 - u))
        guard u < 1 else {
            entity.removeFromParent()
            return false
        }
        return true
    }
}
