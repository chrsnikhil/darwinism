import Foundation
import simd
import UIKit

/// rig.json, written by agent-os-mockup/bots.js (botsDebug.rigSpec()): each character's
/// measurements for the reach solver and props, plus who the agents are and their tasks.
struct RigFile: Decodable {
    let characters: [CharacterSpec]
    let bots: [BotSpec]

    static func load() -> RigFile? {
        let url = Bundle.module.url(forResource: "rig", withExtension: "json", subdirectory: "Bots")
            ?? Bundle.module.url(forResource: "rig", withExtension: "json")
        guard let url, let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(RigFile.self, from: data)
    }
}

struct CharacterSpec: Decodable {
    let id: String
    let shape: String
    let topY: Float
    let faceY: Float
    let params: ShapeParams
}

/// Body-space measurements of one character (metres, unscaled; the body sits on its legs at bodyY).
struct ShapeParams: Decodable {
    let bodyY: Float
    let hipY: Float
    let height: Float
    let faceY: Float
    let mouthY: Float
    let eyeX: Float
    let shoulderX: Float
    let shoulderY: Float
    let slide: Bool
    let spots: Spots
}

struct Spots: Decodable {
    let phone: [Float]
    let cash: [Float]
    let paper: [Float]
    let binoL: [Float]
    let binoR: [Float]
}

struct BotSpec: Decodable {
    let id: String
    let name: String
    let code: String
    let ens: String
    let color: String
    let color2: String
    let shape: String
    let pitch: Float
    let role: String
    let station: [Float]
    let tasks: [TaskSpec]
}

struct TaskSpec: Decodable {
    let title: String
    let kind: String
    let steps: [String]
}

extension Array where Element == Float {
    var v3: SIMD3<Float> { SIMD3(self[0], self[1], self[2]) }
}

extension UIColor {
    convenience init(hex: String) {
        var v: UInt64 = 0
        Scanner(string: hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))).scanHexInt64(&v)
        self.init(red: CGFloat((v >> 16) & 0xff) / 255, green: CGFloat((v >> 8) & 0xff) / 255, blue: CGFloat(v & 0xff) / 255, alpha: 1)
    }
}
