import CoreText
import SwiftUI
import UIKit

// The neobrutalist look, after neobrutalism.dev: flat bold colour, thick black borders, hard
// offset shadows with no blur, DM Sans in heavy weights, and buttons that press down into their
// shadow when you point at them. Every value lives in Theme, which the laptop can change on the
// running app (DebugStream's /theme), so the look can be tuned without a rebuild.

@MainActor
final class Theme: ObservableObject {
    static let shared = Theme()

    /// window surfaces (neobrutalism.dev's pale blue background)
    @Published var background = Color(hex: "#DCE9FE")
    /// cards, rows, inputs
    @Published var surface = Color.white
    /// primary actions and the active tab
    @Published var main = Color(hex: "#5294FF")
    /// highlights: speech, hints, the selected row
    @Published var accent = Color(hex: "#FACC00")
    @Published var good = Color(hex: "#05E17A")
    @Published var bad = Color(hex: "#FF4D50")
    @Published var ink = Color.black
    @Published var border: CGFloat = 3
    @Published var shadow: CGFloat = 5
    @Published var radius: CGFloat = 8
    @Published var windowRadius: CGFloat = 14
    /// bumped on every change, so labels drawn once know to redraw
    @Published private(set) var version = 0

    /// apply values from the laptop: colours as hex, sizes as numbers
    func apply(_ q: [String: String]) {
        func color(_ k: String) -> Color? { q[k].map { Color(hex: $0.hasPrefix("#") ? $0 : "#" + $0) } }
        func number(_ k: String) -> CGFloat? { q[k].flatMap(Double.init).map { CGFloat($0) } }
        if let c = color("background") { background = c }
        if let c = color("surface") { surface = c }
        if let c = color("main") { main = c }
        if let c = color("accent") { accent = c }
        if let c = color("good") { good = c }
        if let c = color("bad") { bad = c }
        if let c = color("ink") { ink = c }
        if let n = number("border") { border = n }
        if let n = number("shadow") { shadow = n }
        if let n = number("radius") { radius = n }
        if let n = number("windowRadius") { windowRadius = n }
        version += 1
    }
}

/// DM Sans, bundled (SIL Open Font Licence, Fonts/OFL.txt)
enum NB {
    static func registerFonts() {
        for name in ["DMSans-Medium", "DMSans-SemiBold", "DMSans-Bold", "DMSans-ExtraBold", "DMSans-Black"] {
            guard let url = Bundle.module.url(forResource: name, withExtension: "ttf", subdirectory: "Fonts")
                    ?? Bundle.module.url(forResource: name, withExtension: "ttf") else { continue }
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
    }

    static func font(_ size: CGFloat, _ weight: Font.Weight = .medium) -> Font {
        let name: String
        switch weight {
        case .black: name = "DMSans-Black"
        case .heavy: name = "DMSans-ExtraBold"
        case .bold: name = "DMSans-Bold"
        case .semibold: name = "DMSans-SemiBold"
        default: name = "DMSans-Medium"
        }
        return .custom(name, fixedSize: size)
    }
}

/// whether the GazeButton around a view is being pointed at (it presses into its shadow)
private struct HoveredKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
    var nbHovered: Bool {
        get { self[HoveredKey.self] }
        set { self[HoveredKey.self] = newValue }
    }
}

/// The neobrutalist box: a flat fill, a thick black border, and a hard shadow offset down and to
/// the right. `pressed` slides it into its shadow, as a pressed button.
struct BrutalBox: ViewModifier {
    @EnvironmentObject private var t: Theme
    var fill: Color?
    var radius: CGFloat?
    var shadow = true
    var pressed = false

    func body(content: Content) -> some View {
        let r = radius ?? t.radius
        let shape = RoundedRectangle(cornerRadius: r, style: .continuous)
        let lift = pressed || !shadow ? 0 : t.shadow
        content
            .background(shape.fill(fill ?? t.surface))
            .overlay(shape.strokeBorder(t.ink, lineWidth: t.border))
            .background(shape.fill(t.ink).offset(x: lift, y: lift))
            .offset(x: pressed && shadow ? t.shadow : 0, y: pressed && shadow ? t.shadow : 0)
    }
}

extension View {
    func brutal(_ fill: Color? = nil, radius: CGFloat? = nil, shadow: Bool = true, pressed: Bool = false) -> some View {
        modifier(BrutalBox(fill: fill, radius: radius, shadow: shadow, pressed: pressed))
    }

    /// leave room for a box's hard shadow inside a fixed frame
    func roomForShadow(_ t: Theme) -> some View {
        padding(.trailing, t.shadow).padding(.bottom, t.shadow)
    }
}

// MARK: - components

enum NBKind { case main, neutral, accent, danger, good }

/// a button: bold label, bright fill, black border, hard shadow; it presses in when pointed at
struct NBButton: View {
    let id: String
    let title: String
    var icon: String?
    var kind: NBKind = .neutral
    var height: CGFloat = 44
    let action: () -> Void
    @EnvironmentObject private var t: Theme

    var body: some View {
        GazeButton(id, radius: t.radius, action: action) {
            NBButtonFace(title: title, icon: icon, kind: kind, height: height)
        }
    }
}

struct NBButtonFace: View {
    let title: String
    var icon: String?
    var kind: NBKind
    var height: CGFloat
    @EnvironmentObject private var t: Theme
    @Environment(\.nbHovered) private var hovered

    var body: some View {
        HStack(spacing: 8) {
            if let icon { Image(systemName: icon).font(.system(size: 15, weight: .black)) }
            Text(title).font(NB.font(17, .bold))
        }
        .foregroundStyle(kind == .danger ? Color.white : t.ink)
        .lineLimit(1)
        .padding(.horizontal, 18)
        .frame(height: height)
        .frame(maxWidth: .infinity)
        .brutal(fill(t), pressed: hovered)
    }

    private func fill(_ t: Theme) -> Color {
        switch kind {
        case .main: return t.main
        case .neutral: return t.surface
        case .accent: return t.accent
        case .danger: return t.bad
        case .good: return t.good
        }
    }
}

/// a square icon button
struct NBIconButton: View {
    let id: String
    let icon: String
    var kind: NBKind = .neutral
    var size: CGFloat = 44
    let action: () -> Void
    @EnvironmentObject private var t: Theme

    var body: some View {
        GazeButton(id, radius: t.radius, action: action) {
            NBIconFace(icon: icon, kind: kind, size: size)
        }
    }
}

struct NBIconFace: View {
    let icon: String
    var kind: NBKind
    var size: CGFloat
    @EnvironmentObject private var t: Theme
    @Environment(\.nbHovered) private var hovered

    var body: some View {
        Image(systemName: icon)
            .font(.system(size: size * 0.4, weight: .black))
            .foregroundStyle(kind == .danger ? Color.white : t.ink)
            .frame(width: size, height: size)
            .brutal(kind == .main ? t.main : kind == .accent ? t.accent : kind == .danger ? t.bad : kind == .good ? t.good : t.surface, pressed: hovered)
    }
}

/// tabs: a bordered bar, the active tab filled with the main colour and boxed
struct NBTabs: View {
    let id: String
    let names: [String]
    let selected: Int
    let pick: (Int) -> Void
    @EnvironmentObject private var t: Theme

    var body: some View {
        HStack(spacing: 4) {
            ForEach(Array(names.enumerated()), id: \.offset) { i, name in
                GazeButton("\(id)-\(i)", radius: t.radius, action: { pick(i) }) {
                    NBTabFace(name: name, active: i == selected)
                }
            }
        }
        .padding(4)
        .frame(height: 54)
        .brutal(t.background, shadow: false)
    }
}

struct NBTabFace: View {
    let name: String
    let active: Bool
    @EnvironmentObject private var t: Theme
    @Environment(\.nbHovered) private var hovered

    var body: some View {
        Text(name)
            .font(NB.font(17, .bold))
            .foregroundStyle(t.ink)
            .lineLimit(1)
            .frame(maxWidth: .infinity)
            .frame(height: 42)
            .background(RoundedRectangle(cornerRadius: t.radius - 2, style: .continuous).fill(active ? t.main : hovered ? t.surface : .clear))
            .overlay(RoundedRectangle(cornerRadius: t.radius - 2, style: .continuous).strokeBorder(active || hovered ? t.ink : .clear, lineWidth: t.border))
    }
}

/// a switch: a bordered capsule, filled when on, with a white thumb ringed in black
struct NBSwitch: View {
    let on: Bool
    @EnvironmentObject private var t: Theme

    var body: some View {
        ZStack(alignment: on ? .trailing : .leading) {
            Capsule().fill(on ? t.main : t.surface)
            Circle().fill(Color.white).overlay(Circle().strokeBorder(t.ink, lineWidth: t.border)).padding(4)
        }
        .overlay(Capsule().strokeBorder(t.ink, lineWidth: t.border))
        .frame(width: 60, height: 32)
    }
}

/// progress: a bordered white bar, filled with the main colour up to a black edge
struct NBProgress: View {
    let value: Double
    var color: Color?
    var height: CGFloat = 18
    @EnvironmentObject private var t: Theme

    var body: some View {
        GeometryReader { g in
            let w = max(0, min(1, value)) * g.size.width
            ZStack(alignment: .leading) {
                Rectangle().fill(t.surface)
                Rectangle().fill(color ?? t.main).frame(width: w)
                    .overlay(alignment: .trailing) { Rectangle().fill(t.ink).frame(width: value > 0.01 && value < 0.99 ? t.border : 0) }
            }
        }
        .frame(height: height)
        .clipShape(RoundedRectangle(cornerRadius: t.radius - 2, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: t.radius - 2, style: .continuous).strokeBorder(t.ink, lineWidth: t.border))
    }
}

/// a small bordered label
struct NBBadge: View {
    let text: String
    var fill: Color?
    var icon: String?
    @EnvironmentObject private var t: Theme

    var body: some View {
        HStack(spacing: 5) {
            if let icon { Image(systemName: icon).font(.system(size: 12, weight: .black)) }
            Text(text).font(NB.font(15, .bold))
        }
        .foregroundStyle(t.ink)
        .padding(.horizontal, 10)
        .frame(height: 30)
        .brutal(fill ?? t.accent, radius: t.radius - 2, shadow: false)
    }
}

/// a round avatar: the agent's colour, a black ring and bold initials
struct NBAvatar: View {
    let code: String
    let color: Color
    var size: CGFloat = 44
    @EnvironmentObject private var t: Theme

    var body: some View {
        Text(code)
            .font(NB.font(size * 0.36, .black))
            .foregroundStyle(t.ink)
            .frame(width: size, height: size)
            .background(Circle().fill(color))
            .overlay(Circle().strokeBorder(t.ink, lineWidth: t.border))
    }
}

/// a window: the pale background, a thick border, a hard shadow, and a bold header bar
struct NBWindow<Content: View>: View {
    let title: String
    var titleFill: Color?
    var trailing: AnyView?
    @ViewBuilder let content: () -> Content
    @EnvironmentObject private var t: Theme

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Text(title).font(NB.font(19, .heavy)).foregroundStyle(t.ink).lineLimit(1)
                Spacer(minLength: 8)
                if let trailing { trailing }
            }
            .padding(.horizontal, 18)
            .frame(height: 54)
            .background(titleFill ?? t.main)
            .overlay(alignment: .bottom) { Rectangle().fill(t.ink).frame(height: t.border) }
            content()
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
        .clipShape(RoundedRectangle(cornerRadius: t.windowRadius, style: .continuous))
        .brutal(t.background, radius: t.windowRadius)
    }
}
