import Combine
import RealityKit
import SwiftUI
import UIKit

// Windows the visionOS way, on an iPhone. visionOS puts SwiftUI straight onto 3D surfaces;
// iOS can't, so each window is a live SwiftUI view kept out of sight (behind the camera view)
// and captured into a texture on a plane that stands in the room: a fixed physical size, true
// perspective, drawn in the same frame as the camera so it never slides. It's captured again
// only when what it shows changes. Pinches, taps and fingertips are traced onto the plane and
// mapped back to the button underneath. There is no cursor: the thing you point at glows, and
// the glow is a 3D highlight laid over the button, so pointing never re-captures a window.

/// What the pointer is over inside one window, and the buttons it can press.
@MainActor
final class GazeTarget: ObservableObject {
    struct Button {
        /// the button's own shape
        let rect: CGRect
        /// where it can be pressed: at least 60 x 60 pt, as visionOS's hit regions
        let hit: CGRect
        let radius: CGFloat
        let action: () -> Void
    }

    @Published var hoveredID: String?
    private(set) var buttons: [String: Button] = [:]

    func register(_ id: String, _ rect: CGRect, radius: CGFloat, _ action: @escaping () -> Void) {
        let w = max(rect.width, 60), h = max(rect.height, 60)
        let hit = CGRect(x: rect.midX - w / 2, y: rect.midY - h / 2, width: w, height: h).insetBy(dx: -4, dy: -4)
        buttons[id] = Button(rect: rect, hit: hit, radius: radius, action: action)
    }

    func remove(_ id: String) { buttons[id] = nil }

    /// the button under a point (in the window's own coordinates): one whose own shape it's on
    /// (the smallest), or else the nearest whose hit region it's in
    func buttonID(at p: CGPoint) -> String? {
        func area(_ r: CGRect) -> CGFloat { r.width * r.height }
        func distance(_ r: CGRect) -> CGFloat { hypot(r.midX - p.x, r.midY - p.y) }
        if let direct = buttons.filter({ $0.value.rect.contains(p) }).min(by: { area($0.value.rect) < area($1.value.rect) }) {
            return direct.key
        }
        return buttons.filter { $0.value.hit.contains(p) }.min { distance($0.value.rect) < distance($1.value.rect) }?.key
    }

    @discardableResult
    func press(at p: CGPoint) -> Bool {
        guard let id = buttonID(at: p), let b = buttons[id] else { return false }
        b.action()
        return true
    }
}

/// A button that is pressed by a pinch, a tap or a fingertip. It isn't a UIKit button: the
/// window is a picture in 3D. Its hover glow is drawn in 3D over it (see SpatialPanel).
struct GazeButton<Label: View>: View {
    let id: String
    /// the corner radius of its shape, for the hover highlight
    let radius: CGFloat
    let action: () -> Void
    let label: Label
    @EnvironmentObject private var gaze: GazeTarget

    init(_ id: String, radius: CGFloat = 22, action: @escaping () -> Void, @ViewBuilder label: () -> Label) {
        self.id = id
        self.radius = radius
        self.action = action
        self.label = label()
    }

    var body: some View {
        label
            .environment(\.nbHovered, gaze.hoveredID == id)
            .contentShape(Rectangle())
            .background(GeometryReader { g in
                // re-registered on every layout, so the action is never stale
                let _ = gaze.register(id, g.frame(in: .named("window")), radius: radius, action)
                Color.clear
            })
            .onDisappear { gaze.remove(id) }
    }
}

extension View {
    /// a window surface: the theme's pale background in a bordered box with a hard shadow
    func glass(_ radius: CGFloat? = nil) -> some View {
        modifier(BrutalBox(fill: Theme.shared.background, radius: radius ?? Theme.shared.windowRadius))
    }
}

// MARK: - a window in the room

@MainActor
final class SpatialPanel {
    enum Mount { case wall, stand, float }

    /// a solid edge behind the picture's glass (a thin glass slab, or a widget's frame)
    struct Edge {
        var rect: CGRect
        var radius: CGFloat
        var depth: Float
        var material: RealityKit.Material
    }

    /// counts frames, so a redraw always waits for SwiftUI to apply the change first
    static var frameNo = 0
    /// how strong the 3D glow over a pointed-at button is (0 in the neobrutalist look, where the
    /// button itself presses into its shadow instead)
    static var highlightStrength: Float = 0
    /// right after a press, changes are drawn at once instead of waiting for the interval
    static var lastPress: Double = -10
    /// uncompressed, no mipmaps: re-encoding a window on every capture is what made it slow
    static let textureOptions = TextureResource.CreateOptions(semantic: .color, compression: .none, mipmapsMode: .none)

    let name: String
    let gaze = GazeTarget()
    let host: UIHostingController<AnyView>
    let size: CGSize
    let pixelScale: CGFloat
    /// the shortest time between redraws for a change of content
    let interval: Double
    /// the parts of the picture that block the pointer; the rest lets it through to what's behind
    let solid: [CGRect]
    let root = Entity()
    private let body = Entity()
    /// draw order inside this window: its picture is 0, overlays above, a portal below
    private let sortGroup = ModelSortGroup()
    let face: ModelEntity
    private let shadow: ModelEntity
    private let glow: ModelEntity
    private let highlight: ModelEntity
    private let dot: ModelEntity
    private var highlightRect: CGRect?
    private var highlightLevel: Float = 0
    private var flash: Float = 0
    private(set) var width: Float = 0.5
    var aspect: Float { Float(size.height / size.width) }
    var height: Float { width * aspect }

    private var texture: TextureResource?
    private var dirtyFrame: Int?
    private var hoverFrame: Int?
    /// the frame it opened in, until its picture has been drawn since: it stays hidden till then,
    /// so it never shows an empty picture (its black edge slab) or what it showed last time
    private var openedFrame: Int?
    /// one more drawing shortly after it opens, for content that takes a moment to settle
    private var settleAt: Double?
    /// without a shadow picture (the neobrutalist look) there is no shadow at all
    private let hasShadow: Bool
    private var renderedAt: Double = -10
    /// 0 closed, 1 open (it pops up from 94% as it opens)
    private var openAmount: Float = 0
    /// focus fading, eased separately so a change of focus never changes the window's size
    private var dimAmount: Float = 0
    private var shown: Float { openAmount * (1 - 0.45 * dimAmount) }
    private var lastOpacity: Float = -1
    private var glowLevel: Float = 0
    private var glide: (pos: SIMD3<Float>, rot: simd_quatf)?
    private var watch: [AnyCancellable] = []
    private var renders = 0
    private var drawMs: Double = 0
    private var uploadMs: Double = 0

    var isOpen = false {
        didSet { if isOpen && !oldValue { openedFrame = Self.frameNo } }
    }
    /// 0 in focus, 1 faded right back (another window has your attention)
    var dim: Float = 0
    private(set) var hasPlace = false
    private(set) var mount: Mount = .float
    var isVisible: Bool { root.isEnabled && shown > 0.3 }
    /// how visible it is right now (0 closed, 1 open and in focus)
    var opacity: Float { root.isEnabled ? shown : 0 }

    /// a point of the picture (in points) where it is in the room
    func worldPoint(ofPicturePoint p: CGPoint) -> SIMD3<Float> {
        let unit = 1 / Float(size.width)
        return face.convert(position: [Float(p.x) * unit - 0.5, aspect / 2 - Float(p.y) * unit, 0], to: nil)
    }
    /// where it's headed (it glides when it moves)
    var target: (pos: SIMD3<Float>, rot: simd_quatf) { glide ?? (pos: root.position, rot: root.orientation) }

    init<V: View>(_ name: String, size: CGSize, pixelScale: CGFloat = 2, interval: Double = 0.5, solid: [CGRect]? = nil,
                  edge: Edge? = nil, shadowImage: CGImage?, glowImage: CGImage?, watching: [ObservableObjectPublisher], @ViewBuilder content: () -> V) {
        self.name = name
        self.size = size
        self.pixelScale = pixelScale
        self.interval = interval
        self.solid = solid ?? [CGRect(origin: .zero, size: size)]
        let view = content()
            .frame(width: size.width, height: size.height)
            .coordinateSpace(name: "window")
            .environmentObject(gaze)
            .environmentObject(Theme.shared)
            .environment(\.colorScheme, .dark)
        host = UIHostingController(rootView: AnyView(view))
        host.view.backgroundColor = .clear
        host.safeAreaRegions = []
        host.view.frame = CGRect(origin: .zero, size: size)
        host.view.isUserInteractionEnabled = false

        // everything under `body` is in window units: 1 = the picture's width (scaled to metres)
        let aspect = Float(size.height / size.width)
        face = ModelEntity(mesh: .generatePlane(width: 1, height: aspect), materials: [Self.invisible])
        face.name = "panel-\(name)"
        face.components.set(CollisionComponent(shapes: [.generateBox(width: 1, height: aspect, depth: 0.01)]))
        hasShadow = shadowImage != nil
        shadow = ModelEntity(mesh: .generatePlane(width: 1, height: 1), materials: [Self.sprite(shadowImage)])
        shadow.isEnabled = false
        glow = ModelEntity(mesh: .generatePlane(width: 1, height: 1), materials: [Self.overlay(glowImage)])
        glow.isEnabled = false
        highlight = ModelEntity(mesh: .generatePlane(width: 1, height: 1), materials: [Self.overlay(nil)])
        highlight.isEnabled = false
        // the hand's pointer on the window: a small soft disc, like visionOS's trackpad pointer
        dot = ModelEntity(mesh: .generatePlane(width: 1, height: 1, cornerRadius: 0.5), materials: [Self.overlay(nil, opacity: 0.6)])
        dot.isEnabled = false
        // the picture first, then what's laid over it, in that order: the overlays don't write
        // depth, so they can never cut a hole in the window (that blanked the buttons out)
        face.components.set(ModelSortGroupComponent(group: sortGroup, order: 0))
        highlight.components.set(ModelSortGroupComponent(group: sortGroup, order: 1))
        glow.components.set(ModelSortGroupComponent(group: sortGroup, order: 2))
        dot.components.set(ModelSortGroupComponent(group: sortGroup, order: 3))
        face.addChild(highlight)
        face.addChild(glow)
        face.addChild(dot)
        body.addChild(face)
        root.addChild(body)
        root.addChild(shadow)
        if let edge { addEdge(edge) }
        root.isEnabled = false

        // the store or the theme changed: redraw soon (at most every `interval`, at once after a press)
        for p in watching + [Theme.shared.objectWillChange] {
            watch.append(p.sink { [weak self] _ in MainActor.assumeIsolated { self?.dirtyFrame = Self.frameNo } })
        }
        // the pointer moved onto another button: redraw it pressed in (soon, but not every frame)
        watch.append(gaze.objectWillChange.sink { [weak self] _ in MainActor.assumeIsolated { self?.hoverFrame = Self.frameNo } })
    }

    /// for things laid over the window: drawn on top, never written into the depth buffer
    private static func overlay(_ image: CGImage?, opacity: Float = 1) -> RealityKit.Material {
        var m = UnlitMaterial(color: .white)
        if let image, let tex = try? TextureResource(image: image, options: .init(semantic: .color)) {
            m.color = .init(tint: .white, texture: .init(tex))
        }
        m.blending = .transparent(opacity: .init(floatLiteral: opacity))
        m.writesDepth = false
        return m
    }

    /// draws nothing. (UnlitMaterial(color: .clear) alone is opaque, so it draws solid black.)
    static var invisible: UnlitMaterial {
        var m = UnlitMaterial(color: .clear)
        m.blending = .transparent(opacity: .init(floatLiteral: 0))
        m.writesDepth = false
        return m
    }

    private static func sprite(_ image: CGImage?) -> RealityKit.Material {
        guard let image, let tex = try? TextureResource(image: image, options: .init(semantic: .color)) else { return invisible }
        var m = UnlitMaterial()
        m.color = .init(tint: .white, texture: .init(tex))
        m.blending = .transparent(opacity: .init(floatLiteral: 1))
        return m
    }

    /// a rounded slab behind part of the picture, so the window has an edge when you see it from the side
    private func addEdge(_ e: Edge) {
        let unit = 1 / Float(size.width)
        let w = Float(e.rect.width) * unit, h = Float(e.rect.height) * unit
        let path = Path(roundedRect: CGRect(x: CGFloat(-w / 2), y: CGFloat(-h / 2), width: CGFloat(w), height: CGFloat(h)),
                        cornerRadius: e.radius * CGFloat(unit), style: .continuous)
        var options = MeshResource.ShapeExtrusionOptions()
        options.extrusionMethod = .linear(depth: e.depth)
        options.chamferRadius = e.depth * 0.35
        guard let mesh = try? MeshResource(extruding: path, extrusionOptions: options) else { return }
        let slab = ModelEntity(mesh: mesh, materials: [e.material])
        let b = mesh.bounds
        let cx = Float(e.rect.midX) * unit - 0.5, cy = aspect / 2 - Float(e.rect.midY) * unit
        slab.position = [cx - b.center.x, cy - b.center.y, -b.max.z - 0.0015]
        body.addChild(slab)
    }

    /// add a 3D part to the window, in window units (1 = the picture's width), drawn in `order`
    /// relative to the picture (0)
    func attach(_ e: Entity, order: Int32) {
        if e.components.has(ModelComponent.self) { e.components.set(ModelSortGroupComponent(group: sortGroup, order: order)) }
        body.addChild(e)
    }

    /// the off-screen view must be in the window to lay out and draw; it sits behind the camera view
    func install(in container: UIView) {
        guard host.view.superview == nil else { return }
        container.insertSubview(host.view, at: 0)
    }

    /// stand the window at a spot with its face toward `facing` (made horizontal), leaning back by `tilt`
    func place(at p: SIMD3<Float>, facing: SIMD3<Float>, tilt: Float = 0, mount: Mount, width: Float, animated: Bool = false) {
        self.mount = mount
        self.width = width
        var z = SIMD3<Float>(facing.x, 0, facing.z)
        z = simd_length(z) > 1e-4 ? simd_normalize(z) : [0, 0, 1]
        let rot = simd_quatf(angle: atan2(z.x, z.z), axis: [0, 1, 0]) * simd_quatf(angle: -tilt, axis: [1, 0, 0])
        if animated && root.isEnabled {
            glide = (p, rot)
        } else {
            glide = nil
            root.position = p
            root.orientation = rot
        }
        hasPlace = true
        body.scale = SIMD3(repeating: width * (0.94 + 0.06 * openAmount))
        placeShadow(facing: z, tilt: tilt, at: p)
    }

    private func placeShadow(facing z: SIMD3<Float>, tilt: Float, at p: SIMD3<Float>) {
        guard hasShadow else {
            shadow.isEnabled = false
            return
        }
        switch mount {
        case .wall:
            // soft, on the wall just behind, a touch below (the light comes from above)
            shadow.isEnabled = true
            shadow.position = [0, -0.015, -0.02]
            shadow.orientation = simd_quatf(ix: 0, iy: 0, iz: 0, r: 1)
            shadow.scale = [width * 1.12, height * 1.12, 1]
        case .stand:
            // on the desk under the bottom edge
            shadow.isEnabled = true
            let yaw = simd_quatf(angle: atan2(z.x, z.z), axis: [0, 1, 0])
            let foot = p - SIMD3(0, height / 2 * cos(tilt), 0) + z * (height / 2 * sin(tilt))
            shadow.setPosition(foot + [0, 0.002, 0], relativeTo: nil)
            shadow.setOrientation(yaw * simd_quatf(angle: -.pi / 2, axis: [1, 0, 0]), relativeTo: nil)
            shadow.scale = [width * 1.15, 0.09, 1]
        case .float:
            shadow.isEnabled = false
        }
    }

    func update(dt: Float) {
        // it appears only once its picture has been drawn since it opened
        let open: Float = isOpen && hasPlace && texture != nil && openedFrame == nil ? 1 : 0
        openAmount += (open - openAmount) * (1 - exp(-9 * dt))
        if abs(open - openAmount) < 0.003 { openAmount = open }
        dimAmount += (dim - dimAmount) * (1 - exp(-6 * dt))
        if abs(dim - dimAmount) < 0.003 { dimAmount = dim }
        root.isEnabled = openAmount > 0.01
        guard root.isEnabled else { return }
        if abs(shown - lastOpacity) > 0.004 {
            lastOpacity = shown
            root.components.set(OpacityComponent(opacity: shown))
        }
        body.scale = SIMD3(repeating: width * (0.94 + 0.06 * openAmount))
        if let g = glide {
            let k = 1 - exp(-6 * dt)
            root.position += (g.pos - root.position) * k
            root.orientation = simd_slerp(root.orientation, g.rot, k)
            if simd_distance(root.position, g.pos) < 0.002 { root.position = g.pos; root.orientation = g.rot; glide = nil }
        }
        glow.isEnabled = glowLevel > 0.02
        // the hover highlight fades in and out; a press flashes it
        flash = max(0, flash - dt * 4)
        let want: Float = highlightRect == nil ? 0 : 1
        highlightLevel += (want - highlightLevel) * (1 - exp(-18 * dt))
        let a = (highlightLevel * 0.13 + flash * 0.22) * Self.highlightStrength
        highlight.isEnabled = a > 0.005
        if highlight.isEnabled { highlight.components.set(OpacityComponent(opacity: a)) }
    }

    /// ARKit moved its map of the room a little (`delta`, in world space): move with it, so the
    /// window stays on the same real spot
    func shift(by delta: simd_float4x4) {
        root.transform = Transform(matrix: delta * root.transform.matrix)
        if let g = glide {
            let m = delta * Transform(scale: .one, rotation: g.rot, translation: g.pos).matrix
            let t = Transform(matrix: m)
            glide = (t.translation, t.rotation)
        }
    }

    /// how much this window wants to be redrawn this frame (nil: not at all)
    func renderPriority(now: Double) -> Double? {
        guard isOpen && hasPlace else { return nil }
        let f = Self.frameNo
        // just opened: drawn first, but a frame later, once SwiftUI has applied what opened it
        // (drawn in the same frame, it caught the view before the change: an empty picture)
        if let o = openedFrame { return f > o ? 100 : nil }
        if let s = settleAt, now >= s { return 70 }
        // a change is drawn a frame after it happens, once SwiftUI has applied it
        if let h = hoverFrame, f > h, now - renderedAt > 0.08 { return 60 }
        guard let d = dirtyFrame, f > d else { return nil }
        if now - Self.lastPress < 0.6 { return 50 + (now - renderedAt) }
        if now - renderedAt >= interval { return 1 + (now - renderedAt) }
        return nil
    }

    /// a fresh PNG of the window's picture, waiting for the screen to update (for design reviews)
    func snapshotPNG(scale: CGFloat = 2) -> Data? {
        host.view.layoutIfNeeded()
        let format = UIGraphicsImageRendererFormat()
        format.scale = scale
        format.opaque = false
        let view = host.view!
        let bounds = CGRect(origin: .zero, size: size)
        return UIGraphicsImageRenderer(size: size, format: format).pngData { ctx in
            if !view.drawHierarchy(in: bounds, afterScreenUpdates: true) { view.layer.render(in: ctx.cgContext) }
        }
    }

    /// capture the SwiftUI view into the window's texture
    func render(now: Double) {
        let started = CACurrentMediaTime()
        dirtyFrame = nil
        hoverFrame = nil
        settleAt = openedFrame != nil ? now + 0.25 : nil
        openedFrame = nil
        renderedAt = now
        host.view.layoutIfNeeded()
        let format = UIGraphicsImageRendererFormat()
        format.scale = pixelScale
        format.opaque = false
        let view = host.view!
        let bounds = CGRect(origin: .zero, size: size)
        // the view's current look, without forcing the screen to update first (that stalled for 300 ms)
        let image = UIGraphicsImageRenderer(size: size, format: format).image { ctx in
            if !view.drawHierarchy(in: bounds, afterScreenUpdates: false) {
                view.layer.render(in: ctx.cgContext)
            }
        }
        guard let cg = image.cgImage else { return }
        let drawn = CACurrentMediaTime()
        if let texture {
            try? texture.replace(withImage: cg, options: Self.textureOptions)
        } else if let t = try? TextureResource(image: cg, options: Self.textureOptions) {
            texture = t
            var m = UnlitMaterial()
            m.color = .init(tint: .white, texture: .init(t))
            m.blending = .transparent(opacity: .init(floatLiteral: 1))
            face.model?.materials = [m]
        }
        renders += 1
        let draw = (drawn - started) * 1000, upload = (CACurrentMediaTime() - drawn) * 1000
        drawMs += draw
        uploadMs += upload
        if draw + upload > 12 || renders % 30 == 0 {
            diagf("AgentBots: panel %@ captured in %.1f ms + uploaded in %.1f ms (%d so far, avg %.1f + %.1f)",
                  name, draw, upload, renders, drawMs / Double(renders), uploadMs / Double(renders))
        }
    }

    // MARK: pointing

    /// a point in the world on (or in front of) the window, as a point in the SwiftUI view
    func point(atWorld p: SIMD3<Float>) -> CGPoint? {
        let l = face.convert(position: p, from: nil)
        let x = l.x + 0.5, y = 0.5 - l.y / aspect
        guard (0...1).contains(x), (0...1).contains(y) else { return nil }
        return CGPoint(x: CGFloat(x) * size.width, y: CGFloat(y) * size.height)
    }

    /// whether a point in the picture is part of the window (not the clear space around it)
    func blocks(_ p: CGPoint) -> Bool { solid.contains { $0.contains(p) } }

    /// how far a world point is in front of the face, in metres, and whether it's over the window
    func depth(ofWorld p: SIMD3<Float>) -> (distance: Float, inside: Bool) {
        let l = face.convert(position: p, from: nil)
        let inside = abs(l.x) <= 0.5 && abs(l.y) <= aspect / 2
        return (l.z * width, inside)
    }

    /// light up the button under a point (or nothing): a soft highlight laid over it in 3D
    func hover(_ p: CGPoint?) {
        let id = p.flatMap { gaze.buttonID(at: $0) }
        let button = id.flatMap { gaze.buttons[$0] }
        let rect = button?.rect
        if gaze.hoveredID == id && rect == highlightRect { return }
        gaze.hoveredID = id
        highlightRect = rect
        guard let r = rect, let button else { return }
        let unit = 1 / Float(size.width)
        let w = Float(r.width) * unit, h = Float(r.height) * unit
        let radius = min(min(w, h) / 2, Float(button.radius) * unit)
        highlight.model?.mesh = .generatePlane(width: w, height: h, cornerRadius: radius)
        highlight.position = [Float(r.midX) * unit - 0.5, aspect / 2 - Float(r.midY) * unit, 0.0015 / max(0.05, width)]
    }

    /// the hand's pointer where it meets the window (nil hides it); `radius` in metres
    func showDot(atWorld p: SIMD3<Float>?, radius: Float) {
        guard let p else { dot.isEnabled = false; return }
        let l = face.convert(position: p, from: nil)
        let w = max(0.05, width)
        dot.position = [l.x, l.y, 0.002 / w]
        dot.scale = SIMD3(repeating: radius * 2 / w)
        dot.isEnabled = true
    }

    /// a press: flash the highlight, and draw what it changed right away
    func pressed() {
        flash = 1
        Self.lastPress = CACurrentMediaTime()
    }

    /// the soft light under a fingertip as it comes close (strength 0 far, 1 touching)
    func showGlow(atWorld p: SIMD3<Float>?, strength: Float) {
        glowLevel = p == nil ? 0 : strength
        guard let p, strength > 0.02 else { glow.isEnabled = false; return }
        let l = face.convert(position: p, from: nil)
        glow.position = [l.x, l.y, 0.002 / max(0.05, width)]
        let s = (0.07 - 0.035 * strength) / max(0.05, width)
        glow.scale = [s, s, 1]
        glow.components.set(OpacityComponent(opacity: 0.25 + 0.75 * strength))
        glow.isEnabled = true
    }
}

// MARK: - a little label in the room (name tags, speech bubbles, hints, the chevron)

/// Billboarded and kept the same size on screen at any distance, as visionOS keeps text in the
/// room ("the same type size regardless of the distance").
@MainActor
final class Label3D {
    let entity = ModelEntity()
    private var texture: TextureResource?
    private var key = ""
    /// the size the mesh is built at; the entity is scaled from it to `metresPerPoint`
    private let baseMetresPerPoint: Float = 0.001
    private var metresPerPoint: Float = 0.001
    private let collides: Bool
    private var shown: Float = 0
    private var baseHeight: Float = 0
    /// how tall it is in the room right now, in metres
    var height: Float { baseHeight * metresPerPoint / baseMetresPerPoint }
    var visible = false

    init(billboard: Bool = true, collides: Bool = false) {
        self.collides = collides
        if billboard { entity.components.set(BillboardComponent()) }
        entity.isEnabled = false
    }

    /// draw new content, only when the key changes
    func set<V: View>(_ key: String, width: CGFloat? = nil, @ViewBuilder _ content: () -> V) {
        let key = key + "|\(Theme.shared.version)"
        guard key != self.key else { return }
        self.key = key
        let renderer = ImageRenderer(content: AnyView(content().environment(\.colorScheme, .dark).environmentObject(Theme.shared)))
        renderer.scale = 3
        if let width { renderer.proposedSize = ProposedViewSize(width: width, height: nil) }
        guard let cg = renderer.cgImage else { return }
        let w = Float(cg.width) / 3 * baseMetresPerPoint
        baseHeight = Float(cg.height) / 3 * baseMetresPerPoint
        let mesh = MeshResource.generatePlane(width: w, height: baseHeight)
        if let texture {
            try? texture.replace(withImage: cg, options: SpatialPanel.textureOptions)
            entity.model?.mesh = mesh
        } else if let t = try? TextureResource(image: cg, options: SpatialPanel.textureOptions) {
            texture = t
            var m = UnlitMaterial()
            m.color = .init(tint: .white, texture: .init(t))
            m.blending = .transparent(opacity: .init(floatLiteral: 1))
            entity.model = ModelComponent(mesh: mesh, materials: [m])
        }
        if collides { entity.components.set(CollisionComponent(shapes: [.generateBox(width: w, height: baseHeight, depth: 0.01)])) }
    }

    /// `metresPerPoint`: how big a point should be where the label is (from its distance)
    func update(dt: Float, metresPerPoint target: Float) {
        shown += ((visible ? 1 : 0) - shown) * (1 - exp(-12 * dt))
        entity.isEnabled = shown > 0.01
        guard entity.isEnabled else {
            metresPerPoint = target
            return
        }
        // follow the distance smoothly, so a label doesn't pump as you move
        let step = metresPerPoint * 0.6 * dt
        metresPerPoint += max(-step, min(step, target - metresPerPoint))
        entity.components.set(OpacityComponent(opacity: shown))
        entity.scale = SIMD3(repeating: metresPerPoint / baseMetresPerPoint * (0.9 + 0.1 * shown))
    }
}

// MARK: - soft shapes for the room

enum PanelArt {
    private static func draw(_ size: CGSize, _ body: (CGContext) -> Void) -> CGImage? {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = false
        return UIGraphicsImageRenderer(size: size, format: format).image { body($0.cgContext) }.cgImage
    }

    /// a window's soft shadow: a blurred rounded rectangle, made of many faint layers
    static func softShadow() -> CGImage? {
        let size = CGSize(width: 256, height: 256)
        return draw(size) { g in
            let steps = 28
            for i in 0..<steps {
                let inset = CGFloat(i) * 1.6
                let r = CGRect(origin: .zero, size: size).insetBy(dx: inset, dy: inset)
                g.setFillColor(UIColor(white: 0, alpha: 0.028).cgColor)
                g.addPath(UIBezierPath(roundedRect: r, cornerRadius: max(8, 44 - inset * 0.5)).cgPath)
                g.fillPath()
            }
        }
    }

    /// the light under a fingertip
    static func glow() -> CGImage? {
        let size = CGSize(width: 128, height: 128)
        return draw(size) { g in
            let colors = [UIColor(white: 1, alpha: 0.85).cgColor, UIColor(white: 1, alpha: 0.25).cgColor, UIColor(white: 1, alpha: 0).cgColor] as CFArray
            guard let grad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0, 0.35, 1]) else { return }
            g.drawRadialGradient(grad, startCenter: CGPoint(x: 64, y: 64), startRadius: 0, endCenter: CGPoint(x: 64, y: 64), endRadius: 64, options: [])
        }
    }

    /// where a dragged window will land on a wall: a soft bright outline
    static func snapRim() -> CGImage? {
        let size = CGSize(width: 512, height: 320)
        return draw(size) { g in
            let r = CGRect(origin: .zero, size: size).insetBy(dx: 26, dy: 26)
            for i in 0..<12 {
                g.setStrokeColor(UIColor(white: 1, alpha: 0.045).cgColor)
                g.setLineWidth(CGFloat(26 - i * 2))
                g.addPath(UIBezierPath(roundedRect: r, cornerRadius: 34).cgPath)
                g.strokePath()
            }
            g.setStrokeColor(UIColor(white: 1, alpha: 0.85).cgColor)
            g.setLineWidth(4)
            g.addPath(UIBezierPath(roundedRect: r, cornerRadius: 34).cgPath)
            g.strokePath()
        }
    }

    /// where the agents will go: a ring on the surface
    static func ring() -> CGImage? {
        let size = CGSize(width: 256, height: 256)
        return draw(size) { g in
            let c = CGPoint(x: 128, y: 128)
            for i in 0..<10 {
                g.setStrokeColor(UIColor(white: 1, alpha: 0.05).cgColor)
                g.setLineWidth(CGFloat(26 - i * 2))
                g.addArc(center: c, radius: 100, startAngle: 0, endAngle: .pi * 2, clockwise: false)
                g.strokePath()
            }
            g.setStrokeColor(UIColor(white: 1, alpha: 0.95).cgColor)
            g.setLineWidth(6)
            g.addArc(center: c, radius: 100, startAngle: 0, endAngle: .pi * 2, clockwise: false)
            g.strokePath()
            g.setFillColor(UIColor(white: 1, alpha: 0.12).cgColor)
            g.fillEllipse(in: CGRect(x: 30, y: 30, width: 196, height: 196))
        }
    }
}
