import AVFoundation
import RealityKit
import SwiftUI
import UIKit

// A window that's a portal into another place: a beach, or the mountains. The window is an
// ordinary SpatialPanel (a picture with a glowing rim around a clear opening, a scene switch and a
// window bar); behind the opening sits a RealityKit portal onto a separate 3D world. In that world,
// real 4K footage plays far back, a short glowing tunnel leads into it from the opening, and motes
// of light drift in between. Because those sit at different depths, they shift against each other
// as you move: true parallax, a doorway rather than a video. RealityKit draws a world only through
// portals aimed at it, so none of it shows anywhere else in the room.

/// one place the portal can open onto (the footage is in Media/, credits in Media/CREDITS.txt)
struct PortalScene {
    let name: String
    let file: String
}

let portalScenes = [
    PortalScene(name: "Beach", file: "beach"),
    PortalScene(name: "Mountains", file: "mountains"),
]

extension PanelSize {
    static let portal = CGSize(width: 640, height: 512)
    /// the opening in the picture (the rim's inside edge); the world shows through it
    static let portalOpening = CGRect(x: 12, y: 12, width: 616, height: 380)
    /// the scene switch, an ornament under the opening
    static let portalSwitch = CGRect(x: 320 - 150, y: 404, width: 300, height: 52)
    static let portalBar = CGRect(x: 320 - 110, y: 456, width: 220, height: 56)
}

/// The portal window's picture: the rim around the opening, the scene switch and the window bar.
struct PortalFrameView: View {
    @ObservedObject var store: AgentStore

    var body: some View {
        VStack(spacing: 0) {
            RoundedRectangle(cornerRadius: 44, style: .continuous)
                .strokeBorder(LinearGradient(colors: [.white.opacity(0.8), Color(hex: "#9fe7ff").opacity(0.5), .white.opacity(0.65)], startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 3)
                .shadow(color: Color(hex: "#9fe7ff").opacity(0.7), radius: 10)
                .frame(width: PanelSize.portalOpening.width, height: PanelSize.portalOpening.height)
                .padding(.top, PanelSize.portalOpening.minY)
            Segments(id: "scene", names: portalScenes.map(\.name), selected: store.portalScene) { store.portalScene = $0 }
                .frame(width: PanelSize.portalSwitch.width)
                .glass(26)
                .padding(.top, 12)
            WindowBar(id: "portal") { store.portalOpen = false }
                .padding(.top, 6)
        }
        .frame(width: PanelSize.portal.width, height: PanelSize.portal.height, alignment: .top)
    }
}

extension Color {
    init(hex: String) { self.init(uiColor: UIColor(hex: hex)) }
}

/// The world behind the portal, and the portal itself, built into a panel and animated each frame.
/// Distances are in window units (1 = the window's width, a little under a metre).
@MainActor
final class PortalWorld {
    let world = Entity()
    private let player = AVQueuePlayer()
    private var looper: AVPlayerLooper?
    private var scene = -1
    private var playing = false

    init(in panel: SpatialPanel) {
        world.components.set(WorldComponent())
        let unit = 1 / Float(panel.size.width)
        let o = PanelSize.portalOpening
        let w = Float(o.width) * unit, h = Float(o.height) * unit
        let centre = SIMD3<Float>(Float(o.midX) * unit - 0.5, panel.aspect / 2 - Float(o.midY) * unit, 0)

        var portalMaterial = PortalMaterial()
        portalMaterial.faceCulling = .none
        let portal = ModelEntity(mesh: .generatePlane(width: w, height: h, cornerRadius: 44 * unit), materials: [portalMaterial])
        portal.components.set(PortalComponent(target: world))
        portal.position = centre + [0, 0, -0.002]
        panel.attach(portal, order: -1)
        world.position = centre
        panel.attach(world, order: -2)

        player.isMuted = true
        buildBackdrop()
        buildScreen()
        buildTunnel(width: w, height: h)
        buildMotes()
    }

    /// play while the window is open, pause while it's closed
    func setPlaying(_ on: Bool) {
        playing = on
        if on { player.play() } else { player.pause() }
    }

    /// switch to another place
    func show(scene i: Int) {
        guard i != scene, portalScenes.indices.contains(i) else { return }
        scene = i
        let file = portalScenes[i].file
        guard let url = Bundle.module.url(forResource: file, withExtension: "mp4", subdirectory: "Media")
                ?? Bundle.module.url(forResource: file, withExtension: "mp4") else {
            diagf("AgentBots: %@.mp4 isn't in the app", file)
            return
        }
        looper?.disableLooping()
        player.removeAllItems()
        looper = AVPlayerLooper(player: player, templateItem: AVPlayerItem(url: url))
        if playing { player.play() }
    }

    // MARK: building

    /// what's past the edge of the footage: a soft dark haze
    private func buildBackdrop() {
        var m = UnlitMaterial(color: UIColor(red: 0.02, green: 0.025, blue: 0.04, alpha: 1))
        m.faceCulling = .none
        world.addChild(ModelEntity(mesh: .generateSphere(radius: 60), materials: [m]))
    }

    /// the footage, far back, big enough to fill the view through the opening from any angle
    private func buildScreen() {
        let screen = ModelEntity(mesh: .generatePlane(width: 40, height: 22.5), materials: [VideoMaterial(avPlayer: player)])
        screen.position = [0, 0.2, -14]
        world.addChild(screen)
    }

    /// A short tunnel from the opening into the world, glowing at the mouth and fading as it
    /// goes in: as you move you see its walls in perspective, which sells the depth.
    private func buildTunnel(width w: Float, height h: Float) {
        let depth: Float = 0.45
        func fade(along vertical: Bool) -> CGImage? {
            let size = CGSize(width: vertical ? 4 : 256, height: vertical ? 256 : 4)
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            format.opaque = false
            return UIGraphicsImageRenderer(size: size, format: format).image { ctx in
                let colors = [UIColor(red: 0.75, green: 0.93, blue: 1, alpha: 0.55), UIColor(red: 0.55, green: 0.75, blue: 1, alpha: 0.18), UIColor(red: 0.5, green: 0.7, blue: 1, alpha: 0)]
                guard let grad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors.map(\.cgColor) as CFArray, locations: [0, 0.35, 1]) else { return }
                ctx.cgContext.drawLinearGradient(grad, start: .zero, end: vertical ? CGPoint(x: 0, y: size.height) : CGPoint(x: size.width, y: 0), options: [])
            }.cgImage
        }
        func material(_ image: CGImage?) -> UnlitMaterial {
            var m = UnlitMaterial(color: .white)
            if let image, let tex = try? TextureResource(image: image, options: .init(semantic: .color)) {
                m.color = .init(tint: .white, texture: .init(tex))
            }
            m.blending = .transparent(opacity: .init(floatLiteral: 1))
            m.faceCulling = .none
            m.writesDepth = false
            return m
        }
        // top and bottom walls lie flat (their texture runs from the mouth, v = 1, inward)
        let flat = material(fade(along: true))
        for y in [h / 2, -h / 2] {
            let wall = ModelEntity(mesh: .generatePlane(width: w, depth: depth), materials: [flat])
            wall.position = [0, y, -depth / 2]
            wall.orientation = simd_quatf(angle: .pi, axis: [0, 1, 0])
            world.addChild(wall)
        }
        // the side walls stand upright (texture from the mouth, u = 0, inward)
        let upright = material(fade(along: false))
        for x in [-w / 2, w / 2] {
            let wall = ModelEntity(mesh: .generatePlane(width: depth, height: h), materials: [upright])
            wall.position = [x, 0, -depth / 2]
            wall.orientation = simd_quatf(angle: x < 0 ? .pi / 2 : -.pi / 2, axis: [0, 1, 0])
            world.addChild(wall)
        }
    }

    private func emitter(_ configure: (inout ParticleEmitterComponent) -> Void) -> Entity {
        var p = ParticleEmitterComponent()
        p.mainEmitter.isLightingEnabled = false
        p.mainEmitter.blendMode = .additive
        configure(&p)
        let e = Entity()
        e.components.set(p)
        world.addChild(e)
        return e
    }

    /// motes of light drifting between the opening and the footage, at many depths
    private func buildMotes() {
        let near = emitter { p in
            p.emitterShape = .box
            p.birthLocation = .volume
            p.emitterShapeSize = [1.3, 0.8, 1.6]
            p.speed = 0.015
            p.mainEmitter.birthRate = 26
            p.mainEmitter.lifeSpan = 6
            p.mainEmitter.size = 0.006
            p.mainEmitter.sizeVariation = 0.003
            p.mainEmitter.noiseStrength = 0.04
            p.mainEmitter.noiseScale = 1
            p.mainEmitter.opacityCurve = .gradualFadeInOut
            p.mainEmitter.color = .constant(.random(a: UIColor(white: 1, alpha: 0.8), b: UIColor(hex: "#ffe9b0")))
        }
        near.position = [0, 0, -0.9]
        let far = emitter { p in
            p.emitterShape = .box
            p.birthLocation = .volume
            p.emitterShapeSize = [6, 3.5, 6]
            p.speed = 0.03
            p.mainEmitter.birthRate = 30
            p.mainEmitter.lifeSpan = 8
            p.mainEmitter.size = 0.02
            p.mainEmitter.opacityCurve = .gradualFadeInOut
            p.mainEmitter.color = .constant(.single(UIColor(white: 1, alpha: 0.5)))
        }
        far.position = [0, 0, -5]
    }

    func update(_ dt: Float) {}
}
