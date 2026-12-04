import AVFoundation
import Speech

/// The agents' voices (system text to speech, pitched per character) and the microphone
/// (on-device speech recognition when the phone supports it).
@MainActor
final class Voice: NSObject, AVSpeechSynthesizerDelegate {
    private let synth = AVSpeechSynthesizer()
    private var onWord: (() -> Void)?
    private var onEnd: (() -> Void)?

    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
    private let audio = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var recognition: SFSpeechRecognitionTask?
    private(set) var isListening = false

    override init() {
        super.init()
        synth.delegate = self
    }

    private func activateAudio() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP, .duckOthers])
        try? session.setActive(true)
    }

    func say(_ text: String, pitch: Float, onWord: @escaping () -> Void, onEnd: @escaping () -> Void) {
        activateAudio()
        synth.stopSpeaking(at: .immediate)
        self.onWord = onWord
        self.onEnd = onEnd
        let u = AVSpeechUtterance(string: text)
        u.voice = AVSpeechSynthesisVoice(language: "en-US")
        u.pitchMultiplier = min(max(pitch, 0.5), 2.0)
        u.rate = 0.52
        synth.speak(u)
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString characterRange: NSRange, utterance: AVSpeechUtterance) {
        Task { @MainActor in self.onWord?() }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in self.onEnd?() }
    }

    // MARK: listening

    /// Streams what you say; `done` is true once you stop talking (or listening is stopped).
    func listen(onText: @escaping (_ text: String, _ done: Bool) -> Void) {
        if isListening { stopListening(); return }
        SFSpeechRecognizer.requestAuthorization { status in
            Task { @MainActor in
                guard status == .authorized else { onText("", true); return }
                AVAudioApplication.requestRecordPermission { granted in
                    Task { @MainActor in
                        guard granted else { onText("", true); return }
                        self.startEngine(onText: onText)
                    }
                }
            }
        }
    }

    private func startEngine(onText: @escaping (String, Bool) -> Void) {
        guard let recognizer, recognizer.isAvailable else { onText("", true); return }
        activateAudio()
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }
        self.request = request
        let input = audio.inputNode
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { buffer, _ in
            request.append(buffer)
        }
        audio.prepare()
        do { try audio.start() } catch { onText("", true); return }
        isListening = true
        recognition = recognizer.recognitionTask(with: request) { result, error in
            let text = result?.bestTranscription.formattedString ?? ""
            let done = error != nil || (result?.isFinal ?? false)
            Task { @MainActor in
                onText(text, done)
                if done { self.stopListening() }
            }
        }
    }

    func stopListening() {
        guard isListening else { return }
        isListening = false
        audio.stop()
        audio.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        recognition?.finish()
        request = nil
        recognition = nil
    }
}
