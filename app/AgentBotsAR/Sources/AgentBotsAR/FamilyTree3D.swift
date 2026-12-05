import RealityKit
import SwiftUI
import UIKit

// The family tree as a thing in the room: a small sculpture beside the colony. Its root is the
// colony itself (its ENS name); founders and immigrants branch off the root, and each child grows a
// level above its parent and further out, like a crown, so its shape is the ENS namespace: an
// agent's name is its path up the tree (child.parent.agentoscolony.eth). Living agents are balls
// in their own colour; the dead are grey glass. It turns slowly so every branch comes round; point
// at a ball and it stops, and the tag shows the agent's full name; pinch it to open the agent's card.

@MainActor
final class FamilyTree3D {
    /// placed in the room by the stage
    let root = Entity()
    private let turntable = Entity()
    private let base: ModelEntity
    private let baseTag = Label3D()
    private var nodes: [String: Node] = [:]
    private var byEntity: [ObjectIdentifier: String] = [:]
    private var rootName = "the colony"
    private var spin: Float = 0
    private(set) var hovered: String?
    private var built = false

    /// the size of a level (metres): how much higher a generation stands, and how much further out
    private let level: Float = 0.085
    private let ring: Float = 0.06
    private let ball: Float = 0.012

    var isOpen = false {
        didSet { root.isEnabled = isOpen }
    }

    @MainActor
    private final class Node {
        let name: String
        let ball: ModelEntity
        let branch: ModelEntity
        let tag = Label3D()
        var parent: String?
        var alive = true
        var gen = 0
        var ens: String?
        var color: UIColor = .gray
        var at: SIMD3<Float> = .zero
        var target: SIMD3<Float> = .zero
        var grow: Float = 0

        init(name: String, ball: ModelEntity, branch: ModelEntity) {
            self.name = name
            self.ball = ball
            self.branch = branch
        }
    }

    init() {
        // the root: a dark disc on the desk with the colony's name over it
        base = ModelEntity(mesh: .generateCylinder(height: 0.008, radius: 0.045), materials: [SimpleMaterial(color: UIColor(white: 0.12, alpha: 1), roughness: 0.6, isMetallic: false)])
        base.position = [0, 0.004, 0]
        turntable.addChild(base)
        turntable.addChild(baseTag.entity)
        root.addChild(turntable)
        root.isEnabled = false
    }

    /// the agent a ball belongs to, for pointing and pinching
    func agent(of e: Entity) -> String? { byEntity[ObjectIdentifier(e)] }

    /// The colony changed: lay the tree out again. Kept: every living agent, every ancestor of one,
    /// and the six most recent deaths besides (older dead lines are trimmed so it stays readable).
    func sync(_ agents: [ColonyAgent], colony: String) {
        rootName = colony
        let named = Dictionary(agents.map { ($0.name, $0) }, uniquingKeysWith: { a, _ in a })
        var keep = Set<String>()
        for a in agents where a.alive {
            var n: String? = a.name
            while let x = n, let ag = named[x], !keep.contains(x) {
                keep.insert(x)
                n = ag.parents.first
            }
        }
        let recentDead = agents.filter { !$0.alive }.sorted { ($0.died ?? .distantPast) > ($1.died ?? .distantPast) }.prefix(6)
        for a in recentDead { keep.insert(a.name) }
        let shown = agents.filter { keep.contains($0.name) }
        let parentOf: [String: String] = Dictionary(uniqueKeysWithValues: shown.compactMap { a in
            a.parents.first.flatMap { keep.contains($0) ? (a.name, $0) : nil }
        })

        // a radial tree: each subtree gets a slice of the circle in proportion to its leaves
        var children: [String: [ColonyAgent]] = [:]
        for a in shown { children[parentOf[a.name] ?? "", default: []].append(a) }
        for k in children.keys { children[k]!.sort { ($0.born ?? .distantPast) < ($1.born ?? .distantPast) } }
        var leaves: [String: Int] = [:]
        func count(_ n: String) -> Int {
            let c = (children[n] ?? []).reduce(0) { $0 + count($1.name) }
            leaves[n] = max(1, c)
            return max(1, c)
        }
        _ = count("")
        var place: [String: SIMD3<Float>] = [:]
        func lay(_ n: String, depth: Int, from a0: Float, to a1: Float) {
            let kids = children[n] ?? []
            let total = Float(kids.reduce(0) { $0 + (leaves[$1.name] ?? 1) })
            var a = a0
            for k in kids {
                let share = (a1 - a0) * Float(leaves[k.name] ?? 1) / max(1, total)
                let mid = a + share / 2
                let d = Float(depth + 1)
                place[k.name] = [ring * d * sin(mid), 0.03 + level * d, ring * d * cos(mid)]
                lay(k.name, depth: depth + 1, from: a, to: a + share)
                a += share
            }
        }
        lay("", depth: 0, from: 0, to: 2 * .pi)

        // gone from the tree: remove; new: grow in (all at once the first time)
        for (name, node) in nodes where place[name] == nil {
            node.ball.removeFromParent()
            node.branch.removeFromParent()
            node.tag.entity.removeFromParent()
            byEntity[ObjectIdentifier(node.ball)] = nil
            nodes[name] = nil
        }
        for a in shown {
            guard let p = place[a.name] else { continue }
            let isNew = nodes[a.name] == nil
            let node = nodes[a.name] ?? makeNode(a.name)
            node.parent = parentOf[a.name]
            node.gen = a.gen
            node.ens = a.ens
            node.color = UIColor(hex: a.tintHex)
            node.target = p
            if isNew { node.at = p }
            if !built { node.grow = 1 }
            if node.alive != a.alive || node.ball.model?.materials.isEmpty != false {
                node.alive = a.alive
                paint(node)
            }
        }
        built = true
    }

    private func makeNode(_ name: String) -> Node {
        let sphere = ModelEntity(mesh: .generateSphere(radius: ball), materials: [])
        sphere.components.set(CollisionComponent(shapes: [.generateSphere(radius: ball * 1.8)]))
        let branch = ModelEntity(mesh: .generateCylinder(height: 1, radius: 0.0022), materials: [SimpleMaterial(color: UIColor(white: 0.16, alpha: 1), roughness: 0.7, isMetallic: false)])
        turntable.addChild(branch)
        turntable.addChild(sphere)
        let node = Node(name: name, ball: sphere, branch: branch)
        turntable.addChild(node.tag.entity)
        // a newborn grows out of its parent
        node.grow = 0
        nodes[name] = node
        byEntity[ObjectIdentifier(sphere)] = name
        return node
    }

    private func paint(_ node: Node) {
        if node.alive {
            node.ball.model?.materials = [SimpleMaterial(color: node.color, roughness: 0.35, isMetallic: false)]
            node.ball.components.remove(OpacityComponent.self)
        } else {
            node.ball.model?.materials = [SimpleMaterial(color: UIColor(white: 0.62, alpha: 1), roughness: 0.2, isMetallic: false)]
            node.ball.components.set(OpacityComponent(opacity: 0.45))
        }
    }

    /// the ball the pointer is on (nil: none); the tree stops turning while you look at one
    func hover(_ name: String?) { hovered = name }

    /// every frame: turn, move toward the layout, grow the newborn, lay the branches, size the tags
    func update(dt: Float, labelScale: (SIMD3<Float>) -> Float) {
        guard isOpen else { return }
        if hovered == nil { spin += dt * 0.15 }
        turntable.orientation = simd_quatf(angle: spin, axis: [0, 1, 0])
        let k = 1 - exp(-6 * dt)
        for node in nodes.values {
            node.at += (node.target - node.at) * k
            if node.grow < 1 { node.grow = min(1, node.grow + dt / 0.7) }
        }
        for node in nodes.values {
            let from = node.parent.flatMap { nodes[$0]?.at } ?? SIMD3<Float>(0, 0.008, 0)
            // a newborn slides out along its branch from its parent, and swells with a bounce
            let g = node.grow, ease = 1 - (1 - g) * (1 - g)
            let at = from + (node.at - from) * ease
            let c: Float = 1.8, x = g - 1
            node.ball.position = at
            node.ball.scale = SIMD3(repeating: max(0.01, 1 + (c + 1) * x * x * x + c * x * x))
            let d = at - from
            let len = simd_length(d)
            node.branch.isEnabled = len > 0.002
            if len > 0.002 {
                node.branch.position = from + d / 2
                node.branch.orientation = simd_quatf(from: [0, 1, 0], to: d / len)
                node.branch.scale = [1, len, 1]
            }
            // tags on the living (and on whatever you point at): name, and its generation
            let pointed = hovered == node.name
            node.tag.visible = (node.alive || pointed) && g > 0.6
            if node.tag.visible {
                let name = pointed ? (node.ens ?? node.name) : node.name
                let detail = node.alive ? "Gen \(node.gen)" : "died"
                node.tag.set("\(name)|\(detail)|\(node.alive)") { NameTag(name: name, detail: detail, color: Color(uiColor: node.alive ? node.color : .gray)) }
            }
            node.tag.entity.position = at + [0, ball * 1.6 + node.tag.height / 2, 0]
            node.tag.update(dt: dt, metresPerPoint: labelScale(node.ball.position(relativeTo: nil)) * 0.8)
        }
        baseTag.visible = true
        baseTag.set("root|\(rootName)") { NameTag(name: rootName, detail: "root", color: .black) }
        baseTag.entity.position = [0, 0.02 + baseTag.height / 2, 0]
        baseTag.update(dt: dt, metresPerPoint: labelScale(base.position(relativeTo: nil)) * 0.8)
    }
}
