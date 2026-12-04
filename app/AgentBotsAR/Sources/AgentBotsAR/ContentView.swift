import RealityKit
import SwiftUI

/// Just the room. Apart from the boot screen when the app opens, nothing is drawn over the
/// camera: the windows, labels and hints are all objects in the room (see BotStage and
/// Windows.swift), as on a headset.
struct ContentView: View {
    @StateObject private var store = AgentStore()
    @State private var booting = true

    var body: some View {
        ZStack {
            ARStage(store: store)
                .ignoresSafeArea()
            // the boot screen plays over the room while it starts mapping, then opens onto it
            if booting {
                BootView { booting = false }
                    .environmentObject(Theme.shared)
            }
        }
        .statusBarHidden()
        .persistentSystemOverlays(.hidden) // no home bar: it should feel like a headset view
    }
}

struct ARStage: UIViewRepresentable {
    let store: AgentStore

    func makeCoordinator() -> BotStage {
        BotStage(store: store)
    }

    func makeUIView(context: Context) -> StageContainer {
        let container = StageContainer()
        context.coordinator.start(in: container.arView, container: container)
        return container
    }

    func updateUIView(_ uiView: StageContainer, context: Context) {}
}

/// The camera view on top, and behind it, out of sight, the live SwiftUI views the windows in
/// the room are captured from (they have to be in the window to lay out and draw).
final class StageContainer: UIView {
    let arView = ARView(frame: .zero, cameraMode: .ar, automaticallyConfigureSession: false)

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .black
        addSubview(arView)
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    override func layoutSubviews() {
        super.layoutSubviews()
        arView.frame = bounds
    }
}
