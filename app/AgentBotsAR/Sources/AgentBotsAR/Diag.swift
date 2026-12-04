import Foundation
import os

/// Diagnostics that reach the phone's log stream (NSLog lines don't come through
/// idevicesyslog on this iOS; os.Logger with public values does). Read them with
/// tools/wsl/phone_log.sh.
let diagLog = Logger(subsystem: "com.chrsnikhil.agentbotsar", category: "diag")

func diagf(_ format: String, _ args: CVarArg...) {
    let s = String(format: format, arguments: args)
    diagLog.notice("\(s, privacy: .public)")
}
