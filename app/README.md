# Agent OS on the iPhone (AR, native)

Build the native AR app from this Windows laptop with [xtool](https://github.com/xtool-org/xtool) and install it on the iPhone. No Mac is needed.

`AgentBotsAR/` is the iPhone app: the toy-character agents living in your room. Its AR shell was started on 30 Nov - 1 Dec 2026, just before ETHGlobal Agentic Markets (3-10 Dec), and is declared as prior work (the main README's Disclosure). The colony parts were written during the event.

## The colony in AR (written during the event)

- `ColonyClient.swift` reads the colony engine (`colony/`): `GET /state` every 3 s and live events
  over `GET /events` (SSE); approve and deny go out as `POST` with the owner token.
- One 3D character per living agent (up to 8), painted by its genome (`Colony.swift` ports `tint()`
  and the plain-words genes from `colony/src/genome.ts`). Births grow in with a bounce; deaths grey
  out and sink. Trades, sales, lessons and on-chain rejections float over the agent as bubbles.
- Windows (`ColonyViews.swift`): Colony (agents, family tree, nursery curve, laws), the agent card
  (DNA, books, thinking, and a "make it cheat" demo button), the approval window, and the Vitals
  and Fitness widgets on the wall.
- Settings: the engine URL (`http://<laptop IP>:8790`) and the owner token (from `colony/.env`).
  From the laptop you can also set them over USB: `/colony?url=...&token=...` on the debug port.
- With no engine reachable yet, a built-in sample colony is shown (marked OFFLINE).

## What's set up

| Piece | Where | Notes |
|---|---|---|
| Linux | WSL `Ubuntu-24.04`, user `chris` (passwordless sudo) | Reinstalled 30 Nov; the old distro was removed on 29 Nov. Default NAT networking. |
| Swift 6.4.3 | `~/.local/share/swiftly` | Installed with swiftly. |
| xtool 1.24.0 | `/usr/local/bin/xtool` (AppImage) | `/usr/local/sbin/xtool` is a wrapper that starts the iPhone relay first. |
| iPhone link | `iphone-relay`, plus `tools/usbmux_relay.py` (Linux scripts in `tools/wsl/`, installed by `setup_relay.sh`) | Reaches the phone through Windows' Apple Devices service (127.0.0.1:27015). |
| USD tools | `~/.venvs/usd` (usd-core) | Compacts the exported bots. |
| Bot models | `agent-os-mockup/assets/bots/*.usdz`, `rig.json` | Copied into `AgentBotsAR/Sources/AgentBotsAR/Bots/`. |

**How the iPhone link works.** WSL's mirrored networking failed on this laptop with error 0x8007054f, which left Linux with no network. The portproxy route in xtool's docs needs admin rights. So instead:
- In WSL, `socat` listens on 127.0.0.1:27015.
- For each connection, it runs `tools/usbmux_relay.py` with Windows Python through WSL interop.
- That script connects to Windows' 127.0.0.1:27015.

xtool and `ideviceinfo` use it through `USBMUXD_SOCKET_ADDRESS=127.0.0.1:27015`.

## What you do once

1. **Download Xcode 27.1:** https://developer.apple.com/download/all/?q=Xcode
   - Sign in with an Apple ID. Leave the `.xip` in Downloads.
   - xtool only extracts the iOS SDK from it. Xcode never runs.
2. **Run `setup-phone.cmd`** and follow its prompts:
   - **Apple ID:** sign in with your password and the 2FA code.
     - A free Apple ID is enough. It means 7-day installs and at most 3 apps.
     - Free sign-in goes through Apple's private APIs, so xtool's docs suggest a throwaway Apple ID.
   - **iOS SDK:** it builds the SDK from the `.xip`. This step takes a while.
   - **iPhone:** plug it in with a cable, unlock it and tap Trust.
3. **On the iPhone, after the first install attempt:**
   - Settings > Privacy & Security > Developer Mode > On. The phone restarts.
   - Settings > General > VPN & Device Management > your Apple ID > Trust.

## Build and install

Run `run-on-phone.cmd`. It does three things:
1. Syncs `AgentBotsAR/` into `~/AgentBotsAR` in Linux, because building on `/mnt/c` is slow.
2. Builds the app.
3. Installs it on the phone.

To build only, run `wsl -d Ubuntu-24.04 -- bash -l /mnt/c/Users/chrsn/Desktop/ARCA/agent-os-ar/run.sh build`.

## What the app does

It's a native port of `agent-os-mockup/bots.html` (the toy-character agents), handheld and written in SwiftUI and RealityKit.

Nothing is drawn on the screen itself, as on a headset. The windows, labels and hints are objects in the room. The only screen overlays are the boot screen and Apple's "move your phone" coaching at the start.

- **Boot screen** (`Boot.swift`): a ring draws itself in the agents' colours, "Agent OS" settles in, then the black opens from the middle onto the room. The room starts mapping underneath, so it costs no time.
- **Home** (the app menu): tap the screen with two fingers anywhere, as you'd press the Digital Crown, or open it from Control Center. It holds the three agents, Market, Activity, Agents, Settings, YouTube and Record.
- **Control Center:** look up (about 30 degrees, held a moment) and pinch the chevron. It has Home, the main window, widgets, Record, hands, hiding behind real objects, YouTube and surface tints.
- **YouTube** (`YouTube.swift`): the real YouTube website in a window in the room. Open it from Home or Control Center.
  - **How it's drawn:** iOS can't put a web page onto a 3D surface, and YouTube doesn't hand apps its video stream. So a live web view sits over the camera view, bent onto the window's opening every frame with a perspective transform. It's interactive and plays with sound.
  - **How it behaves:** you touch the page directly, and its window bar moves it like any other window.
  - **Limits:** it always draws on top, it can trail the room slightly when you move fast, and pinching doesn't work inside the page.
- **Portal** (`Portal.swift`, not on Home or Control Center for now; YouTube took its place): a window onto a beach or the mountains, switched with the Beach / Mountains control under it.
  - **The footage:** real 4K timelapses from Wikimedia Commons (CC BY 3.0; credits in `Media/CREDITS.txt`). Both are locked-off shots, because a real window doesn't fly around the way a drone shot does. Each loops with a crossfade, on a screen far inside a separate RealityKit world seen through a portal in the window's opening.
  - **Parallax:** a short glowing tunnel leads in from the opening, and motes of light drift at different depths. The layers shift against each other as you move.
  - **It's a normal window:** move it, push or pull it, or post it on a wall.
- **Record My View:** two-finger tap for Home and tap Record, or tap the screen with three fingers.
  - **While recording:** a red "REC 0:12 · Stop" pill floats at the top left of your view.
  - **Stopping:** point at the pill (pinch or tap it) or tap with three fingers again. The video, with the agents' voices, saves to Photos.
- **Moving windows:** pinch the grab bar under a window (or pinch-and-hold any window, or long-press it on the screen) and move.
  - **Posting:** point at a wall that faces you, at least 0.8 m away, and the window goes onto it flush, with a glowing outline showing where. Let go to post it. Point at open space and it floats, facing you.
  - **Standing:** the card and widgets can also stand on a desk or shelf.
  - **Push and pull:** while pinching, move your hand away and the window goes further; bring it back and it comes closer. LiDAR measures how far your hand is from the phone. The same works for carrying agents.
  - **Pinning:** every window you put down is pinned with an ARKit anchor, so it stays on the same real spot as ARKit refines its map.
- **Hiding behind real objects is off by default.** The LiDAR mesh is a few centimetres rough and cut flickering holes in windows posted on walls. visionOS never lets the room hide its windows either. It's a setting.
- **Pointing, the visionOS way:**
  - **No cursor:** whatever you point at glows. The pointer is your free hand (the point between thumb and index finger) or, with no hand in view, the middle of the view.
  - **Pinch:** press what's lit, or pick an agent up (pinch and move, or pinch and hold) and carry it.
  - **Tap the screen:** presses what's under your finger.
  - **Touch a window within reach** (about 80 cm) with your index fingertip. A soft light grows under it as you come close, and the touch presses (LiDAR depth at the fingertip).
  - **Focus:** the window you point at stays bright and the others fade back.
- **Show less:**
  - An agent's name appears only while you look at it.
  - Its speech bubble shows only while it talks.
- **Touch on the agents:**
  - **Tap an agent:** it gets booped and its card opens.
  - **Hold and drag:** picks it up. It dangles and flails, then lands on the real surface under your finger.
  - **Rub its head:** pets it (heart eyes and hearts).
- **Talking:** the card's Talk tab has suggestions and the mic (on-device speech recognition). The agent answers from its live task, speaks in its own pitch with a moving mouth, and acts it out.
- **On the characters:** blinking lids, pupils and face that follow the phone, brows, 13 expressions, a live progress badge, the phone screen during phone tasks, and work props.
- **Code:**
  - `Pose.swift`: joints, poses, the reach solver, all clips and expressions.
  - `Agent.swift`: the brain (tasks, physics, walking, poses, faces, replies).
  - `BotStage.swift`: AR, surfaces, where the windows go, pointing, hands, touch, labels and particles.
  - `Windows.swift`: windows as objects (`SpatialPanel`), labels (`Label3D`), hover buttons (`GazeButton`).
  - `OSViews.swift`: what the windows show.
  - `AgentStore.swift`: the data behind them, published only when it changes.
  - `HandTracker.swift`: hand pose, pinch and fingertip depth.
  - `FaceArt.swift`: the printed graphics. `Voice.swift`: voice in and out. `RigSpec.swift`: reads `Bots/rig.json`.

## Redoing the bot models

1. **Export.** With the mockup server running, run `python tools/export_bots.py`. It loads `bots.html` headless and calls `botsDebug.exportUSDZ(i)` and `botsDebug.rigSpec()`.
2. **Compact.** Run `wsl -d Ubuntu-24.04 -- bash -l /mnt/c/Users/chrsn/Desktop/ARCA/agent-os-ar/tools/wsl/compact_bots.sh`. It flattens each file to binary with `usdz_compact.py` (USD tools in `~/.venvs/usd`). Each toy character goes from about 2 MB to 170-340 KB, with 19 named joints (`body`, `face`, the arms, the legs, `eyeL`/`R`, `pupilL`/`R`, `top`) plus `lidL`/`R` and about 40 meshes.
3. **Copy.** Copy the files into `AgentBotsAR/Sources/AgentBotsAR/Bots/`.

`rig.json` holds the joint tree, rest positions, constants, hand poses and tasks for the Swift port.

## Seeing what the phone sees (debugging)

- **Live view:** with the app open and the phone on USB, `python tools/phone_stream.py OUTDIR` records the app's AR view as numbered JPEGs, about 4 a second.
  - It travels over the cable through Windows' Apple Devices service.
  - Each frame is marked with the hand tracking (thumb, index tip, pointer, clicks, taps), what's being pointed at, the frame rate, and the tracking, mapping and light state.
  - `python tools/stream_sheet.py OUTDIR` tiles the frames into contact sheets.
- **Log:** `bash tools/wsl/app_log.sh OUTFILE SECONDS`, run in WSL, records the app's log and picks it up again after a USB drop.
- **Crash reports:** `idevicecrashreport -k DIR` in WSL.

## Known limits

- **No simulator on Windows.** Every test runs on the phone.
- **Swift 5 language mode.** It keeps strict concurrency checking out of the way.
- **Painted glass.** The windows can't blur the room behind them the way visionOS glass does.
- **Free Apple ID.** The install expires after 7 days; run `run-on-phone.cmd` again.
