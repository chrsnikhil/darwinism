# Agent Bots: visionOS UI spec (from Apple's HIG)

Builder spec for rebuilding the windows of the Agent Bots iPhone AR app (`OSViews.swift`, `Windows.swift`, placement in `BotStage.swift`) so they look and behave like visionOS.

- **Source:** Apple Human Interface Guidelines, fetched 30 Nov 2026 as JSON from `developer.apple.com/tutorials/data/design/human-interface-guidelines/<slug>.json`.
- **Local copies:** cached JSON, text and artwork in the session scratchpad (`scratchpad/hig2`, `scratchpad/hig3`, `scratchpad/hig3/img`).
- **Pages read:**
  - Foundations: `accessibility`, `app-icons`, `branding`, `color`, `dark-mode`, `design-principles`, `icons`, `images`, `inclusion`, `layout`, `materials`, `motion`, `privacy`, `right-to-left`, `sf-symbols`, `spatial-layout`, `typography`, `writing`, `immersive-experiences`.
  - Platform and inputs: `designing-for-visionos`, `eyes`, `gestures`, `augmented-reality`, `focus-and-selection`.
  - Components: `windows`, `ornaments`, `tab-bars`, `sidebars`, `split-views`, `toolbars`, `buttons`, `toggles`, `segmented-controls`, `lists-and-tables`, `alerts`, `sheets`, `popovers`, `widgets`, `progress-indicators`, `labels`, `gauges`, `sliders`, `menus`, `context-menus`, `scroll-views`, `page-controls`, `notifications`, `controls`, `live-activities`, `image-views`, `text-views`.
  - Patterns: `modality`, `launching`, `loading`, `feedback`, `onboarding`, `going-full-screen`, `settings`.

**How to read the tags**

| Tag | Meaning |
|---|---|
| **[HIG]** | Stated in the HIG text, on the page given by the slug. |
| **[Art]** | Measured by us from Apple's own artwork on that HIG page, using pixel analysis of the `@2x` images. It's an estimate, good to about ±10%. The HIG doesn't state it. |
| **[Derived]** | Calculated from HIG numbers. The working is shown. |
| **[Est]** | Our own choice or estimate. Not in the HIG. |

- "pt" is a window point, a point in the SwiftUI view that gets captured into the texture.
- "screen pt" is an iPhone point on the display.

---

## 1. Summary: the rules that matter most

1. **A point is an angle, so every window's text looks the same size.**
   - visionOS uses dynamic scale: a window's size scales with distance so it keeps the same apparent size [HIG `spatial-layout`, `windows`].
   - Our panels range from about 0.3 to 0.9 screen pt per window pt [Est, section 2], so text sizes differ wildly between windows.
   - Fix: give every window one ratio *k* of screen pt per window pt, worked out from the camera intrinsics when the window is placed.
   - Widgets are the exception. They have a fixed real-world size: a small widget is 158 pt = 268 mm [HIG `widgets`].
2. **Type.**
   - visionOS default text is 17 pt and the minimum is 12 pt [HIG `typography`, `accessibility`].
   - Body and title styles are bolder than on iOS [HIG `typography`].
   - On the phone, also keep `text pt × k ≥ 11 screen pt`, the iOS minimum [Derived]. That means 15 pt or larger at k = 0.75 for anything people read.
3. **Targets.**
   - Hit regions are 60×60 pt [HIG `buttons`, `accessibility`].
   - Centres of interactive items are at least 60 pt apart, with 16 pt or more between them [HIG `spatial-layout`, `eyes`, `layout`].
   - Buttons that are 60 pt or larger get 4 pt of padding [HIG `buttons`].
   - With k ≥ 0.73, a 60 pt hit region also meets iOS's 44 pt tap target on screen [Derived].
4. **Buttons.**
   - Shape: a circle for icon only. A capsule for text, or for icon and text. Text-only buttons in a vertical stack can be rounded rectangles [HIG `buttons`].
   - Sizes: 28, 32, 44, 52 and 64 pt [HIG].
   - A button on a window uses the thin-material fill. Borderless buttons only go in toolbars, ornaments, alerts and context menus [HIG].
   - A white fill with black content means "toggled on" and nothing else [HIG].
   - Use one or two prominent buttons per view [HIG].
5. **Glass.**
   - Glass is system-defined and can't be changed. It adapts its brightness, limits how much of the background shows through, and uses specular highlights and shadows [HIG `materials`, `windows`].
   - Vibrancy has three levels: label, secondary label, and tertiary label (tertiary for inactive elements only) [HIG].
   - The HIG gives no opacity values.
   - Painted glass has no blur, so it must be denser than the real thing. Check that text up to 17 pt reaches 4.5:1 contrast against a bright wall [HIG `accessibility`, Derived in section 5].
6. **Tab bar.**
   - It's vertical, fixed to the window's leading side, and always shows its symbols. Looking at it expands it to show labels [HIG `tab-bars`].
   - The tab you look at highlights first; the bar expands after a short delay [HIG `eyes`].
   - Measured from Apple's artwork [Art]: 68 pt wide, 44 pt items, 12 pt padding and gaps, about 198 pt wide when expanded.
7. **Ornaments.**
   - An ornament sits in a parallel plane slightly in front of the window, and is no wider than the window [HIG `ornaments`].
   - The toolbar runs along the bottom edge, above the window controls [HIG `toolbars`].
   - The window controls are a close button and a window bar below the window [HIG `windows`].
8. **Window defaults.**
   - 1280×720 pt, about 2 m away, glass background, with close, move and resize controls [HIG `windows`].
   - Keep empty space in a window to a minimum [HIG].
   - Corner radius is about 44 pt [Art].
9. **Colour.**
   - Use it sparingly on glass, and mainly in bold text and large areas [HIG `color`].
   - System colours use their dark values [HIG]. The current table has new hex values (blue is now `#0091FF`).
   - Never use colour alone to carry meaning [HIG `accessibility`].
10. **Hover.**
    - Highlight the whole interactive shape, and keep that shape rounded [HIG `eyes`].
    - Icon-only controls show a tooltip after a moment [HIG `buttons`, `segmented-controls`].
    - Custom hover effects come with no delay, a short delay or a long delay [HIG `eyes`]. No millisecond values are given.
11. **Alerts.**
    - An alert sits slightly in front of its window on the z-axis and stays anchored to it [HIG `alerts`].
    - It has a title, an optional message and up to three buttons. In a stack, the default button goes at the top and Cancel at the bottom.
    - An accessory view is at most 154 pt tall with a 16 pt corner radius.
12. **Widgets.**
    - They have real-world sizes; people can scale them from 75 to 125% [HIG `widgets`].
    - Mounting is elevated or recessed. On a desk, an elevated widget tilts back and casts a soft shadow.
    - Treatment is paper or glass. With glass, the foreground never dims.
    - There are two distance thresholds: far shows a simplified layout with bigger type, near shows the detailed layout.
13. **Motion.**
    - The HIG gives no durations.
    - Rules: no motion in the periphery, fade objects out and back in to relocate them, avoid sustained oscillation around 0.2 Hz [HIG `motion`].
    - With Reduce Motion on, use fades instead of moves, scaling and z animation [HIG `accessibility`].
14. **Text in the room.**
    - It always faces the viewer (billboarded) [HIG `typography`].
    - It keeps the same type size whatever the distance [HIG `augmented-reality`].
    - Text without a background is bold, with no shadow [HIG `typography`].
15. **UI-GUIDE.md** (the older guide) is mostly right, but:
    - its colour hex values are out of date;
    - its type scale is the iOS one, not from the HIG (the current HIG has no visionOS size table);
    - its motion timings and material recipes are its own, not Apple's.

---

## 2. Scale: points, distance and the phone screen

Sources: `windows`, `spatial-layout`, `widgets`, `images`, `typography`, `accessibility`, `augmented-reality`

### What the HIG states

| Fact | Value | Source |
|---|---|---|
| Default window size | 1280 × 720 pt | [HIG `windows`] |
| Where the first window opens | "about two meters in front", "apparent width of about three meters" | [HIG `windows`] |
| Point definition in visionOS | An angle, not a pixel count | [HIG `spatial-layout`, `images`] |
| Dynamic scale | Window scale grows as it moves away and shrinks as it comes closer, so it looks the same size at every distance | [HIG `spatial-layout`] |
| Fixed scale | Real-world size. Use it sparingly and only for non-interactive objects | [HIG `spatial-layout`] |
| Small widget | 158 × 158 pt = 268 × 268 mm at 100% | [HIG `widgets`] |
| Medium widget | 338 × 158 pt = 574 × 268 mm | [HIG `widgets`] |
| Large widget | 338 × 354 pt = 574 × 600 mm | [HIG `widgets`] |
| Extra large widget | 450 × 338 pt = 763 × 574 mm | [HIG `widgets`] |
| Extra large portrait widget | 338 × 450 pt = 574 × 763 mm | [HIG `widgets`] |
| Widget user scale | 75–125% | [HIG `widgets`] |
| Reading distance | "at least one meter away" for content people read over time | [HIG `eyes`] (Vision Pro optics; doesn't apply to a phone screen) |

### Derived from those numbers

- **Windows:** 1280 pt looks about 3 m wide at about 2 m. That's about 2.3 mm per pt at 2 m, or about **1.17 mm per pt per metre of distance**, which is about 0.067° per pt [Derived]. The HIG says "about", so treat this as ±15%.
- **Widgets:** 268 mm ÷ 158 pt = **1.70 mm per pt** at 100% scale, a fixed physical size [Derived].

### Converting to iPhone screen points

On the phone, what people read is the projected size in screen pt. Define:

- `F` = screen pt per metre of size at 1 m of distance: `F = fx × viewWidthPt / imageWidthPx`.
  - `fx` = `ARFrame.camera.intrinsics[0][0]`, in pixels.
  - `imageWidthPx` = `camera.imageResolution.width`.
  - This assumes landscape aspect-fill, which crops the 4:3 camera image top and bottom so the width maps 1:1.
  - Or measure it directly: `arView.project()` two world points 1 m apart at a known depth.
- `k` = screen pt per window pt = `(panelWidthMetres / panelWidthPt) / distance × F`.

**Estimate:** F is about 660 screen pt on an iPhone 17 Pro in landscape [Est]. That assumes fx ≈ 1450 px for a 1920 px-wide image, on an 874 pt-wide view. Measure it on the device.

### Current panels, with F ≈ 660 [Est]

| Panel (code) | Size (pt) | Width (m) | Typical distance | k now |
|---|---|---|---|---|
| Main window (`placeMain`, wall) | 760 × 468 | 0.55·d, clamped to 0.6–1.1 | 1–2.5 m | 0.38–0.52 |
| Main window (standing) | 760 × 468 | 0.5·d, clamped to 0.5–0.85 | 1–1.5 m | about 0.43 |
| Agent card (`placeCard`) | 340 × 470 | 0.20 | 0.6–0.9 m | 0.43–0.65 |
| Alert | 340 × 430 | 0.20 | 0.5 m | about 0.78 |
| Control Center | 384 × 226 | 0.26 | about 0.5 m | about 0.89 |
| Home | 520 × 300 | 0.50 | 0.8 m | about 0.79 |
| Widgets (`placeWidgets`) | 170 × 170 | 0.12 | 1–2 m | 0.23–0.47 |
| Name tags and speech bubbles | 0.6 mm per pt | — | 0.5–1 m | 0.40–0.79 |

So a 14 pt fact row in the main window lands at about 6.7 screen pt, and the 11 pt widget ETA at about 3–5 screen pt. Both are well under the iOS 11 pt minimum [HIG `typography`].

### Rules

| Rule | Value | Tag |
|---|---|---|
| One ratio for all windows when placed | k_window = 0.75. Compute width in metres = `size.width × 0.75 × d / F` once, at placement or move time, as visionOS does. Don't keep rescaling while the user walks around. | [Est], following [HIG `spatial-layout`] |
| Text in the room (tags, bubbles, hints) | k_label = 0.85, updated every frame so the screen size stays constant | [Est], following [HIG `augmented-reality`]: "use the same type size regardless of the distance" |
| Widgets | Fixed physical size: `mm = pt × 1.70 × userScale`, with userScale 0.75–1.25. Don't apply k. | [HIG `widgets`] |
| Smallest readable text in a window | `ceil(11 / k)` pt, which is 15 pt at k = 0.75 and 13 pt at k = 0.85 | [Derived] from iOS minimum 11 [HIG `typography`] |
| Screen tap target | 44 × 44 screen pt default, 28 × 28 minimum. At k = 0.75 a 60 pt hit region projects to 45 screen pt. | [HIG `accessibility`] (iOS row), [Derived] |
| Main window height on screen | At most about 80% of the 402 pt screen height, so total panel height ≤ about 430 pt at k = 0.75 | [Est] |
| Texture density | `pixelScale ≥ k × 3`, since the iPhone is @3x. That's 2.25 at k = 0.75. Use 3 so text stays sharp when the user leans in. | [Est]; [HIG `images`]: @2x "looks fine at common viewing distances" but not up close, and above @6x hurts performance |

---

## 3. Typography

Sources: `typography`, `accessibility`, `widgets`, `writing`

### What the HIG states

| Platform | Default size | Minimum size |
|---|---|---|
| iOS, iPadOS | 17 pt | 11 pt |
| visionOS | 17 pt | 12 pt |

[HIG `typography`, `accessibility`]

**visionOS specifics** [HIG `typography`]:

- SF Pro is the system font.
- "visionOS uses bolder versions of the Dynamic Type body and title styles."
- visionOS adds Extra Large Title 1 and Extra Large Title 2 for wide, editorial layouts.
- **The current HIG has no visionOS Dynamic Type size table.** It publishes tables only for iOS, macOS, tvOS and watchOS. Its iOS, iPadOS and visionOS tracking table is shared.

**iOS "Large (default)" text styles** [HIG `typography`], the closest published table:

| Style | Weight | Size / leading | Emphasized weight |
|---|---|---|---|
| Large Title | Regular | 34 / 41 | Bold |
| Title 1 | Regular | 28 / 34 | Bold |
| Title 2 | Regular | 22 / 28 | Bold |
| Title 3 | Regular | 20 / 25 | Semibold |
| Headline | Semibold | 17 / 22 | Semibold |
| Body | Regular | 17 / 22 | Semibold |
| Callout | Regular | 16 / 21 | Semibold |
| Subhead | Regular | 15 / 20 | Semibold |
| Footnote | Regular | 13 / 18 | Semibold |
| Caption 1 | Regular | 12 / 16 | Semibold |
| Caption 2 | Regular | 11 / 13 | Semibold (below the visionOS minimum, so don't use it) |

**Measured from the visionOS Music sidebar artwork** [Art `sidebars`]. Scale: 1.58 px per pt, calibrated on the 56 pt tab pitch, cross-checked against the 60 pt row pitch.

| Element | Measured size |
|---|---|
| Large title ("Library", "Playlists") | about 29–31 pt, bold |
| Section header ("Playlists") | about 19 pt, bold |
| Row label | about 17 pt |
| Subtitle and search placeholder | about 17 pt, secondary colour |

**General rules** [HIG `typography`]:

- Avoid Ultralight, Thin and Light weights.
- Get hierarchy from weight, size and colour.
- Keep truncation to a minimum.
- With three or more lines, don't use tight leading.
- The system font tracks itself at every size. Don't set `.tracking` yourself.
- Text in visionOS:
  - prefer 2D text;
  - white by default, for the most contrast on glass;
  - text with no background: make it bold and don't add shadows;
  - billboard any label tied to a point in space.

### Our type scale (window pt)

Sizes come from the HIG and artwork. Weights are [Est] unless marked.

| Role | Size | Weight | Used for |
|---|---|---|---|
| Page title | 29 [Art] | Bold | "Agents", "Market", "Activity", "Settings" |
| Detail title, alert title | 22 [HIG iOS Title 2] | Bold | Agent name in the detail view; "Allow Swapper?" |
| Section header | 19 [Art] | Bold | "Running", "Installed", "Today" |
| Row title, button label | 17 [HIG] | Semibold [HIG] | List rows, buttons, tab labels |
| Body | 17 [HIG] | Medium [Est, "bolder" body] | Sentences, chat lines |
| Secondary line | 15 [HIG iOS Subhead] | Medium | Row subtitles, ENS names, the alert message under a title (17 if it's the only text) |
| Metadata | 13 [HIG iOS Footnote] | Medium | Only where k ≥ 0.85 (Control Center, alert); otherwise 15 |
| Floor | `ceil(11/k)`, 15 at k = 0.75 | — | Nothing smaller, and `minimumScaleFactor` must never shrink text below it |

SwiftUI:

- Use `.font(.system(size: s, weight: w))` with these constants; the window is a fixed texture, so Dynamic Type doesn't apply.
- Use `.monospacedDigit()` for numbers that update.
- Don't use `.tracking` or `.kerning`.

---

## 4. Colour and vibrancy

Sources: `color`, `materials`, `accessibility`, `dark-mode`

### Vibrancy on glass [HIG `materials` > visionOS]

| Level | Use | Painted value for us [Est] |
|---|---|---|
| `label` | Standard text | White, 100% |
| `secondaryLabel` | Descriptive text: footnotes, subtitles | White, 72% (currently 0.6) |
| `tertiaryLabel` | Inactive elements only, where text doesn't need to be very legible | White, 45% |

The HIG gives no opacity values.

- Real vibrancy pulls light and colour forward from the surroundings; painted text can't. That's why the secondary value is higher than a web guess would be.
- Tab-bar artwork shows unselected glyphs at about 70–80% white [Art `tab-bars`].

### System colours: visionOS uses the dark values [HIG `color`]

| Name | Dark | Increased contrast (dark) |
|---|---|---|
| Red | `#FF4245` (255,66,69) | `#FF6165` |
| Orange | `#FF9230` (255,146,48) | `#FFA056` |
| Yellow | `#FFD600` (255,214,0) | `#FEDF43` |
| Green | `#30D158` (48,209,88) | `#4AD968` |
| Mint | `#00DAC3` | `#54DFCB` |
| Teal | `#00D2E0` | `#3BDDEC` |
| Cyan | `#3CD3FE` | `#6DD9FF` |
| Blue | `#0091FF` (0,145,255) | `#5CB8FF` |
| Indigo | `#6D7CFF` | `#A7AAFF` |
| Purple | `#DB34F2` | `#EA8DFF` |
| Pink | `#FF375F` | `#FF8AC4` |
| Brown | `#B78A66` | `#DBA679` |

Grays (dark) [HIG `color`, iOS table]:

| Name | Hex |
|---|---|
| Gray | `#8E8E93` |
| Gray 2 | `#636366` |
| Gray 3 | `#48484A` |
| Gray 4 | `#3A3A3C` |
| Gray 5 | `#2C2C2E` |
| Gray 6 | `#1C1C1E` |

- "Avoid hard-coding system color values" [HIG]. Our views already use `Color.blue`, `.green` and `.orange` under `.environment(\.colorScheme, .dark)` (`Windows.swift:166`). Those resolve to the values above, so keep using the named colours.

### Rules

**Colour on glass** [HIG `color` > visionOS]:

- Use colour sparingly on glass.
- Prefer colour in bold text and large areas. Colour in light text or small areas is hard to see.

**Inclusive colour** [HIG `color`, `accessibility`]:

- Don't rely on colour alone. Pair it with a symbol or a word. For example, the status pill is icon plus word.

**Colour on prominent controls** [HIG `color`, Liquid Glass colour]:

- Put colour in the background of prominent buttons, not in their glyph or text.
- Don't colour the backgrounds of several controls.

**Dark Mode** [HIG `dark-mode`, `materials`]:

- visionOS has no Dark Mode; glass adapts to what's behind it.
- Our fixed `.dark` scheme is correct.

### Contrast minimums [HIG `accessibility`, WCAG AA]

| Text | Minimum ratio |
|---|---|
| Up to 17 pt, any weight | 4.5 : 1 |
| 18 pt and up, any weight | 3 : 1 |
| Bold, any size | 3 : 1 |

---

## 5. Materials: glass, and how to paint it

Sources: `materials`, `windows`, `spatial-layout`, `images`, `ornaments`, `buttons`

### What the HIG states

**Window glass** [HIG `materials`, `windows`]:

- Windows use an "unmodifiable system-defined material called glass".
- Glass lets light, the environment and the room show through.
- It "limits the range of background color information" so contrast holds. It becomes brighter or darker with the surroundings.
- It uses "specular reflections and shadows to communicate the window's scale and position".
- "Retain the window's glass background."
- Prefer translucency to opaque colours.

**Materials for custom parts** [HIG `materials` > visionOS]:

| Material | Use |
|---|---|
| Thin | Interactive elements such as buttons and selected items |
| Regular | Separating sections, such as a sidebar or a grouped table view |
| Thick | A dark element that stays distinct on top of a regular background |

**Buttons on glass** [HIG `buttons` > visionOS]:

- A button on a glass window uses the thin material.
- A button floating in space uses glass.

**Ornament background** [HIG `ornaments`]: glass by default. Buttons on it can be borderless.

**Other rules:**

- Use thicker materials for fine text, thinner ones to keep context [HIG `materials`].
- Clear Liquid Glass over bright content can take a dark dimming layer at **35% opacity** [HIG `materials`]. This is iOS Liquid Glass guidance, but it's the only dimming number the HIG gives, and it's useful for name tags over bright walls.
- For text over spatial or busy imagery, prefer the feathered glass background [HIG `images`].

### What we can do (unlit texture, no backdrop blur)

**The contrast problem** [Derived; assumes RealityKit blends in linear light, so verify on device]:

- Glass with opacity `a` and linear luminance `Lg`, over a lit white wall at linear 0.69 (about sRGB 0.85, [Est]), gives `B = a·Lg + (1 − a)·0.69`.
- White text at 4.5:1 needs `B ≤ 0.183`. Secondary text at 72% white needs `B ≤ 0.129`.
- Today's glass top is sRGB 0.30 grey (linear 0.073) at 0.74. That gives B ≈ 0.23, so white text is only about 3.7:1 and fails. The bottom, at 0.17 grey and 0.80, gives B ≈ 0.16 and passes for white (about 5:1), but not for 72% secondary text.
- With base grey sRGB 0.18 (linear 0.027), the minimums are:
  - **a ≥ 0.77** for primary text;
  - **a ≥ 0.85** for secondary text.

**Painted glass recipe** [Est]:

| Layer | Value |
|---|---|
| Base fill | sRGB grey 0.18 at **0.86** opacity behind text. Up to ±0.03 lighter at the top for a sheen. |
| Rim | 1.5 pt stroke, white 0.45 → 0.08 → 0.22, top-leading to bottom-trailing. Today's rim is fine. |
| Grouped platter (the "regular" role) | White 0.06–0.08, no stroke |
| Button fill (the "thin" role) | White 0.18. [Art `buttons`]: the idle button reads about 20% lighter than its background. |
| Selected row or segment | White 0.16–0.20 |
| Recessed track (segmented control) | Black 0.20. Today's value is fine. |
| "Thick" element | Base at 0.92 |
| Name tag and speech-bubble fill | Grey 0.16 at 0.86. Today's value is fine. The 35% dimming rule above backs a dense fill. |

**Making painted glass adapt** [Est]. Split each window into two child planes:

1. **Backplate.** A rounded-rect mesh with its own material and no text.
   - Tint it by mixing in 15–20% of the average camera colour behind the window. Sample `ARFrame.capturedImage` at 2–4 Hz in the window's projected rectangle.
   - Scale its brightness by ±10% from `lightEstimate.ambientIntensity`.
   - Optionally make it a `PhysicallyBasedMaterial` with low roughness and clearcoat 1, so ARKit's environment probe adds a moving specular highlight as the phone moves.
2. **Content plane.** The captured SwiftUI texture on a transparent background, holding text and controls only.

What the split buys:

- Brightness and tint can change without re-capturing the texture.
- Text stays at full white, the same rule as the widgets' glass treatment.
- The highlight gives the specular feel described in [HIG `windows`].

---

## 6. Windows, ornaments and the window bar

Sources: `windows`, `ornaments`, `layout`, `toolbars`, `tab-bars`, `spatial-layout`, `context-menus`, `split-views`

### What the HIG states

**Anatomy and behaviour** [HIG `windows`]:

- A window has an upright glass plane, a close button, a window bar and resize controls.
- It can add a tab bar, a toolbar and ornaments.
- Choose an initial size that keeps empty areas to a minimum, a shape that suits the content, and minimum and maximum sizes.
- Keep any 3D depth in a window shallow; the system clips content that sticks out too far.
- The system adds highlights and shadows to views so they look like they have depth.

**Ornaments** [HIG `ornaments`]:

- An ornament sits in a parallel plane **slightly in front** of the window along z, and moves with the window.
- Keep it **the same width as the window or narrower**.
- Keep it visible.
- Use borderless buttons on it.
- Use as few ornaments as needed.

**Layout around the window** [HIG `layout`, `toolbars`, `context-menus`, `split-views`]:

- Centre the layout at large sizes [HIG `layout`].
- Put supplementary content in a split view or an adjacent window, not an ornament [HIG `layout`, `split-views`].
- The toolbar sits along the bottom edge, above the window-management controls, slightly in front along z [HIG `toolbars`].
- Never make a toolbar vertical, because the tab bar is vertical [HIG `toolbars`].
- Keep a context menu shorter than the window. The window controls sit above and below the window's edges [HIG `context-menus`].

**Depth** [HIG `spatial-layout`]:

- Use depth to separate large elements, like a tab bar or toolbar from its window.
- Not on small things.
- People refocus for each change in depth, so use few depth levels.

**The window's own controls:**

- "Avoid creating custom window UI ... without perfectly matching the system's look and behavior can make your app feel broken" [HIG `windows`].
- We have no choice on iOS, so match it closely or keep it minimal.

### Measured from Apple's artwork [Art]

From `sidebars` (Music), `toolbars` (Notes) and `sheets` (window).

| Item | Measurement |
|---|---|
| Window corner radius | About 44 pt. A continuous-corner fit of about 70 px at 1.58 px per pt. |
| Sidebar width | About 320 pt |
| Leading content inset | 27–29 pt |
| Page title cap top below the window top | About 30 pt |
| List row pitch | 60 pt |
| Selected row | 56 pt tall, radius about 14 pt, inset about 11–12 pt from the sidebar edges |
| Header "More" button | 44 pt circle, about 20 pt from the top and trailing edges |
| Tab bar | Vertically centred on the window; gap to the window about 32 pt |
| Toolbar | A capsule that overlaps the window's bottom edge by about 20% of its own height. Borderless glyphs about 60 pt apart. |
| Window bar at rest | A capsule grab bar about 16% of the window's width, centred under the window, with the close control as a **small dot** to its left. The bar is about 9 times as long as it is thick. On gaze, the dot becomes a close button. |

### Our main window (window pt) [Est unless tagged]

| Part | Spec |
|---|---|
| Picture | About 736 × 428 (now 760 × 468), so it stays at or under 80% of screen height at k = 0.75 |
| Glass | 640 × 380 (now 682 × 420); radius 44 [Art] (now 40); content padding 24 on all sides |
| Tab bar ornament | x = 0, width 68 [Art]; gap of 28 to the glass (artwork about 32); vertically centred on the glass |
| Window bar | Starts 12 below the glass; height 36; centred on the glass |
| Grab bar | 110 × 10, white 0.55 at rest, 0.9 on hover [Est] |
| Close control | A 12 pt dot (white 0.55) at rest, 12 pt left of the bar. On hover, a 44 pt circle with a 17 pt semibold `xmark`. Hit region 60 × 60. |
| z-offsets, if ornaments become their own planes | Tab bar and window bar about 1–1.5% of window width in front of the glass [Est; HIG says only "slightly"]. Alert about 3% [Est]. |

---

## 7. Tab bar ornament

Sources: `tab-bars`, `eyes`, `sidebars`, `sf-symbols`, `icons`

### What the HIG states

**Placement and behaviour** [HIG `tab-bars` > visionOS]:

- Always vertical, floating at a fixed position on the window's **leading** side.
- It expands when looked at; people look at a tab and tap to open it.
- While expanded, it may temporarily cover the content behind it.

**Content** [HIG `tab-bars`, `sf-symbols`]:

- Each tab has a symbol and a text label.
- The symbol is always visible; the labels appear on look.
- Keep labels short; one word where possible.
- Use filled symbols; tab bars prefer the fill variant.

**Rules** [HIG `tab-bars`]:

- The tab bar is for navigation, not actions.
- Don't hide or disable tabs.
- Use badges only for critical information.

**Gaze sequence** [HIG `eyes`]:

- The individual tab highlights **before** the bar expands, so people can pick it without waiting.
- The expansion is the "short delay" kind of hover effect.

**Sidebar inside a tab** [HIG `sidebars`]: allowed, but it must not switch tabs.

### Measured [Art `tab-bars`; @2x art at 2 px per pt]

| Part | Value |
|---|---|
| Collapsed bar | 68 pt wide; capsule, so radius 34; height = 12 + n·44 + (n − 1)·12 + 12, which is 236 for 4 tabs |
| Items | 44 pt circles, 12 pt padding to the bar edge, 12 pt gaps (56 pt pitch) |
| Glyph | About 16 pt visual height. Selected is white; unselected is about 70–80% white. |
| Selected item fill | About 15–30% white over the bar |
| Hovered item fill (expanded) | About 9% white over the bar |
| Expanded bar | About 198 pt wide. Pill 174 × 44; label starts about 50 pt from the pill's leading edge. The glyph stays where it was. |
| Label | Semibold, about Headline size (exact size not stated) |

**Our build:**

- Collapsed: 68 wide, padding 12, spacing 12, radius 34.
- Glyphs: `.system(size: 19, weight: .semibold)` [Est], filled symbols. Selected white on a white 0.20 circle; unselected white 0.75.
- Expanded: render to a separate small panel and cache both states, so the hover doesn't re-capture the main window.
  - Show it after a 300 ms dwell [Est]. Collapse 300 ms after the pointer leaves [Est].
  - Labels 17 semibold.

---

## 8. Controls: buttons, toggles, segmented controls, lists

Sources: `buttons`, `toggles`, `segmented-controls`, `lists-and-tables`, `accessibility`, `spatial-layout`, `eyes`, `layout`, `toolbars`, `writing`

### Button sizes in visionOS [HIG `buttons`]

| Shape | Mini 28 | Small 32 | Regular 44 | Large 52 | Extra large 64 |
|---|---|---|---|---|---|
| Circular | Yes | Yes | Yes | Yes | Yes |
| Capsule, text only | — | Yes | Yes | Yes | — |
| Capsule, text and icon | — | — | Yes | Yes | — |
| Rounded rectangle | — | Yes | Yes | Yes | — |

### Rules [HIG]

**Hit region and spacing** [`buttons`, `accessibility`, `spatial-layout`, `eyes`, `layout`]:

| Rule | Value |
|---|---|
| Hit region | At least 60 × 60 pt. The default control size is 60 × 60; the minimum is 28 × 28. |
| Centre-to-centre spacing | At least 60 pt |
| Space between items | 16 pt or more |
| Margin around each item's bounds | At least 16 pt, as an alternative to the 60 pt centres |
| Padding around buttons of 60 pt or more | 4 pt, so the hover effect doesn't overlap |
| Padding around elements, for accessibility [`accessibility`] | About 12 pt around bezeled elements, about 24 pt around unbezeled ones |
| Small and mini buttons | Don't put them in a vertical stack or horizontal row |

**Shape** [`buttons`, `eyes`]:

- Icon only → circle.
- Text only → capsule; use a rounded rectangle in a vertical stack.
- Icon and text → capsule.
- A button on its own → capsule.
- Rounder shapes are easier to look at steadily.

**Fill** [`buttons`]:

- Use a visible background, the thin material on a window.
- Borderless is only for toolbars, context menus, alerts and ornaments.
- **White fill with black content is reserved for the toggled-on state.**

**States** [`buttons`, Art]:

| State | Look |
|---|---|
| Idle | About 20% lighter than its surroundings |
| Hover | Lighter, brightest at the centre |
| Selected or toggled | White fill, black glyph |
| Unavailable | About 10% lighter, dimmed glyph |

Every custom button needs a press state.

**Tooltips** [`buttons`]: icon-only buttons show one after a moment. Text buttons don't need one.

**Style and roles** [`buttons`]:

- Show one or two prominent buttons per view, in the accent colour.
- Mark the preferred option with style, not size.
- A destructive button uses system red; never give it the primary role.

**Sound** [`buttons`]:

- visionOS buttons play a sound. "Audible feedback is especially important in visionOS, because the system doesn't play haptics."

**Labels** [`buttons`, `writing`]:

- Title-style capitalisation, starting with a verb ("Add to Cart").
- Segment labels are nouns in title case.

**Concentric corners** [`toolbars`]:

- Standard controls' corner radii are concentric with their bar's corners. Custom components must be too.

### Toggles [HIG `toggles`]

- visionOS adds nothing beyond iOS.
- Use the switch style only in a list row. It's green by default.
- Outside a list, use a button that behaves like a toggle, with its background changing with the state.
- Make the two states obviously different, and never by colour alone.
- Size: the iOS switch is 51 × 31 pt (UIKit default; not in the HIG).

### Segmented controls [HIG `segmented-controls`]

- Segments are equal width.
- About 5–7 segments at most in a wide layout, 5 on iPhone.
- Text or images, never mixed.
- Labels are nouns in title case.
- visionOS shows a tooltip on icon segments when looked at.
- Height is not specified. Use 44 pt segments in a 52 pt recessed track [Est].

### Lists [HIG `lists-and-tables`]

- Prefer text in lists.
- A navigation list keeps the selected row highlighted.
- Keep item text short.
- Truncate in the middle for identifiers.
- Interactive rows: 60 pt pitch, 56 pt selected highlight, radius 14 [Art `sidebars`].
- Read-only fact rows: 44 pt [Est], since the 60 pt rule covers interactive items only.

### Our components (window pt) [Est unless tagged]

| Component | Visual | Hit | Text |
|---|---|---|---|
| `PillButton` (capsule, text or icon + text) | 44 tall [HIG Regular], 20 horizontal padding, fill white 0.18 or `Color.blue` | 60 tall, full width | 17 semibold [HIG Headline] |
| Icon button (close, mic, stepper) | 44 circle [HIG Regular] | 60 × 60 | Glyph 17–19 semibold |
| Control Center tile | 60 circle, 4 pt padding [HIG] | 68 × 68 | Label 13 semibold below |
| List row (Agents) | 60 pitch, 56 highlight, radius 14 [Art] | Full row | 17 semibold / 15 secondary |
| Toggle row (Settings) | 60 tall, switch 51 × 31 | Full row | 17 medium |
| Segmented control | Track 52, segment 44, equal widths | Segment rect, at least 60 wide | 17 semibold |
| Chips (Talk prompts, Moves) | Capsule 44 tall, gaps ≥ 16, so the vertical pitch is ≥ 60 [HIG] | 60 tall | 15–17 semibold |

---

## 9. Hover, pointer and input

Sources: `eyes`, `gestures`, `augmented-reality`, `focus-and-selection`, `buttons`, `accessibility`

### What the HIG states

**The hover effect** [`eyes`]:

- Looking at an interactive element highlights it.
- The system never tells the app where people look before a tap.
- A component made of several elements, such as an icon plus a label, needs one containing shape to highlight.

**Custom hover effects** [`eyes`]:

- Delays: none (the default, for subtle effects such as a slider knob), short (tab bar expansion) or long (tooltips).
- No millisecond values are given.
- Keep at least one primary view unchanged between the two states.
- Use them sparingly.

**Visual comfort** [`eyes`]:

- Don't reveal new content next to the thing people are looking at.
- Don't fill the view with a repeating texture.

**Gestures** [`gestures`]:

- Indirect gestures (look, then pinch) are the default for UI.
- Direct gestures (touch) work best within reach and for infrequent use.
- Support tap everywhere.
- Don't require a particular hand.

**AR input** [`augmented-reality`]:

- When a gesture lands near an interactive object, assume it was meant for that object.
- Keep interactions simple.
- Update the scene at 60 fps.

**Focus** [`focus-and-selection`]: hover is separate from the keyboard and controller focus system.

### Our mapping

| Our input | visionOS equivalent | Spec |
|---|---|---|
| Hand pointer (thumb–index point) | Gaze | Highlight on pointer-over |
| Pinch | Indirect tap | Press on pinch |
| Screen tap | Indirect tap | Press on tap |
| LiDAR fingertip touch | Direct touch | Press on touch, with the existing proximity glow |

**Rules:**

1. **The highlight's shape matches the control** [HIG `eyes`, rounded shapes]:
   - circle for circular buttons;
   - radius h/2 for capsules;
   - radius 14 for rows.
   - Today's code caps the radius at 22 pt (`Windows.swift:401`), which turns 58–60 pt circles into rounded squares. Pass a radius when registering the button.
2. **The highlight looks like a soft, light-coloured fill:**
   - opacity 0.13, as today;
   - brighter at the pointer: a radial falloff of 100% to 50% across the shape [Est];
   - a press flashes it to 0.22 (today's value) and plays a click.
3. **Hit slop** [Derived from HIG `accessibility`, `augmented-reality`]:
   - Grow each registered rect to at least 60 × 60, centred on the control.
   - Then add slop: 12 pt for bezeled (filled) buttons, 24 pt for borderless ones, capped at half the gap to the nearest neighbour.
   - When several rects contain the pointer, pick the one whose centre is nearest, not the smallest (`Windows.swift:27-29`).
4. **Delays** [Est; HIG names only no, short and long delay]:
   - highlight: none;
   - tab bar expansion and close-dot expansion: 300 ms;
   - tooltip on icon-only buttons: 1 s.
5. **Feedback:**
   - Play a short click on every press [HIG `buttons`].
   - On iPhone, also play a light impact haptic for screen taps and fingertip touches [HIG `accessibility`: "use haptics in addition to audio cues"].

---

## 10. Alerts and sheets

Sources: `alerts`, `sheets`, `modality`, `spatial-layout`, `writing`

### What the HIG states

**Placement** [`alerts` > visionOS]:

- In the Shared Space, an alert appears **in front of the app's window, slightly forward along z**, and stays anchored to the window if it moves.
- In a Full Space, it's centred in the field of view.

**Content** [`alerts`]:

- A title, optional informative text and **up to three buttons**.
- visionOS alerts can also have an icon and an accessory view: **maximum 154 pt tall, 16 pt corner radius**.

**Copy** [`alerts`]:

- Use a direct title of no more than two lines.
- A full-sentence title takes sentence case and punctuation.
- Don't explain the buttons.
- Button titles are one or two words, verbs, in title case.
- "Cancel" is always the cancel title.
- Avoid "OK" unless the alert only informs.

**Order** [`alerts`]:

- In a stack, the default button goes **at the top** and Cancel at the bottom.
- In a row, the default button goes on the trailing side.
- Don't make a destructive action the default.

**Sheets** [`sheets`, `spatial-layout`]:

- A sheet floats in front of its parent window, dims it and takes over interaction.
- The window **recedes along z** so the sheet comes forward.
- Centre the sheet in view, never sliding up from the bottom edge.
- Don't cover most of the window.

**When to use them:** sparingly, never at launch, and not just to inform [`alerts`]. Use a modal view only for a distinct task [`modality`].

### Measured [Art `alerts`]

- A compact glass card about 25% of the parent window's width.
- Top to bottom:
  1. icon in an accent circle with a white glyph;
  2. bold title;
  3. secondary message;
  4. hairline separator, inset about 18 pt;
  5. **borderless full-width button rows**: Primary in semibold, then Secondary in regular.
- The alert glass reads lighter than the dimmed window behind it.

### Our install alert [Est unless tagged]

| Part | Spec |
|---|---|
| Placement | Anchored to the main window, centred on it, about 3% of the window's width in front. The parent dims (`dim = 1`, as today) and pushes back 2–3 cm along its normal [Est], per [HIG `spatial-layout`]. |
| Size | 340 wide, height to fit at most 430; radius 36 |
| Icon | 60 pt circle |
| Title | "Allow Swapper?", 22 bold |
| Message | ENS name, 15 secondary |
| Accessory | Permission list at most 154 tall, radius 16 [HIG]. Today's radius is already 16. |
| Buttons | Stacked: "Allow" prominent and on top [HIG], then "Don't Allow" bordered. Each 44 tall [HIG Regular] in a 60 hit region, so the pitch is at least 60 [HIG]. |
| Footnote | Fold "Your OS holds the keys..." into the message, or drop it: at most one informative paragraph [HIG]. |

---

## 11. Widgets (the progress frames on the wall)

Source: `widgets`

### What the HIG states

**What a visionOS widget is** [`widgets` > visionOS]:

- It's a 3D object placed on a horizontal or vertical surface.
- It stays there across sessions.
- It has a consistent real-world scale.
- It's full colour by default. When people tint it, it switches to accented rendering.

**Sizes:** see the table in section 2. People can scale a widget from **75 to 125%**.

**Distance thresholds:**

| Threshold | When | Layout |
|---|---|---|
| Simplified | Viewed from a distance | Fewer details, **larger type**, **no buttons or toggles** |
| Default | Viewed nearby | More detail, smaller type |

Keep the shared elements in both layouts.

**Mounting:**

| Style | Where | Look |
|---|---|---|
| Elevated (default) | Desk | Raised, "gently tilts backward", with a soft shadow |
| Elevated | Wall | Flush, like a picture frame; people choose from several system frame widths |
| Recessed | Walls only | Content set back into the wall, like a cut-out |

**Treatment:**

| Style | Behaviour | Use |
|---|---|---|
| Paper | The whole widget darkens and lightens with the room light | Print-like, artwork |
| Glass | Foreground stays bright and never dims; the background adapts | **Information-rich widgets** |

**Margins and text:**

- Margins are 16 pt; 11 pt for tight groupings.
- Content corners must be concentric with the widget's (`ContainerRelativeShape`).
- Text at least 11 pt; don't rasterise text.

**Updates:** animate data changes over **at most 2 s**.

**Measured** [Art `widgets`, Stocks small]:

- A light, almost white frame about 7.5% of the outer width on each side.
- Outer corner radius about 17% of the outer width.
- Black full-colour content inset with concentric corners.

### Our progress widgets

- **Size:**
  - Use a 158 × 158 pt picture: 16 pt margin [HIG] plus the frame drawn as the 3D slab.
  - Physical size is **201 mm at 75%** (the HIG minimum) or 268 mm at 100%, laid out in a 2 × 2 grid next to the main window rather than one column. Today's widgets are 120 mm.
- **Treatment:** glass.
  - Text and progress bar stay unlit at full brightness.
  - The background plate dims and brightens with `lightEstimate.ambientIntensity`, within ±15% [Est]. This needs the backplate and content split from section 5.
- **Layouts:** switch on on-screen size [Est threshold: projected k < 0.5 means far].
  - **Far:** avatar 44, percentage 34 bold, agent name 17 semibold, progress bar 8 tall. Nothing else, and no buttons.
  - **Near:** add the task (15) and the ETA (15). Don't shrink anything below 13.
  - Cross-fade between the two in 300 ms [Est]. Data changes animate over at most 2 s [HIG].
- **Frame:** keep the current extruded slab (`Edge depth 0.1`).
  - Frame thickness: about 7.5% of the outer width [Art].
  - Corner radius of the inner content: outer radius minus frame thickness.
  - Light frame colour, white 0.85–0.9, to match Apple's artwork [Art]. Our dark-grey frame is a valid choice but not what the HIG shows.

---

## 12. Home, app icons and Control Center

Sources: `app-icons`, `images`, `typography`, `gestures`, `buttons`

**What the HIG states:**

- **App icons** [`app-icons`]:
  - visionOS icons are **circular**, drawn on a 1024 × 1024 px square layout.
  - They're layered: a background plus one or two layers on top.
  - They subtly **expand when looked at**.
  - The system adds shadows between layers and an embossed look from the upper layers' alpha.
  - Don't draw a hole or concave shape in the background layer.
  - Text only when it's essential; a single-letter mnemonic is acceptable.
  - Keep the design simple.
- **Text without a background** (Home labels) [`typography`]: make it **bold** and **don't add shadows**.
- **Home and Control Center access** [`gestures`]:
  - In visionOS 2 and later, people open both from a palm-up hand gesture.
  - Looking upward is still available as an accessibility setting.
  - Our "look up" chevron matches the visionOS 1 behaviour, which is fine.
- **Control Center layout:** the HIG says nothing about it.
  - The only rule we can use is that a white fill with a black glyph means toggled on [`buttons`]. The current Control Center gets that right.

**Ours** [Est]:

**Home:**

- 76 pt icons; label 15 semibold.
- **Remove both `.shadow` calls** (`OSViews.swift:456-458`).
- Icon look: background gradient plus a white glyph layer, with a faint top highlight. This is today's `Avatar` and `appIcon`, which is fine.
- On hover, scale the icon to 1.05 [Est]. That needs each icon to be its own small plane, like `Label3D`, so the main texture isn't re-captured.
- Grid: 4 columns at 104 pt pitch, 18 gap, at most 3 rows. All pitches are at least 60.

**Control Center:**

- 60 pt circles with 4 pt padding [HIG].
- 80 pt columns.
- Labels 13 semibold (k is about 0.85 there).
- Glass radius 36.

---

## 13. Text in the room: name tags, speech bubbles, hints

Sources: `typography`, `augmented-reality`, `materials`, `eyes`

**What the HIG states:**

- Billboard any label tied to an object [`typography` > visionOS].
- Use "the same type size regardless of the distance" [`augmented-reality`].
- Prefer 2D text with no depth [`typography`, `spatial-layout`].
- Text without a background is bold with no shadow; text with a background needs enough contrast [`typography`].
- Don't pop new content up next to whatever people are looking at [`eyes`].

**Ours:**

- Keep `BillboardComponent` and the current views:
  - NameTag: 15 semibold, 32 tall;
  - SpeechBubble: 15 medium, radius 18;
  - HintPill: 17 semibold.
- Change `Label3D` from a fixed `metresPerPoint` (0.0006 for tags; `BotStage.makeLabels`) to a distance-based value updated each frame: `metresPerPoint = 0.85 × d / F` [Est].
  - That keeps a 15 pt tag at about 12.75 screen pt at any distance.
  - Clamp the change to ±20% per second so tags don't pump [Est].
- A speech bubble appears above the tag, never between the pointer and the control it's over.

---

## 14. Motion

Sources: `motion`, `accessibility`, `widgets`, `eyes`, `sf-symbols`

### What the HIG states

**General** [`motion`]:

- Add motion only for a purpose.
- Motion must be optional.
- Keep feedback motion short and precise.
- Avoid adding motion to interactions people do often.
- Let people interrupt an animation.

**visionOS** [`motion`]:

- Avoid motion at the edges of the field of view.
- For large moving objects, raise translucency or lower contrast, and keep windows fairly small.
- **To relocate an object, consider fading it out and back in** rather than moving it.
- Don't rotate the world.
- Give people a stationary frame of reference.
- **Avoid sustained oscillation, especially around 0.2 Hz.** Keep the amplitude low.

**Reduce Motion** [`accessibility`]:

- Tighten springs.
- Track gestures directly.
- **Don't animate depth (z).**
- Replace x, y and z transitions with **fades**.
- Don't animate into or out of blur.

**Widgets** [`widgets`]: animated data updates take at most 2 s.

**Durations, curves and springs:** the HIG gives **none**.

### Current code, and what to do

| Behaviour | Code now | Spec |
|---|---|---|
| Window appear and disappear | Opacity follows exp(−9·dt) (about 0.33 s to 95%); scale grows from 0.94 (`Windows.swift:291-303`) | Keep [Est]. With Reduce Motion, fade only, scale 1. |
| Window glide to a new spot | exp(−6·dt) (`Windows.swift:304-308`) | If it travels more than 0.3 m [Est]: fade out for 0.15 s, jump, fade in for 0.25 s [HIG fade-to-relocate]. Otherwise glide. With Reduce Motion, always fade. |
| Hover highlight | exp(−18·dt), about 55 ms time constant | Keep |
| Press flash | 0.22, decays at 4 per second | Keep, and add the click sound |
| Label appear | exp(−12·dt), scale from 0.9 | Keep; with Reduce Motion, no scale |
| Tab bar expand | None | 300 ms dwell, then a 200 ms width change [Est]. With Reduce Motion, a 150 ms cross-fade. |
| Widget value change | Instant | At most 2 s [HIG]. A 0.6 s bar fill [Est]. |
| Agent idle sway | `Agent.swift:595-596`: shoulders at 1.3 rad/s ≈ 0.21 Hz | Tiny amplitude on a small object, so it's acceptable. Don't let any window, tag or bubble bob near 0.2 Hz [HIG]. |

---

## 15. Accessibility rules that change the design

Sources: `accessibility`, `typography`, `materials`, `color`, `motion`

| HIG rule | Number | What it means for us |
|---|---|---|
| Support larger text | "at least 200 percent" [HIG] | Scale k with `UIApplication.preferredContentSizeCategory`: Large = 1.0, xxxLarge = 1.3, accessibility sizes up to 2.0 [Est]. Windows get physically bigger instead of re-flowing. |
| Contrast | 4.5 : 1 up to 17 pt; 3 : 1 at 18 pt and up, or bold [HIG] | Section 5 recipe; check on device against a white wall |
| Control size, visionOS | 60 × 60 default, 28 × 28 minimum [HIG] | Section 8 |
| Control size, iOS (screen taps) | 44 × 44 default, 28 × 28 minimum [HIG] | k ≥ 0.73 with 60 pt hit regions |
| Padding around elements | About 12 pt bezeled, about 24 pt unbezeled [HIG] | Hit slop, section 9 |
| Don't use colour alone | — [HIG] | Status is icon plus word |
| Reduce Motion | Fades instead of moves, no z or scale animation [HIG] | `UIAccessibility.isReduceMotionEnabled` |
| Reduce Transparency and Increase Contrast | Glass variants respond to them [HIG `materials`]; increased-contrast colours exist [HIG `color`] | `isReduceTransparencyEnabled`: glass to 0.95 [Est]. `isDarkerSystemColorsEnabled`: secondary text to 0.85 and rim to white 0.6 [Est]. |
| Bold Text | System fonts respond to it [HIG `typography`] | `isBoldTextEnabled`: step every weight up once |
| Comfort, visionOS | Keep UI in view, prefer horizontal layouts, slow the motion, don't anchor content to the head, avoid large repeated gestures [HIG] | Never pin windows to the camera; everything stays anchored in the world |
| Time-boxed UI | Avoid it [HIG] | Hints and speech bubbles stay until dismissed or until the agent speaks again |

---

## 16. The other Foundations and Components: what applies

| Page | What applies to us |
|---|---|
| `icons` | Interface icons share one size, weight and perspective. Match icon weight to the text next to it. Use the standard `xmark` for close and never the word "Close" [`toolbars`]. |
| `sf-symbols` | Nine weights matching SF; small, medium and large scales relative to cap height. Fill variants in tab bars, outline variants in toolbars and lists. Animations (bounce, pulse, rotate) only to communicate. |
| `images` | Vector art first. @2x is fine at normal distances but soft up close; above @6x costs performance. Text over busy imagery sits on feathered glass. |
| `app-icons` | Section 12 |
| `branding` | No visionOS notes. Use brand elements without letting them drown out content. |
| `inclusion`, `right-to-left` | No visionOS notes. The tab bar is on the **leading** side, so mirror it for right-to-left languages. |
| `privacy` | In visionOS the hover effect never reveals where people look. Ask for permissions in context. |
| `writing` | Pick one capitalisation style per element type and keep to it. Buttons and segments use title case (from `buttons` and `segmented-controls`). Keep window titles under 15 characters [`toolbars`]. Avoid jargon such as "ARKit" and "x402" in main copy [`augmented-reality`]. |
| `dark-mode` | Not supported in visionOS; glass adapts instead |
| `design-principles` | Familiarity: use concepts people know, keep things consistent, give clear feedback. That argues for matching visionOS exactly, not approximately. |
| `toolbars` | visionOS toolbar sits at the bottom, slightly forward; icon items reveal a label on look; no pull-down menus; at most 3 groups; one `.prominent` action on the trailing side. Optional: move the Agents detail actions (Pause and Open) into a bottom toolbar ornament. |
| `sidebars`, `split-views` | A sidebar inside a tab is fine; it must not switch tabs. Show extra information in a split view rather than a new window. |
| `progress-indicators` | Prefer determinate; fill from leading to trailing; keep it moving; describe it briefly; keep it in a consistent place. No visionOS sizes, so keep our 6–8 pt bar. |
| `labels`, `gauges`, `popovers`, `pickers`, `steppers`, `text-views`, `collections`, `boxes` | "No additional considerations for visionOS" |
| `sliders` | Prefer horizontal sliders in visionOS |
| `page-controls` | Read-only in visionOS |
| `scroll-views` | Not applicable: our windows don't scroll. If content overflows, paginate or cut it. |
| `menus`, `context-menus` | Show near the content they control; shorter than the window. Not used yet. |
| `notifications`, `controls`, `live-activities`, `status-bars` | Nothing for visionOS (the last three aren't supported there) |
| `launching` | No launch screen needed in visionOS. Start in a window, then offer immersion. |
| `immersive-experiences` | Shared Space versus Full Space. Not applicable to windows on an iPhone. |

---

## 17. UI-GUIDE.md: where it agrees with the HIG, and where it's wrong

| UI-GUIDE says | HIG | Verdict |
|---|---|---|
| Body 17, nothing under 12 | visionOS default 17, minimum 12 [`typography`] | Agrees. On the phone, also raise the floor to `ceil(11/k)`. |
| Type scale: Large Title 34 / Title 1 28 / ..., "visionOS sizes match iOS in points" | The current HIG has **no visionOS size table**. It says only that body and titles are bolder. Artwork shows a Large Title of about 29 pt. | **Correct the guide:** 34 is the iOS size; use 29 [Art]. Its weights are a reasonable reading of "bolder". |
| Inter letter-spacing formula | SF tracks itself; the HIG publishes the SF Pro tracking table | **Doesn't apply in SwiftUI.** Set no tracking. |
| Colours #0A84FF, #FF9F0A, #FF453A, #FFD60A, #BF5AF2, #5E5CE6 | Current dark values: #0091FF, #FF9230, #FF4245, #FFD600, #DB34F2, #6D7CFF [`color`] | **Out of date.** Green (#30D158) and Pink (#FF375F) are unchanged. Better: use the named SwiftUI colours. |
| Text 96% / 72% / 50% | Three vibrancy levels, no numbers [`materials`] | Agrees in structure; the numbers are the guide's own. Use 100 / 72 / 45. |
| Materials (blur 50 px, saturate 160%, and so on) | No numbers. Thin = buttons, regular = sections, thick = dark element [`materials`]. | The recipes are the guide's own and can't be used: there's no blur on iOS textures. |
| Targets 60, centres 60 apart | 60 × 60 hit, 60 pt centres, 16 pt gaps, 4 pt padding at 60+ [`buttons`, `spatial-layout`] | Agrees. It's missing the 16 pt gap and the 4 pt padding. |
| Toolbar buttons 44 tall in a 60 pt ornament | Regular button is 44 [`buttons`]; toolbar height isn't stated | Plausible |
| Tab bar 68 wide, 48 px items 8 apart; widens to 220 on look | Behaviour agrees [`tab-bars`, `eyes`]. Artwork: 68 wide, **44** items, **12** gaps, about **198** expanded. | **Correct the item size and gaps.** |
| Tab bar 20 px left of the window | Not stated; artwork about 32 pt | Use 28–32 [Art] |
| Window radius 46, platters 18, rows 16, concentric | Not stated. Concentric corners are required for toolbars and widgets [`toolbars`, `widgets`]. Artwork: window about 44, row highlight about 14. | Close enough. Use 44 and 14. |
| Prominent: one per view | "one or two per view" [`buttons`] | Agrees; the guide is stricter |
| White fill, black content reserved for toggles that are on | Same [`buttons`] | Agrees |
| Alert: buttons stacked, full width, 52 tall, prominent first | Default at the top of a stack [`alerts`]. Alert buttons may be borderless [`buttons`]; the artwork shows borderless rows. | Agrees on order. Either filled or borderless is valid. |
| Motion: 150 / 100 / 300 / 450 ms, cubic-bezier | No durations in the HIG | Fine as house values, but they aren't Apple's |
| Sentence case everywhere | Buttons and segments use title case; otherwise choose one style per element and keep to it [`buttons`, `segmented-controls`, `writing`] | **Correct the guide:** title case for button and segment labels |
| Status as icon plus word, never a lone dot | Don't rely on colour alone [`accessibility`, `color`] | Agrees |
| Reading surfaces at most 6° off front-on; no depth on text | Billboard text, prefer 2D, no depth on text [`typography`, `spatial-layout`] | Agrees in spirit; the 6° is the guide's own number |
| Name tag scales to 1.06 on focus | Not stated | House choice |
| Window 1040 × 660, padding 32, sidebar 300 | Default 1280 × 720 [`windows`]. Artwork: sidebar about 320, insets about 27–29. | It was for a laptop. On the phone, size from k (section 2). |

---

## 18. What to change in our UI (in priority order)

File references are to the files as they are now. `BotStage.swift` is being edited, so changes there are named by function.

1. **One scale for all windows.**
   - **Where:** `BotStage.placeMain`, `placeCard`, `placeFacingYou`, `placeControl`, `windowsChanged`; `Windows.swift` `SpatialPanel.place`.
   - **Change:**
     - Add a helper that reads `F = intrinsics[0][0] × viewWidthPt / imageWidthPx` from the current frame.
     - Set each panel's width when it's placed: `width = size.width × k × d / F`, with k = 0.75 [Est].
     - Replace the `clamp(d * 0.55, 0.6, 1.1)` and `clamp(d * 0.5, 0.5, 0.85)` formulas, and the fixed 0.2, 0.26 and 0.5 widths.
     - Keep clamps only to stop a window going through a wall.
   - **Rule:** dynamic scale and angular points [HIG `spatial-layout`]. Text becomes the same apparent size in every window.

2. **Resize the main picture so it fits the phone.**
   - **Where:** `OSViews.swift:9-20`, `PanelSize`.
   - **Change:**
     - `main` → 736 × 428;
     - `mainGlass` → x 96, y 0, w 640, h 380;
     - `mainTabs` → x 0, y 72, w 68, h 236;
     - `mainBar` → centred under the glass, y 392, h 36.
     - Cut content to fit, not the type size (item 5).
   - **Rule:** minimise empty areas and pick a sensible starting size [HIG `windows`]; it must fit at k = 0.75 [Est].

3. **The type scale.**
   - **Where:** every `.font(.system(size:))` in `OSViews.swift`.
   - **Change:** use the section 3 table, with a floor of 15. Specifically:

   | Lines | Element | Now | New |
   |---|---|---|---|
   | 181, 258, 293, 341 | Page titles | 26 bold | 29 bold |
   | 187, 201 | Row titles | 15 semibold | 17 semibold |
   | 189, 202, 217, 268, 566 | Subtitles and ENS names | 12/13/10 pt | 15 medium, white 0.72 |
   | 216 | Detail name | 20 bold | 22 bold |
   | 247, 249 | Facts | 14 | 17 |
   | 232, 533 | Permissions | 13 | 15 |
   | 259, 311, 365 | Body text | 13/14/12 | 15 or 17 |
   | 320, 321, 326 | Activity rows | 14/11/11 | 17 semibold / 15 / 15 |
   | 298 | Segment labels | 13 | 17 semibold |
   | 457 | Home labels | 14 | 15 semibold |
   | 511 | Control Center labels | 12 medium | 13 semibold |
   | 565 | Card name | 18 semibold | 22 bold |
   | 623, 646 | Steps and chat | 14 | 15 |
   | 666, 700 | Chips | 12/13 | 15 semibold |
   | 676 | Mic prompt | 13 | 15 |

   - **Also:** remove `minimumScaleFactor` wherever it can go below 15:
     - lines 666 and 700;
     - line 414. It's fine for the 30 pt percentage (30 × 0.6 = 18), but it can shrink the 17 pt status word to 10 pt. Use a factor of 0.9, or drop it for the status word.
   - **Rule:** [HIG `typography`] 17 default, 12 minimum, bolder weights; [Derived] phone floor.

4. **Hit regions and spacing.**
   - **Where:** `Windows.swift:20-62` (`GazeTarget.register`, `buttonID`, `GazeButton`).
   - **Change:**
     - `register` takes `minSize: 60`, `slop: 12` or `24`, and `radius`.
     - Grow the rect centred to at least 60 × 60, then add the slop, capped at half the distance to the neighbouring rects.
     - `buttonID` picks the nearest centre among the rects that contain the point.
   - **Rule:** 60 × 60 hit regions [HIG `buttons`]; 12 and 24 pt padding [HIG `accessibility`]; aim at the nearby object [HIG `augmented-reality`].

5. **Control sizes and pitch.**
   - **Where:** `OSViews.swift`.
   - **Change:**

   | Lines | Control | Now | New |
   |---|---|---|---|
   | 94-98 | `PillButton` | 40 tall, 14 padding, 15 pt | 44 tall, 20 horizontal padding, 17 semibold |
   | 278 | Get | 36 tall | 44 tall |
   | 570 | Card close | 32 | 44 circle |
   | 352, 356 | Steppers | 36 | 44 |
   | 686 | Mic | 40 | 44 |
   | 299, 577 | Segments | 30/32 tall | 44, in a 52 track with 4 inset, equal widths |
   | 509 | Control Center tiles | 58 | 60, plus 4 padding |
   | 380 | Toggle rows | 48 tall | 60, switch 51 × 31 |
   | 183-195 | Agents rows | — | 60 pitch (spacing 0, row 56 + 4); highlight radius 14 |
   | 661-673, 695-707 | Talk chips and Moves | 30-36 tall, 6 gaps | 44 tall, 16 gaps |

   - **Talk chips and Moves:** show at most 4 prompts (2 × 2) and at most 6 moves (3 × 2). Page or cut the rest.
   - **Rule:** button sizes [HIG `buttons`]; 60 pt centres and 16 pt gaps [HIG `spatial-layout`, `eyes`]; no small buttons in rows or stacks [HIG `buttons`].

6. **Painted glass legibility.**
   - **Where:** `Windows.swift:67-81` (`Glass`).
   - **Change:**
     - Fill sRGB 0.18 → 0.15 grey at **0.86 → 0.88**, replacing 0.30 @ 0.74 → 0.17 @ 0.80.
     - Keep the rim.
     - Secondary text `.white.opacity(0.6)` → 0.72 everywhere: lines 189, 202, 217, 247, 259, 268, 271, 311, 321, 326, 366, 418, 421, 530, 539, 566, 603, 677.
     - Tertiary 0.35 or 0.55 → 0.45 (lines 618, 624).
     - Then screenshot each window in front of a white wall and check 4.5:1 for ≤ 17 pt text.
   - **Rule:** glass "limits the range of background color" [HIG `materials`]; contrast [HIG `accessibility`].
   - **Constraint:** without blur, more opacity is the only lever.

7. **Hover highlight shape.**
   - **Where:** `Windows.swift:392-404`, `315`.
   - **Change:**
     - Use the radius registered in item 4 instead of `min(min(w,h)/2, 22*unit)`.
     - Draw the highlight from a radial-gradient texture: white 1.0 in the middle to 0.5 at the edge, at 0.13 opacity, centred on the pointer's position within the button.
     - Hold it at the button's size; don't stretch it.
   - **Rule:** hover highlights the whole rounded shape [HIG `eyes`]; rounded shapes [HIG `buttons`].

8. **Tab bar ornament.**
   - **Where:** `OSViews.swift:133-146`.
   - **Change:**
     - Width 68, padding 12, spacing 12, items 44, capsule radius 34.
     - Unselected glyph 0.55 → 0.75; glyph 19 semibold.
     - Leave a 28 pt gap to the glass.
     - Expanded state: a separate small `SpatialPanel` (about 198 × 236), shown after a 300 ms dwell. Label 17 semibold; the selected item gets a white 0.20 capsule.
     - Phase 2: draw the collapsed tab bar on its own plane, about 1% of window width in front.
   - **Rule:** [HIG `tab-bars`, `eyes`, `ornaments`], [Art] sizes.
   - **Constraint:** a hover can't re-capture the main window cheaply, so pre-render both states.

9. **Window bar.**
   - **Where:** `OSViews.swift:105-123`.
   - **Change:**
     - Keep the bar centred under the glass. It already is: the `Color.clear` spacer balances the close button. Keep that balance at the new sizes.
     - Grab bar 110 × 10 at white 0.55.
     - Close: a 12 pt dot drawn in the texture. On hover, show a pre-rendered 44 pt circle with a 17 pt semibold `xmark` (white 0.18 fill) on an overlay plane, like the highlight.
     - Hit region 60 × 60.
   - **Rule:** close button and window bar below the window [HIG `windows`]; dot at rest [Art `sheets`].

10. **Install alert.**
    - **Where:** `OSViews.swift:520-553`; `BotStage.windowsChanged` (alert placement).
    - **Change:** the section 10 layout.
      - Anchor to the main window, about 3% of its width in front; dim and push back the parent.
      - Stack the buttons with Allow (prominent) on top and Don't Allow below, each 44 tall at a 60 pitch.
      - Title 22 bold, message 15 at 0.72, accessory 154 max with radius 16.
      - Fold the footnote into the message.
    - **Rule:** [HIG `alerts`, `sheets`, `spatial-layout`].

11. **Widgets.**
    - **Where:** `OSViews.swift:399-433`; `BotStage.placeWidgets`, `makePanels`.
    - **Change:** the section 11 spec.
      - `PanelSize.widget` 158 × 158 with 16 margins.
      - Physical width 0.201 m (75%), or 0.268 m if the wall has room, in a 2 × 2 grid.
      - Far and near layouts.
      - Glass treatment: unlit content, light-reactive backplate.
      - Ambient-light modulation.
      - Data changes animate over at most 2 s.
    - **Rule:** [HIG `widgets`].

12. **Name tags and bubbles: constant on-screen size.**
    - **Where:** `Windows.swift:438-488` (`Label3D`); `BotStage.makeLabels`.
    - **Change:** `metresPerPoint` becomes a function of distance (`0.85 × d / F`), updated in `update(dt:)`. Keep the billboarding.
    - **Rule:** [HIG `augmented-reality`, `typography`].

13. **Home.**
    - **Where:** `OSViews.swift:437-476`.
    - **Change:**
      - Remove `.shadow` on the icons and labels (456 and 458).
      - Labels 15 semibold.
      - Optional: make each icon its own plane so it can scale to 1.05 on hover.
    - **Rule:** no shadows; bold text with no background [HIG `typography`]; icons expand on look [HIG `app-icons`].

14. **Status and colour.**
    - **Where:** `OSViews.swift:40-62` (`StatusPill`).
    - **Change:**
      - Replace the 7 pt dot with a symbol: `circle.dotted` for Working, `checkmark.circle.fill` for Done, `pause.circle.fill` for Paused.
      - Font 15 semibold, height 30.
      - Idle tint 0.6 → 0.72.
      - Keep the named system colours.
    - **Rule:** don't use colour alone; colour in bold text [HIG `color`, `accessibility`].

15. **Content budgets in the main window** [Est]. Glass 640 × 380, padding 24, usable 592 × 332, title 29 with 12 below.
    - **Agents:**
      - List column 240 wide: at most 4 rows at a 60 pitch, Running first, then Installed.
      - Detail 328 wide: header (avatar 52, name 22, ENS 15), 3 facts at 44, then the buttons.
      - Move the permissions list into the card or the alert.
    - **Market:** a list of 3 rows at 72 each: icon 44, name 17, author 15, a single line of fee or blurb, and a trailing Get button of 44. No 3-column cards.
    - **Activity:** segmented control (52), then 4 rows at 60 (17 / 15 / trailing amount 17 and time 15).
    - **Settings:** 3 toggle rows at 60 and a size stepper row at 60. Shorten the footnote to one line at 15.
    - **Rule:** minimise empty areas and use progressive disclosure [HIG `windows`, `layout`]; prefer text in lists [HIG `lists-and-tables`].

16. **Agent card.**
    - **Where:** `OSViews.swift:557-709`.
    - **Change:**
      - Size it from k (item 1).
      - Header: avatar 44, name 22 bold, ENS 15. The close button is a 44 pt circle (60 hit) at top-trailing. That's a deliberate deviation: a desk card can't have a window bar under it.
      - Segmented control as in item 5.
      - At most 4 steps, each at 15.
    - **Rule:** [HIG `buttons`, `segmented-controls`]; elevated desk mounting tilts back [HIG `widgets`]. The current 0.14 rad tilt and contact shadow are fine.

17. **Texture resolution.**
    - **Where:** `Windows.swift:155`; `makePanels`.
    - **Change:**
      - `pixelScale` 3 for the main window and card, 2.5 for the others.
      - Watch the `captured in ... ms` log. If capture goes over about 12 ms, keep 2.5 for main.
    - **Rule:** [HIG `images`] raster resolution trade-off; [HIG `augmented-reality`] 60 fps.

18. **Motion and Reduce Motion.**
    - **Where:** `Windows.swift:291-318`; `Label3D.update`.
    - **Change:** the section 14 table.
      - Fade to relocate when a move is over 0.3 m.
      - With Reduce Motion: no 0.94 scale-in, no glide, no label scale.
    - **Rule:** [HIG `motion`, `accessibility`].

19. **Sound and haptics on press.**
    - **Where:** `SpatialPanel.pressed()`, `Windows.swift:417`.
    - **Change:**
      - Play a short system-like click.
      - Light impact haptic for screen taps and fingertip touches.
    - **Rule:** [HIG `buttons`] audible feedback; [HIG `accessibility`] haptics with audio.

20. **Accessibility settings.**
    - **Where:** new code in `AgentStore` or `BotStage`.
    - **Change:** read `preferredContentSizeCategory`, Reduce Transparency, Darker System Colors, Bold Text and Reduce Motion, and apply the section 15 mappings.
    - **Rule:** [HIG `accessibility`].

21. **Copy.**
    - **Where:** `OSViews.swift:259`, `362`.
    - **Change:**
      - "Agents other people publish. You pay their author per run, over x402." → "Agents other people publish. You pay the author each run." Move "x402" to a footnote, if it's needed at all.
      - "Put the agents somewhere else" → "Move Agents".
    - **Rule:** avoid jargon [HIG `augmented-reality`]; buttons are verbs in title case [HIG `buttons`].

---

## 19. What we can't replicate, and the best approximation

| visionOS behaviour | Why we can't | Best approximation |
|---|---|---|
| Glass with real blur, luminance clamping and vibrancy | No backdrop blur on a captured texture (iOS SwiftUI isn't on 3D surfaces) | Dense painted fill (0.86–0.88, section 5); a separate backplate tinted by the average camera colour and the ambient intensity; PBR clearcoat for specular. Optional (not prototyped yet): a frosted backplate textured with a downsampled, blurred `capturedImage` sampled in screen space, at 15–30 Hz. |
| System hover effect (highlight following the gaze, out of process) | No gaze; any change to the texture means a re-capture | A 3D overlay plane per control (exists today), shaped like the control, with a radial falloff at the pointer. Tab bar expansion and close-button reveal are pre-rendered states on overlay or separate planes. |
| Ornaments on their own z-plane in front of the window | One texture per window | Phase 1: same plane (today). Phase 2: separate small `SpatialPanel`s (tab bar, window bar, toolbar) about 1% of window width in front. |
| Dynamic scale (a point is an angle) | Our panels have physical sizes | Set width from k × d / F at placement (section 2). Labels update every frame. |
| Dynamic Type | The texture has a fixed layout | Scale k with the content-size category (larger window) |
| Scrolling and Look to Scroll | No scrolling in captured windows | Paginate with buttons, or cut content to fit (item 15) |
| Text fields and the keyboard | No input in captured windows | Voice (the mic), preset chips |
| Window resize controls | Not built | Skip, and fix window sizes. Document it as a deviation. |
| Spatial audio click on press | — | An ordinary 2D click, plus iPhone haptics (the phone has them; Vision Pro doesn't) |
| Widgets that respond to real lighting (paper style) | Unlit materials | Modulate the backplate with `lightEstimate.ambientIntensity` for glass treatment. For paper treatment, modulate the whole widget. |
| Specular highlights and window shadows from the system | No system renderer | Rim stroke, extruded edge slab (exists), soft shadow sprite on walls and desks (exists), optional PBR backplate |
| Palm-up gesture for Home and Control Center | No hand-pose UI for that | Keep the "look up" chevron, the visionOS 1 behaviour still offered as an accessibility option [HIG `gestures`] |

---

## 20. Gaps: what the HIG doesn't specify, so we choose

Everything here is our choice. Values marked [Art] are the best evidence we have; the rest are [Est].

1. **visionOS type sizes, leading and weights for each style.**
   - The HIG gives only 17 / 12 and "bolder".
   - Artwork suggests Large Title about 29, Title 3 about 19, body 17.
   - Leading: use SwiftUI's default line height.
2. **Window metrics.**
   - Corner radius (about 44 [Art]), content padding (24), sidebar width (about 320 [Art]), title position.
3. **Ornament geometry.**
   - z-offset ("slightly in front"); gap to the window (about 32 [Art]); the toolbar's overlap with the bottom edge (about 20% of its height [Art]).
   - Window bar: length, thickness and gap; the close control's size at rest and when revealed.
4. **Glass optics.**
   - Opacity, tint, blur and specular values; vibrancy opacities; thin, regular and thick material values.
5. **Hover.**
   - Highlight colour and opacity; the falloff; delays in ms for short and long (we use 300 ms and 1 s).
6. **Motion.**
   - Every duration, curve and spring.
7. **Control dimensions not in the button table.**
   - Switch size on visionOS (we use the iOS 51 × 31); segmented control and track height (44 / 52); progress bar thickness (6–8); list row heights for read-only rows (44).
8. **Alerts and sheets.**
   - Alert width (artwork about 25% of the window; we use 340); sheet default size; how far the parent recedes.
9. **Widgets.**
   - The distance thresholds in metres (we switch on projected k < 0.5).
   - The system frame widths; paper and glass optical values; recessed depth.
10. **Home View and Control Center.**
    - No layout guidance at all: icon size, grid, label style, tile layout.
11. **Points to metres.**
    - Only "1280 pt, about 2 m, about 3 m apparent" (≈1.17 mm per pt per metre ±15%) for windows, plus the widget table (1.70 mm per pt).
12. **Everything phone-specific.**
    - k (0.75), k_label (0.85), F (measure it), text floor (`ceil(11/k)`), pixelScale (3), the main window's on-screen budget (80% of height), hit slop.
    - iOS-on-screen rules [HIG `typography`, `accessibility`] are the closest anchors.
13. **Name tag and speech bubble sizes.**
    - Attachments aren't specified; we keep tags 32 tall at 15 semibold and bubbles at 15 medium.
