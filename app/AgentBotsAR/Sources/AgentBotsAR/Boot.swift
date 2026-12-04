import SwiftUI
import UIKit

/// What plays when the app opens, in the neobrutalist look: on a yellow screen, three chunky
/// blocks in the agents' colours drop in and bounce, the "AGENT OS" plate slams down with its hard
/// shadow, then the screen splits open, top and bottom, onto the room (the AR session has been
/// mapping underneath all along). About three seconds.
struct BootView: View {
    let done: () -> Void
    @EnvironmentObject private var t: Theme
    @State private var blocks = [false, false, false]
    @State private var plate = false
    @State private var open = false

    private let colors = [Color(hex: "#57a8f2"), Color(hex: "#f4a65c"), Color(hex: "#5ccf8d")]
    private let codes = ["WT", "NR", "SW"]

    var body: some View {
        GeometryReader { g in
            ZStack {
                // the screen splits in two and slides away, top up and bottom down
                VStack(spacing: 0) {
                    t.accent.overlay(alignment: .bottom) { Rectangle().fill(t.ink).frame(height: 4) }
                        .frame(height: g.size.height / 2)
                        .offset(y: open ? -g.size.height / 2 - 20 : 0)
                    t.accent.overlay(alignment: .top) { Rectangle().fill(t.ink).frame(height: 4) }
                        .frame(height: g.size.height / 2)
                        .offset(y: open ? g.size.height / 2 + 20 : 0)
                }
                VStack(spacing: 26) {
                    HStack(spacing: 18) {
                        ForEach(0..<3, id: \.self) { i in
                            Text(codes[i])
                                .font(NB.font(26, .black))
                                .foregroundStyle(t.ink)
                                .frame(width: 74, height: 74)
                                .brutal(colors[i], radius: 12)
                                .rotationEffect(.degrees(blocks[i] ? Double(i - 1) * 6 : 0))
                                .offset(y: blocks[i] ? 0 : -g.size.height)
                        }
                    }
                    Text("AGENT OS")
                        .font(NB.font(46, .black))
                        .foregroundStyle(t.ink)
                        .padding(.horizontal, 26)
                        .padding(.vertical, 10)
                        .brutal(t.surface, radius: 10)
                        .scaleEffect(plate ? 1 : 2.2)
                        .opacity(plate ? 1 : 0)
                    Text("Your agents, in your room")
                        .font(NB.font(17, .heavy))
                        .foregroundStyle(t.ink)
                        .opacity(plate ? 1 : 0)
                }
                .opacity(open ? 0 : 1)
            }
        }
        .ignoresSafeArea()
        .allowsHitTesting(!open)
        .onAppear {
            for i in 0..<3 {
                withAnimation(.spring(response: 0.5, dampingFraction: 0.55).delay(0.15 + Double(i) * 0.15)) { blocks[i] = true }
            }
            withAnimation(.spring(response: 0.35, dampingFraction: 0.6).delay(0.95)) { plate = true }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.05) { UIImpactFeedbackGenerator(style: .heavy).impactOccurred() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.4) {
                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                withAnimation(.easeIn(duration: 0.55)) { open = true }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 3.1) { done() }
        }
    }
}
