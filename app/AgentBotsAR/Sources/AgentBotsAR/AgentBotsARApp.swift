import SwiftUI

// Agent OS on the iPhone: the toy-character agents from agent-os-mockup/bots.js living in
// your room. LiDAR maps the surfaces; tap an agent for its task, progress and a chat.
@main
struct AgentBotsARApp: App {
    init() {
        NB.registerFonts()
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
