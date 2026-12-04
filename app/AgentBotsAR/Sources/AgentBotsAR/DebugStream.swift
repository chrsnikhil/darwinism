import Network
import RealityKit
import UIKit

/// What the stage marks on the streamed frames, in screen points.
struct DebugMarks {
    var lines: [String] = []
    var thumb: CGPoint?
    var index: CGPoint?
    var pointer: CGPoint?
    var pinching = false
    /// where the last pinch clicked (shown for a moment)
    var click: CGPoint?
    /// the last tap on the screen
    var touch: CGPoint?
    var viewSize: CGSize = .zero
}

/// A live view of the app for the laptop while we debug: the AR view's rendered frames (camera,
/// agents, windows) with the hand tracking and what's being pointed at drawn on top, as an
/// MJPEG stream on port 8099. It listens on the phone's loopback only; the laptop reaches it
/// over the USB cable through the Apple Devices service (tools/phone_stream.py). Frames are
/// only taken while something is watching.
final class DebugStream: @unchecked Sendable {
    static let port: UInt16 = 8099
    private let queue = DispatchQueue(label: "debug-stream")
    private let encodeQueue = DispatchQueue(label: "debug-stream-encode", qos: .utility)
    private var listener: NWListener?
    private var clients: [NWConnection] = [] // touched on `queue` only
    /// read on the main thread; a stale read only delays the first or last frame
    private var watching = false
    private var interval: CFTimeInterval = 0.2
    private var encoding = false // main thread
    private var lastShot: CFTimeInterval = 0 // main thread
    /// answers any request other than /stream: (path, query, reply(contentType, body)), on the main thread
    var handler: (@MainActor (String, [String: String], @escaping (String, Data) -> Void) -> Void)?

    func start() {
        guard let port = NWEndpoint.Port(rawValue: Self.port) else { return }
        listener?.stateUpdateHandler = nil
        listener?.cancel()
        let params = NWParameters.tcp
        params.allowLocalEndpointReuse = true
        params.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: port)
        do {
            let l = try NWListener(using: params)
            l.newConnectionHandler = { [weak self] c in self?.accept(c) }
            l.stateUpdateHandler = { [weak self] state in
                diagf("AgentBots: debug stream %@", String(describing: state))
                // iOS stops the listener while the app is in the background; listen again after
                switch state {
                case .failed, .cancelled:
                    self?.queue.asyncAfter(deadline: .now() + 1) { self?.start() }
                default: break
                }
            }
            l.start(queue: queue)
            listener = l
        } catch {
            diagf("AgentBots: debug stream couldn't listen: %@", String(describing: error))
        }
    }

    private func accept(_ c: NWConnection) {
        c.stateUpdateHandler = { [weak self, weak c] state in
            guard let self, let c else { return }
            switch state {
            case .failed, .cancelled: self.drop(c)
            default: break
            }
        }
        c.start(queue: queue)
        c.receive(minimumIncompleteLength: 1, maximumLength: 4096) { [weak self] data, _, _, _ in
            guard let self else { return }
            let request = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            guard request.hasPrefix("GET /stream") else {
                // GET /path?query: answered by the stage (pictures of windows, theme changes)
                let line = request.split(separator: "\r\n").first.map(String.init) ?? ""
                let target = line.split(separator: " ").dropFirst().first.map(String.init) ?? "/"
                let parts = URLComponents(string: target)
                let path = parts?.path ?? "/"
                var query: [String: String] = [:]
                for item in parts?.queryItems ?? [] { query[item.name] = item.value ?? "" }
                let reply: (String, Data) -> Void = { type, body in
                    let head = "HTTP/1.1 200 OK\r\nContent-Type: \(type)\r\nContent-Length: \(body.count)\r\nConnection: close\r\n\r\n"
                    var data = Data(head.utf8)
                    data.append(body)
                    self.queue.async { c.send(content: data, completion: .contentProcessed { _ in c.cancel() }) }
                }
                DispatchQueue.main.async {
                    if let handler = self.handler {
                        MainActor.assumeIsolated { handler(path, query, reply) }
                    } else {
                        reply("text/plain", Data("Agent Bots debug stream: GET /stream?fps=5\n".utf8))
                    }
                }
                return
            }
            if let r = request.range(of: "fps="), let fps = Double(request[r.upperBound...].prefix { $0.isNumber || $0 == "." }), fps > 0 {
                self.interval = 1 / min(fps, 20)
            }
            let head = "HTTP/1.1 200 OK\r\nContent-Type: multipart/x-mixed-replace; boundary=frame\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n"
            c.send(content: Data(head.utf8), completion: .contentProcessed { _ in })
            self.clients.append(c)
            self.watching = true
            diagf("AgentBots: debug stream: the laptop is watching at %.0f fps", 1 / self.interval)
        }
    }

    private func drop(_ c: NWConnection) {
        clients.removeAll { $0 === c }
        watching = !clients.isEmpty
    }

    /// once a frame on the main thread: take a picture of the AR view when one is due
    @MainActor
    func tick(_ view: ARView, marks: () -> DebugMarks) {
        let now = CACurrentMediaTime()
        // a picture that never came back (the app went to the background mid-shot) mustn't stop
        // the stream for good
        if encoding && now - lastShot > 2 { encoding = false }
        guard watching, !encoding, now - lastShot >= interval else { return }
        lastShot = now
        encoding = true
        let m = marks()
        view.snapshot(saveToHDR: false) { [weak self] image in
            guard let self else { return }
            guard let image else { self.encoding = false; return }
            self.encodeQueue.async {
                let jpeg = Self.compose(image, m)
                DispatchQueue.main.async { self.encoding = false }
                guard let jpeg else { return }
                self.queue.async { self.send(jpeg) }
            }
        }
    }

    private func send(_ jpeg: Data) {
        var part = Data("--frame\r\nContent-Type: image/jpeg\r\nContent-Length: \(jpeg.count)\r\n\r\n".utf8)
        part.append(jpeg)
        part.append(Data("\r\n".utf8))
        for c in clients {
            c.send(content: part, completion: .contentProcessed { [weak self, weak c] error in
                guard error != nil, let self, let c else { return }
                self.drop(c)
                c.cancel()
            })
        }
    }

    /// the frame, 1000 px wide, with the hand and the stage's notes drawn on it
    private static func compose(_ image: UIImage, _ m: DebugMarks) -> Data? {
        let w: CGFloat = 1000
        let h = (w * image.size.height / max(1, image.size.width)).rounded()
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let out = UIGraphicsImageRenderer(size: CGSize(width: w, height: h), format: format).image { ctx in
            image.draw(in: CGRect(x: 0, y: 0, width: w, height: h))
            let g = ctx.cgContext
            let k = m.viewSize.width > 0 ? w / m.viewSize.width : 1
            func at(_ p: CGPoint) -> CGPoint { CGPoint(x: p.x * k, y: p.y * k) }
            func disc(_ p: CGPoint?, _ color: UIColor, _ r: CGFloat) {
                guard let p else { return }
                let c = at(p)
                g.setFillColor(color.cgColor)
                g.fillEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2))
                g.setStrokeColor(UIColor.black.cgColor)
                g.setLineWidth(1.5)
                g.strokeEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2))
            }
            // thumb tip yellow, index tip cyan, the filtered pointer a crosshair (green while pinching)
            disc(m.thumb, .systemYellow, 5)
            disc(m.index, .systemCyan, 5)
            if let p = m.pointer {
                let c = at(p)
                g.setStrokeColor((m.pinching ? UIColor.systemGreen : UIColor.white).cgColor)
                g.setLineWidth(2.5)
                g.strokeEllipse(in: CGRect(x: c.x - 11, y: c.y - 11, width: 22, height: 22))
                g.move(to: CGPoint(x: c.x - 18, y: c.y)); g.addLine(to: CGPoint(x: c.x + 18, y: c.y))
                g.move(to: CGPoint(x: c.x, y: c.y - 18)); g.addLine(to: CGPoint(x: c.x, y: c.y + 18))
                g.strokePath()
            }
            // where the last pinch clicked: a red X
            if let p = m.click {
                let c = at(p)
                g.setStrokeColor(UIColor.systemRed.cgColor)
                g.setLineWidth(3.5)
                g.move(to: CGPoint(x: c.x - 12, y: c.y - 12)); g.addLine(to: CGPoint(x: c.x + 12, y: c.y + 12))
                g.move(to: CGPoint(x: c.x + 12, y: c.y - 12)); g.addLine(to: CGPoint(x: c.x - 12, y: c.y + 12))
                g.strokePath()
            }
            // the last tap on the screen: a magenta ring
            if let p = m.touch {
                let c = at(p)
                g.setStrokeColor(UIColor.systemPink.cgColor)
                g.setLineWidth(3)
                g.strokeEllipse(in: CGRect(x: c.x - 16, y: c.y - 16, width: 32, height: 32))
            }
            let text = m.lines.joined(separator: "\n") as NSString
            let attrs: [NSAttributedString.Key: Any] = [
                .font: UIFont.monospacedSystemFont(ofSize: 14, weight: .semibold),
                .foregroundColor: UIColor.white,
            ]
            let r = text.boundingRect(with: CGSize(width: w - 40, height: h), options: .usesLineFragmentOrigin, attributes: attrs, context: nil)
            UIColor.black.withAlphaComponent(0.6).setFill()
            UIBezierPath(roundedRect: CGRect(x: 8, y: 8, width: r.width + 16, height: r.height + 12), cornerRadius: 8).fill()
            text.draw(with: CGRect(x: 16, y: 14, width: r.width, height: r.height), options: .usesLineFragmentOrigin, attributes: attrs, context: nil)
        }
        return out.jpegData(compressionQuality: 0.6)
    }
}
