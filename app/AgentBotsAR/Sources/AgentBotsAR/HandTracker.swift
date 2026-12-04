import ARKit
import UIKit
import Vision

/// Your free hand in front of the camera: where your thumb and index finger are on screen,
/// whether they're pinched together, and how far away your index fingertip is (from the
/// LiDAR depth), so it can touch a window that's within reach.
struct HandState {
    var thumb: CGPoint
    var index: CGPoint
    /// what the hand points at: the index fingertip, smoothed
    var point: CGPoint
    var pinching: Bool
    /// the index fingertip's distance from the camera along its view direction, in metres
    var indexDepth: Float?
}

/// Runs Apple's on-device hand pose model on the AR camera frames, off the main thread, as
/// fast as it keeps up (about 30 times a second).
final class HandTracker: @unchecked Sendable {
    private let queue = DispatchQueue(label: "hand-tracking", qos: .userInteractive)
    private let request: VNDetectHumanHandPoseRequest = {
        let r = VNDetectHumanHandPoseRequest()
        r.maximumHandCount = 1
        return r
    }()
    private var busy = false
    private var pinched = false
    // steady when the hand is still, quick when it moves
    private var filterX = OneEuro()
    private var filterY = OneEuro()
    private var smoothDepth: Float?
    private var lostFrames = 0

    /// called on the main thread with the latest hand, or nil when no hand is in view
    var onUpdate: ((HandState?) -> Void)?
    private var frames = 0
    private var found = 0
    private var busyMs: Double = 0
    private var windowStart = CACurrentMediaTime()

    /// hand one camera frame to the model (skipped if the last one is still being read)
    func process(_ frame: ARFrame, orientation: UIInterfaceOrientation, viewSize: CGSize) {
        guard !busy, viewSize.width > 0 else { return }
        busy = true
        let buffer = frame.capturedImage
        let depthMap = frame.sceneDepth?.depthMap
        let toView = frame.displayTransform(for: orientation, viewportSize: viewSize)
        let flipped = orientation == .landscapeLeft
        // the camera's own image is landscape-right; tell the model which way is up
        let imageOrientation: CGImagePropertyOrientation = flipped ? .down : .up
        let imgW = CGFloat(CVPixelBufferGetWidth(buffer)), imgH = CGFloat(CVPixelBufferGetHeight(buffer))
        queue.async { [weak self] in
            guard let self else { return }
            let started = CACurrentMediaTime()
            let handler = VNImageRequestHandler(cvPixelBuffer: buffer, orientation: imageOrientation, options: [:])
            var state: HandState?
            if (try? handler.perform([self.request])) != nil,
               let hand = self.request.results?.first,
               let thumb = try? hand.recognizedPoint(.thumbTip), let index = try? hand.recognizedPoint(.indexTip),
               let wrist = try? hand.recognizedPoint(.wrist), let knuckle = try? hand.recognizedPoint(.middleMCP),
               thumb.confidence > 0.3, index.confidence > 0.3, wrist.confidence > 0.2, knuckle.confidence > 0.2 {
                self.found += 1
                // the model answers in the upright image, origin bottom-left; back to the camera
                // image (origin top-left), where the depth map lines up, then onto the screen
                func raw(_ p: VNRecognizedPoint) -> CGPoint {
                    flipped ? CGPoint(x: 1 - p.location.x, y: p.location.y) : CGPoint(x: p.location.x, y: 1 - p.location.y)
                }
                func screen(_ p: VNRecognizedPoint) -> CGPoint {
                    let n = raw(p).applying(toView)
                    return CGPoint(x: n.x * viewSize.width, y: n.y * viewSize.height)
                }
                // pinch = thumb and index tips close together, relative to the size of the hand
                func px(_ a: VNRecognizedPoint, _ b: VNRecognizedPoint) -> CGFloat {
                    hypot((a.location.x - b.location.x) * imgW, (a.location.y - b.location.y) * imgH)
                }
                let ratio = px(thumb, index) / max(1, px(wrist, knuckle))
                // both tips' depth: a finger pointing away from the camera looks short, so in the
                // flat image its tip lands right by the thumb, but in depth they're far apart
                var depth: Float?
                var thumbDepth: Float?
                if let depthMap {
                    if let d = Self.nearest(in: depthMap, at: raw(index)) {
                        let sd = self.smoothDepth.map { $0 + (d - $0) * 0.5 } ?? d
                        self.smoothDepth = sd
                        depth = sd
                    }
                    thumbDepth = Self.nearest(in: depthMap, at: raw(thumb))
                }
                let apartInDepth = depth.flatMap { di in thumbDepth.map { abs($0 - di) > 0.035 } } ?? false
                if self.pinched { self.pinched = ratio < 0.42 } else { self.pinched = ratio < 0.24 && !apartInDepth }
                let t = screen(thumb), i = screen(index)
                // the pointer is the index fingertip: that's what you put over a button
                let s = CGPoint(x: self.filterX.filter(Double(i.x), at: started), y: self.filterY.filter(Double(i.y), at: started))
                self.lostFrames = 0
                state = HandState(thumb: t, index: i, point: s, pinching: self.pinched, indexDepth: depth)
            } else {
                // keep the last hand for a couple of frames so a blink of the model isn't a release
                self.lostFrames += 1
                if self.lostFrames > 3 {
                    self.filterX.reset()
                    self.filterY.reset()
                    self.smoothDepth = nil
                    self.pinched = false
                }
            }
            self.frames += 1
            self.busyMs += (CACurrentMediaTime() - started) * 1000
            let elapsed = CACurrentMediaTime() - self.windowStart
            if elapsed > 10 {
                diagf("AgentBots: hands %.0f fps, seen in %.0f%% of frames, %.1f ms each, depth %@",
                      Double(self.frames) / elapsed, Double(self.found) / Double(max(1, self.frames)) * 100,
                      self.busyMs / Double(max(1, self.frames)), depthMap == nil ? "off" : "on")
                self.frames = 0
                self.found = 0
                self.busyMs = 0
                self.windowStart = CACurrentMediaTime()
            }
            let lost = self.lostFrames
            DispatchQueue.main.async {
                self.busy = false
                if state != nil || lost == 4 { self.onUpdate?(state) }
            }
        }
    }

    /// The One Euro filter (Casiez et al. 2012): smooths hard when the value barely moves (jitter)
    /// and hardly at all when it moves fast (no lag on real motion).
    struct OneEuro {
        var minCutoff = 1.4
        var beta = 0.012
        var dCutoff = 1.0
        private var x: Double?
        private var dx = 0.0
        private var t: Double?

        mutating func filter(_ v: Double, at time: Double) -> Double {
            guard let px = x, let pt = t else { x = v; t = time; return v }
            let dt = max(1e-3, time - pt)
            func alpha(_ cutoff: Double) -> Double { 1 / (1 + 1 / (2 * .pi * cutoff * dt)) }
            dx += alpha(dCutoff) * ((v - px) / dt - dx)
            let nx = px + alpha(minCutoff + beta * abs(dx)) * (v - px)
            x = nx
            t = time
            return nx
        }

        mutating func reset() {
            x = nil
            t = nil
            dx = 0
        }
    }

    /// the nearest depth around a point of the camera image (the fingertip is the closest thing there)
    private static func nearest(in map: CVPixelBuffer, at p: CGPoint) -> Float? {
        CVPixelBufferLockBaseAddress(map, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(map, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddress(map) else { return nil }
        let w = CVPixelBufferGetWidth(map), h = CVPixelBufferGetHeight(map), row = CVPixelBufferGetBytesPerRow(map)
        let cx = Int(p.x * CGFloat(w)), cy = Int(p.y * CGFloat(h))
        var best = Float.greatestFiniteMagnitude
        for dy in -1...1 {
            for dx in -1...1 {
                let x = min(max(cx + dx, 0), w - 1), y = min(max(cy + dy, 0), h - 1)
                let v = base.advanced(by: y * row).assumingMemoryBound(to: Float32.self)[x]
                if v > 0.08 && v < best { best = v }
            }
        }
        return best < 5 ? best : nil
    }
}
