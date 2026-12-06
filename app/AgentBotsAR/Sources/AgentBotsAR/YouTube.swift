import RealityKit
import SwiftUI
import UIKit
import WebKit

// A YouTube window. iOS has no way to put a web page (or YouTube's player) onto a 3D surface,
// and YouTube doesn't hand apps its video stream, so the real YouTube website runs in a live web
// view laid over the camera view and bent onto the window's opening every frame with a
// perspective transform (as the browser prototype did with CSS matrix3d). The window itself (rim,
// window bar) is an ordinary SpatialPanel, so it moves, posts on walls and pushes and pulls like
// the others. You touch the page directly, as on YouTube; it plays with sound.

extension PanelSize {
    static let youtube = CGSize(width: 900, height: 588)
    /// the opening the page shows in (16:9)
    static let youtubeOpening = CGRect(x: 12, y: 12, width: 876, height: 493)
    static let youtubeBar = CGRect(x: 450 - 110, y: 518, width: 220, height: 70)
}

/// The YouTube window's picture: a rim around the opening, and the window bar below.
struct YouTubeFrameView: View {
    @ObservedObject var store: AgentStore
    @EnvironmentObject private var t: Theme

    var body: some View {
        VStack(spacing: 0) {
            Color.black
                .frame(width: PanelSize.youtubeOpening.width, height: PanelSize.youtubeOpening.height)
                .brutal(t.ink, radius: YouTubeWindow.radius)
                .padding(.top, PanelSize.youtubeOpening.minY)
            WindowBar(id: "youtube") { store.youtubeOpen = false }
                .padding(.top, 14)
        }
        .frame(width: PanelSize.youtube.width, height: PanelSize.youtube.height, alignment: .top)
    }
}

/// The live page, and the bending that keeps it on the window.
@MainActor
final class YouTubeWindow: NSObject, WKNavigationDelegate {
    static let radius: CGFloat = 12
    let web: WKWebView
    private let size = PanelSize.youtubeOpening.size
    private var loaded = false

    override init() {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsPictureInPictureMediaPlayback = false
        web = WKWebView(frame: CGRect(origin: .zero, size: PanelSize.youtubeOpening.size), configuration: config)
        super.init()
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.backgroundColor = .black
        web.layer.anchorPoint = .zero
        web.layer.position = .zero
        web.layer.cornerRadius = Self.radius
        web.layer.cornerCurve = .continuous
        web.layer.masksToBounds = true
        web.isHidden = true
    }

    /// put the page above the camera view (touches on it go to the page)
    func install(above view: UIView) {
        guard web.superview == nil, let container = view.superview else { return }
        container.insertSubview(web, aboveSubview: view)
    }

    func open() {
        guard !loaded, let url = URL(string: "https://m.youtube.com") else { return }
        loaded = true
        web.load(URLRequest(url: url))
    }

    /// stop whatever is playing (when the window closes)
    func pause() {
        web.evaluateJavaScript("document.querySelectorAll('video').forEach(function (v) { v.pause() })")
    }

    /// Bend the page onto the window's opening: its four corners in the room, projected onto the
    /// screen. Hidden when the window is closed, faded, or partly behind you.
    func follow(corners: [SIMD3<Float>]?, opacity: Float, in view: ARView) {
        guard let corners, opacity > 0.05 else { web.isHidden = true; return }
        let projected = corners.compactMap { view.project($0) }
        let cam = view.cameraTransform
        let forward = -SIMD3<Float>(cam.matrix.columns.2.x, cam.matrix.columns.2.y, cam.matrix.columns.2.z)
        let inFront = corners.allSatisfy { simd_dot($0 - cam.translation, forward) > 0.05 }
        guard projected.count == 4, inFront, let t = Self.transform(from: size, to: projected) else { web.isHidden = true; return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        web.layer.transform = t
        web.alpha = CGFloat(opacity)
        web.isHidden = false
        CATransaction.commit()
    }

    /// The perspective transform that takes a w x h rectangle (origin top-left) onto four screen
    /// points (top-left, top-right, bottom-right, bottom-left): Heckbert's square-to-quad mapping,
    /// scaled to the rectangle, as a CATransform3D (which works on row vectors).
    static func transform(from size: CGSize, to q: [CGPoint]) -> CATransform3D? {
        let x0 = Double(q[0].x), y0 = Double(q[0].y), x1 = Double(q[1].x), y1 = Double(q[1].y)
        let x2 = Double(q[2].x), y2 = Double(q[2].y), x3 = Double(q[3].x), y3 = Double(q[3].y)
        let dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3
        let dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3
        let den = dx1 * dy2 - dx2 * dy1
        guard abs(den) > 1e-9 else { return nil }
        let g = (dx3 * dy2 - dx2 * dy3) / den
        let h = (dx1 * dy3 - dx3 * dy1) / den
        let a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0
        let d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0
        // from the unit square to the rectangle's own size
        let sx = 1 / Double(size.width), sy = 1 / Double(size.height)
        var m = CATransform3DIdentity
        m.m11 = CGFloat(a * sx); m.m12 = CGFloat(d * sx); m.m13 = 0; m.m14 = CGFloat(g * sx)
        m.m21 = CGFloat(b * sy); m.m22 = CGFloat(e * sy); m.m23 = 0; m.m24 = CGFloat(h * sy)
        m.m31 = 0; m.m32 = 0; m.m33 = 1; m.m34 = 0
        m.m41 = CGFloat(c); m.m42 = CGFloat(f); m.m43 = 0; m.m44 = 1
        return m
    }

    nonisolated func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        let message = error.localizedDescription
        diagf("AgentBots: YouTube didn't load: %@", message)
    }
}
