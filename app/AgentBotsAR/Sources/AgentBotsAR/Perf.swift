import Foundation
import QuartzCore

/// Where the main thread's time goes, logged every five seconds while we tune for speed:
/// frames per second, the worst frame, how busy the main thread is (and its longest stall),
/// and the time spent in each part of the stage's frame.
@MainActor
enum Perf {
    static var phase = "scanning"
    /// the last logged frame rate and main-thread load, for the debug stream
    private(set) static var summary = ""
    private static var acc: [String: (total: Double, count: Int, worst: Double)] = [:]
    private static var frames = 0
    private static var worstFrame: Double = 0
    private static var lastFrame: Double = 0
    private static var windowStart = CACurrentMediaTime()
    nonisolated(unsafe) private static var busy: Double = 0
    nonisolated(unsafe) private static var longest: Double = 0
    nonisolated(unsafe) private static var iterStart: Double = 0
    private static var observer: CFRunLoopObserver?

    /// time every pass of the main run loop (work between waits = the main thread being busy)
    static func install() {
        guard observer == nil else { return }
        let activities = CFRunLoopActivity.afterWaiting.rawValue | CFRunLoopActivity.beforeWaiting.rawValue
        let obs = CFRunLoopObserverCreateWithHandler(kCFAllocatorDefault, activities, true, 0) { _, activity in
            let now = CACurrentMediaTime()
            if activity == .afterWaiting {
                Perf.iterStart = now
            } else if Perf.iterStart > 0 {
                let d = now - Perf.iterStart
                Perf.busy += d
                Perf.longest = max(Perf.longest, d)
                Perf.iterStart = 0
            }
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), obs, .commonModes)
        observer = obs
    }

    @discardableResult
    static func measure<T>(_ name: String, _ body: () -> T) -> T {
        let t = CACurrentMediaTime()
        let r = body()
        let d = (CACurrentMediaTime() - t) * 1000
        var a = acc[name] ?? (0, 0, 0)
        a.total += d
        a.count += 1
        a.worst = max(a.worst, d)
        acc[name] = a
        return r
    }

    /// once per stage frame
    static func frame() {
        let now = CACurrentMediaTime()
        if lastFrame > 0 { worstFrame = max(worstFrame, now - lastFrame) }
        lastFrame = now
        frames += 1
        let elapsed = now - windowStart
        guard elapsed >= 5 else { return }
        let parts = acc.sorted { $0.key < $1.key }.map {
            String(format: "%@ %.2f/f max %.0f", $0.key, $0.value.total / Double(max(1, frames)), $0.value.worst)
        }.joined(separator: ", ")
        diagf("AgentBots: perf [%@] %.0f fps, worst frame %.0f ms, main busy %.0f%%, longest stall %.0f ms | %@",
              phase, Double(frames) / elapsed, worstFrame * 1000, busy / elapsed * 100, longest * 1000, parts)
        summary = String(format: "%.0f fps, worst %.0f ms, main %.0f%%", Double(frames) / elapsed, worstFrame * 1000, busy / elapsed * 100)
        acc.removeAll()
        frames = 0
        worstFrame = 0
        busy = 0
        longest = 0
        windowStart = now
    }
}
