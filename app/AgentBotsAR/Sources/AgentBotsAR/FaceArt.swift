import CoreGraphics
import UIKit

/// The printed graphics on the characters (mouth, eye shapes, progress badge, phone screen),
/// ported from the canvas drawing in bots.js. three.js exported these textures upside down
/// (flipY), so everything is drawn into a vertically flipped context to match: coordinates
/// below are the same top-left canvas coordinates as in bots.js.
enum FaceArt {
    static let mouthSize = CGSize(width: 256, height: 148)
    static let glyphSize = CGSize(width: 512, height: 316)
    static let badgeSize = CGSize(width: 128, height: 128)
    static let phoneSize = CGSize(width: 180, height: 320)

    static let ink = UIColor(red: 0.231, green: 0.141, blue: 0.125, alpha: 1)
    static let darkInk = UIColor(red: 0.173, green: 0.133, blue: 0.125, alpha: 1)

    static func render(_ size: CGSize, flipped: Bool = true, _ draw: (CGContext) -> Void) -> CGImage? {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = false
        let image = UIGraphicsImageRenderer(size: size, format: format).image { r in
            let c = r.cgContext
            if flipped {
                c.translateBy(x: 0, y: size.height)
                c.scaleBy(x: 1, y: -1)
            }
            draw(c)
        }
        return image.cgImage
    }

    // MARK: mouth

    static func mouth(_ kind: Mouth, amp: Float, t: Float) -> CGImage? {
        render(mouthSize) { g in
            g.translateBy(x: mouthSize.width / 2, y: mouthSize.height / 2)
            g.setFillColor(ink.cgColor)
            g.setStrokeColor(ink.cgColor)
            g.setLineCap(.round)
            g.setLineJoin(.round)
            g.setLineWidth(13)
            switch kind {
            case .grin, .talk:
                // an open "D" mouth with a tongue; talking scales it with the voice
                let h = CGFloat(kind == .talk ? 10 + amp * 52 : 46)
                let w = CGFloat(kind == .talk ? 54 + amp * 10 : 70)
                let p = CGMutablePath()
                p.move(to: CGPoint(x: -w, y: -h * 0.35))
                p.addQuadCurve(to: CGPoint(x: w, y: -h * 0.35), control: CGPoint(x: 0, y: -h * 0.25))
                p.addQuadCurve(to: CGPoint(x: 0, y: h * 0.85), control: CGPoint(x: w * 0.9, y: h * 0.9))
                p.addQuadCurve(to: CGPoint(x: -w, y: -h * 0.35), control: CGPoint(x: -w * 0.9, y: h * 0.9))
                g.addPath(p)
                g.fillPath()
                g.saveGState()
                g.addPath(p)
                g.clip()
                g.setFillColor(UIColor(red: 1, green: 0.49, blue: 0.557, alpha: 1).cgColor)
                g.fillEllipse(in: CGRect(x: -w * 0.55, y: h * 0.85 - h * 0.45, width: w * 1.1, height: h * 0.9))
                g.setFillColor(UIColor.white.cgColor)
                g.fill(CGRect(x: -w * 0.6, y: -h * 0.4, width: w * 1.2, height: max(4, h * 0.16)))
                g.restoreGState()
            case .smile:
                g.addArc(center: CGPoint(x: 0, y: -26), radius: 52, startAngle: .pi * 0.2, endAngle: .pi * 0.8, clockwise: false)
                g.strokePath()
            case .smallsmile:
                g.addArc(center: CGPoint(x: 0, y: -16), radius: 34, startAngle: .pi * 0.25, endAngle: .pi * 0.75, clockwise: false)
                g.strokePath()
            case .frown:
                g.addArc(center: CGPoint(x: 0, y: 40), radius: 36, startAngle: .pi * 1.22, endAngle: .pi * 1.78, clockwise: false)
                g.strokePath()
            case .o:
                g.fillEllipse(in: CGRect(x: -18, y: 6 - 24, width: 36, height: 48))
            case .osmall:
                g.fillEllipse(in: CGRect(x: -11, y: 4 - 14, width: 22, height: 28))
            case .wave:
                g.move(to: CGPoint(x: -46, y: 4))
                var x: CGFloat = -46
                while x <= 46 {
                    g.addLine(to: CGPoint(x: x, y: 4 + sin(x * 0.2 + CGFloat(t) * 10) * 9))
                    x += 4
                }
                g.strokePath()
            case .side:
                g.move(to: CGPoint(x: -10, y: 6))
                g.addQuadCurve(to: CGPoint(x: 40, y: -10), control: CGPoint(x: 18, y: 0))
                g.strokePath()
            case .flat:
                g.move(to: CGPoint(x: -26, y: 4))
                g.addLine(to: CGPoint(x: 26, y: 4))
                g.strokePath()
            }
        }
    }

    // MARK: printed eyes (happy, love, dizzy, oof)

    static func glyphs(_ kind: Glyph, eyeX: Float, decalWidth: Float = 0.27, t: Float) -> CGImage? {
        render(glyphSize) { g in
            g.setLineCap(.round)
            g.setLineJoin(.round)
            for side: CGFloat in [-1, 1] {
                let x = glyphSize.width / 2 + side * CGFloat(eyeX / decalWidth) * glyphSize.width
                g.saveGState()
                g.translateBy(x: x, y: glyphSize.height / 2)
                g.setStrokeColor(darkInk.cgColor)
                g.setFillColor(darkInk.cgColor)
                g.setLineWidth(16)
                switch kind {
                case .happy:
                    g.addArc(center: CGPoint(x: 0, y: 22), radius: 40, startAngle: .pi * 1.15, endAngle: .pi * 1.85, clockwise: false)
                    g.strokePath()
                case .love:
                    let s = CGFloat(86 + sin(t * 9) * 8)
                    g.setFillColor(UIColor(red: 1, green: 0.31, blue: 0.48, alpha: 1).cgColor)
                    g.move(to: CGPoint(x: 0, y: s * 0.42))
                    g.addCurve(to: CGPoint(x: 0, y: -s * 0.3), control1: CGPoint(x: -s * 0.9, y: -s * 0.08), control2: CGPoint(x: -s * 0.45, y: -s * 0.78))
                    g.addCurve(to: CGPoint(x: 0, y: s * 0.42), control1: CGPoint(x: s * 0.45, y: -s * 0.78), control2: CGPoint(x: s * 0.9, y: -s * 0.08))
                    g.fillPath()
                case .dizzy:
                    g.setLineWidth(9)
                    var a: CGFloat = 0
                    let turns = CGFloat.pi * 2 * 2.2
                    g.move(to: .zero)
                    while a < turns {
                        let r = 46 * (a / turns)
                        let ang = a + CGFloat(t) * 7 * side
                        g.addLine(to: CGPoint(x: cos(ang) * r, y: sin(ang) * r))
                        a += 0.15
                    }
                    g.strokePath()
                case .oof:
                    let s = -side
                    g.move(to: CGPoint(x: -26 * s, y: -30))
                    g.addLine(to: CGPoint(x: 26 * s, y: 0))
                    g.addLine(to: CGPoint(x: -26 * s, y: 30))
                    g.strokePath()
                }
                g.restoreGState()
            }
        }
    }

    static func clear(_ size: CGSize) -> CGImage? { render(size) { _ in } }

    // MARK: progress badge

    enum BadgeState { case work, done, paused, idle }

    static func badge(pct: Float, state: BadgeState, color: UIColor, label: String? = nil) -> CGImage? {
        render(badgeSize) { g in
            let c = CGPoint(x: 64, y: 64)
            g.setFillColor(UIColor.white.cgColor)
            g.fillEllipse(in: CGRect(x: 2, y: 2, width: 124, height: 124))
            g.setLineWidth(12)
            g.setStrokeColor(UIColor(white: 0, alpha: 0.1).cgColor)
            g.strokeEllipse(in: CGRect(x: 20, y: 20, width: 88, height: 88))
            g.setStrokeColor(color.cgColor)
            g.setLineCap(.round)
            if pct > 0.001 {
                g.addArc(center: c, radius: 44, startAngle: -.pi / 2, endAngle: -.pi / 2 + .pi * 2 * CGFloat(pct), clockwise: false)
                g.strokePath()
            }
            switch state {
            case .done:
                g.setLineWidth(11)
                g.move(to: CGPoint(x: c.x - 18, y: c.y + 1))
                g.addLine(to: CGPoint(x: c.x - 5, y: c.y + 14))
                g.addLine(to: CGPoint(x: c.x + 19, y: c.y - 12))
                g.strokePath()
            case .paused:
                g.setFillColor(darkInk.cgColor)
                g.fill(CGRect(x: c.x - 14, y: c.y - 16, width: 9, height: 32))
                g.fill(CGRect(x: c.x + 5, y: c.y - 16, width: 9, height: 32))
            case .idle:
                text("zz", at: c, size: 30, color: darkInk)
            case .work:
                text(label ?? "\(Int((pct * 100).rounded()))", at: c, size: (label?.count ?? 0) > 3 ? 24 : 30, color: darkInk)
            }
        }
    }

    static let healthy = UIColor(red: 0.17, green: 0.71, blue: 0.45, alpha: 1)
    static let weak = UIColor(red: 0.96, green: 0.65, blue: 0.14, alpha: 1)
    static let critical = UIColor(red: 0.90, green: 0.28, blue: 0.30, alpha: 1)

    /// A colony agent's chest badge as a health meter: ten segments round a counter of its HBAR.
    /// Full is ready to have a child, empty is the death line; green, then amber, then red as it
    /// weakens. `flash` rings the rim green (+1) or red (-1) while the counter moves.
    static func healthBadge(health: Float, value: String, unit: String = "HBAR", flash: Int, dead: Bool) -> CGImage? {
        render(badgeSize) { g in
            let c = CGPoint(x: 64, y: 64)
            g.setFillColor(UIColor.white.cgColor)
            g.fillEllipse(in: CGRect(x: 2, y: 2, width: 124, height: 124))
            if flash != 0 {
                g.setStrokeColor((flash > 0 ? healthy : critical).cgColor)
                g.setLineWidth(7)
                g.strokeEllipse(in: CGRect(x: 5.5, y: 5.5, width: 117, height: 117))
            }
            let tone = health > 0.55 ? healthy : health > 0.25 ? weak : critical
            let n = 10
            let lit = dead || health <= 0 ? 0 : max(1, Int((health * Float(n)).rounded(.up)))
            let seg = 2 * CGFloat.pi / CGFloat(n), gap: CGFloat = 0.12
            g.setLineWidth(14)
            g.setLineCap(.butt)
            for i in 0..<n {
                let a0 = -CGFloat.pi / 2 + CGFloat(i) * seg + gap / 2
                g.addArc(center: c, radius: 46, startAngle: a0, endAngle: a0 + seg - gap, clockwise: false)
                g.setStrokeColor((i < lit ? tone : UIColor(white: 0, alpha: dead ? 0.25 : 0.1)).cgColor)
                g.strokePath()
            }
            text(value, at: CGPoint(x: c.x, y: c.y - 4), size: value.count > 4 ? 23 : 27, color: dead ? critical : darkInk)
            text(unit, at: CGPoint(x: c.x, y: c.y + 19), size: 11, color: UIColor(white: 0, alpha: 0.45))
        }
    }

    /// the words on a gravestone (unflipped: it goes on a plain plane, not the model's own UVs)
    static func epitaph(name: String, cause: String) -> CGImage? {
        render(CGSize(width: 256, height: 320), flipped: false) { g in
            let ink = UIColor(white: 0.16, alpha: 1)
            text("R.I.P.", at: CGPoint(x: 128, y: 62), size: 54, color: ink)
            text(name, in: CGRect(x: 8, y: 118, width: 240, height: 80), size: 31, color: ink)
            text(cause, in: CGRect(x: 8, y: 206, width: 240, height: 70), size: 25, color: UIColor(white: 0.3, alpha: 1))
        }
    }

    // MARK: phone screen

    static func phone(name: String, step: String, pct: Float, color: UIColor) -> CGImage? {
        render(phoneSize) { g in
            let w = phoneSize.width, h = phoneSize.height
            g.setFillColor(UIColor(red: 0.969, green: 0.957, blue: 1, alpha: 1).cgColor)
            g.fill(CGRect(x: 0, y: 0, width: w, height: h))
            g.setFillColor(color.cgColor)
            g.fill(CGRect(x: 0, y: 0, width: w, height: 46))
            text(name, at: CGPoint(x: w / 2, y: 24), size: 22, color: .white)
            text(step, in: CGRect(x: 15, y: 70, width: w - 30, height: 150), size: 20, color: darkInk)
            g.setFillColor(UIColor(white: 0, alpha: 0.1).cgColor)
            g.fill(CGRect(x: 20, y: h - 64, width: w - 40, height: 14))
            g.setFillColor(color.cgColor)
            g.fill(CGRect(x: 20, y: h - 64, width: (w - 40) * CGFloat(pct), height: 14))
            text("\(Int((pct * 100).rounded()))%", at: CGPoint(x: w / 2, y: h - 28), size: 26, color: darkInk)
        }
    }

    /// a soft round shadow, darkest in the middle
    static func contactShadow() -> CGImage? {
        render(CGSize(width: 128, height: 128), flipped: false) { g in
            let colors = [UIColor(white: 0, alpha: 0.55).cgColor, UIColor(white: 0, alpha: 0.25).cgColor, UIColor(white: 0, alpha: 0).cgColor] as CFArray
            guard let grad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0, 0.45, 1]) else { return }
            g.drawRadialGradient(grad, startCenter: CGPoint(x: 64, y: 64), startRadius: 0, endCenter: CGPoint(x: 64, y: 64), endRadius: 64, options: [])
        }
    }

    // MARK: particle sprites (drawn the normal way up)

    static func heart() -> CGImage? {
        render(CGSize(width: 64, height: 64), flipped: false) { g in
            g.setFillColor(UIColor(red: 1, green: 0.31, blue: 0.48, alpha: 1).cgColor)
            let s: CGFloat = 40, x: CGFloat = 32, y: CGFloat = 34
            g.move(to: CGPoint(x: x, y: y + s * 0.45))
            g.addCurve(to: CGPoint(x: x, y: y - s * 0.3), control1: CGPoint(x: x - s * 0.9, y: y - s * 0.05), control2: CGPoint(x: x - s * 0.45, y: y - s * 0.75))
            g.addCurve(to: CGPoint(x: x, y: y + s * 0.45), control1: CGPoint(x: x + s * 0.45, y: y - s * 0.75), control2: CGPoint(x: x + s * 0.9, y: y - s * 0.05))
            g.fillPath()
        }
    }

    static func zzz() -> CGImage? {
        render(CGSize(width: 64, height: 64), flipped: false) { _ in
            text("Z", at: CGPoint(x: 32, y: 32), size: 46, color: UIColor(red: 0.42, green: 0.435, blue: 0.839, alpha: 1))
        }
    }

    // MARK: text helpers

    private static func font(_ size: CGFloat) -> UIFont { .systemFont(ofSize: size, weight: .heavy) }

    private static func text(_ s: String, at p: CGPoint, size: CGFloat, color: UIColor) {
        let attrs: [NSAttributedString.Key: Any] = [.font: font(size), .foregroundColor: color]
        let str = s as NSString
        let sz = str.size(withAttributes: attrs)
        drawText(str, rect: CGRect(x: p.x - sz.width / 2, y: p.y - sz.height / 2, width: sz.width, height: sz.height), attrs: attrs)
    }

    private static func text(_ s: String, in rect: CGRect, size: CGFloat, color: UIColor) {
        let para = NSMutableParagraphStyle()
        para.alignment = .center
        let attrs: [NSAttributedString.Key: Any] = [.font: font(size), .foregroundColor: color, .paragraphStyle: para]
        drawText(s as NSString, rect: rect, attrs: attrs)
    }

    /// UIKit text follows the context's flip like every other shape, so in the flipped
    /// texture contexts it comes out upside down, matching the stored orientation.
    private static func drawText(_ s: NSString, rect: CGRect, attrs: [NSAttributedString.Key: Any]) {
        s.draw(in: rect, withAttributes: attrs)
    }
}
