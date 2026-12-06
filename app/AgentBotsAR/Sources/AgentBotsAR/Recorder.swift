import Photos
import ReplayKit

/// Record My View, as visionOS's Control Center has it: records exactly what's on the screen
/// (the room, the agents, the windows) with the app's own sound (the agents' voices), and saves
/// the video to Photos when you stop.
@MainActor
final class Recorder {
    private(set) var isRecording = false
    /// told when recording starts or stops, and what to say about it
    var onChange: ((Bool, String) -> Void)?

    func toggle() {
        isRecording ? stop() : start()
    }

    func start() {
        let r = RPScreenRecorder.shared()
        guard r.isAvailable, !r.isRecording else {
            onChange?(false, "Recording isn't available right now")
            return
        }
        r.isMicrophoneEnabled = false
        r.startRecording { [weak self] error in
            Task { @MainActor in
                guard let self else { return }
                if let error {
                    diagf("AgentBots: couldn't start recording: %@", String(describing: error))
                    self.onChange?(false, "Couldn't start recording")
                    return
                }
                self.isRecording = true
                self.onChange?(true, "Recording")
                diagf("AgentBots: recording")
            }
        }
    }

    func stop() {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("Darwinism \(Int(Date().timeIntervalSince1970)).mp4")
        RPScreenRecorder.shared().stopRecording(withOutput: url) { [weak self] error in
            Task { @MainActor in
                guard let self else { return }
                self.isRecording = false
                if let error {
                    diagf("AgentBots: couldn't finish the recording: %@", String(describing: error))
                    self.onChange?(false, "Couldn't save the recording")
                    return
                }
                self.save(url)
            }
        }
    }

    private func save(_ url: URL) {
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else {
                Task { @MainActor in self.onChange?(false, "Allow Agent Bots to add to Photos to save recordings") }
                return
            }
            PHPhotoLibrary.shared().performChanges({
                PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: url)
            }) { ok, error in
                try? FileManager.default.removeItem(at: url)
                Task { @MainActor in
                    diagf("AgentBots: recording saved: %d %@", ok ? 1 : 0, String(describing: error))
                    self.onChange?(false, ok ? "Saved to Photos" : "Couldn't save to Photos")
                }
            }
        }
    }
}
