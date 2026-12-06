# Visual changelog (5 Dec 2026, refine pass on film-v5)

Summary, newest preview first: out/preview/film-v13.mp4 (final state of this pass).

- Sets: every drawn scene now stands in a room in the reference's manner (`Room` in props.tsx:
  deep-teal skirting, darker-paper floor with faint boards, chair rail, a darker wainscot below
  it). Darwin is out of doors (ground, grass tufts, the finches' tree). Colony Hall is a stage
  with crossing spotlights. Set dressing: snake plants, wall clocks, a framed price chart, a
  funeral wreath. All in the palette, inked and misregistered like the cast.
- Title design: a ruled title-card frame (`TitleRule`) on the title, the four chapter cards,
  the end card and the credits; the end ribbon reads THE [mark] COLONY; the credits close on an
  iris (`Iris`) into picture-tube teal.
- Splits: each handbook card carries a figure caption (FIG. 1 ... FIG. 8) under it.
- Legibility: gene tags, law steps, family-tree labels, rally and result chart labels, recipe
  meanings, stamps, USD, the cheat card's caption, all brought up to read at 1080p and half size.
- Staging fixes: the idea scene's welcome bots now appear (inside the shot), problem's figures
  stand clear of the caption bar, twin's labels and gauge reading untangled, rally's SOLD TOO
  EARLY is a callout with a leader, podium bulb clear of the banner, suspects' labels clear of
  the section label, exhibits end on an ON THE RECORD stamp, the repo URL is on screen ~1.8 s.
- Untouched: narration, segment timings, live slots and test cards, race.json, palette, fonts.

Render note: on this laptop `remotion render src/index.ts` sometimes times out starting the
headless browser. What worked every time: `npx remotion bundle src/index.ts --out-dir=<dir>`,
then `npx remotion render <dir> Film out/... --scale=0.5 --timeout=120000`, retried up to 3x.

Rule for this pass: refine, never redesign. Same paper, palette, fonts, ink, twos and threes,
slams, splits, test cards, caption bar. Narration, segment timings, live slots and race.json untouched.

## Iteration 1 (sweep of film-v5)

What I saw:
- Drawn scenes stood on a bare page: characters floated with no ground (piggy, which, idea,
  names, podium, twin, out, darwin, the problem tiles). The reference always stages people in a
  room (wall, skirting, floor band, the odd chalkboard or locker).
- The handbook card is drawn at 78%, so its small print was 15-17 px at 1080p: the gene tags'
  subtitles, the law steps' sub-lines, the family tree's "THE COLONY / PARENT / CHILD", the rally
  chart's axis, the stamps. The result chart's labels (JUST HOLDING, HBAR, A BIRTH / A DEATH) too.
- idea: the three welcome bots were scheduled after the shot ends (never seen).
- twin: "BOUGHT. DID NOTHING." ran off the right edge.
- piggy: the "AT REAL HBAR PRICES" plate sat on top of the caption bar.

What I changed:
- New `Room` set piece (props.tsx): a skirting board in deep teal with ink edges, a floor in the
  darker paper (the mottle shows through), faint floorboards running to a vanishing point, an
  optional chair rail. Drawn in its own gently boiling sheet inside the camera, so it pushes and
  shakes with the shot. Used in piggy, which, idea, names, twin, out, darwin and every tile of the
  problem's zoom-out (clipped to its tile, so the grid reads as a building of little offices).
- New `Plant` (a snake plant in a tapered pot on splayed legs, mid-century) in idea and names;
  the existing `Clock` on the idea wall.
- podium: Colony Hall is now a stage: two flat spotlight beams crossing on the speaker, the stage
  floor, a curved apron in deep teal with the audience in front of it; podium and speaker raised
  onto the stage.
- idea: the welcome bots hop in under the sign as it lands and wave (inside the shot now).
- Legibility: gene tags rebuilt bigger (60/35 px, subtitles in Barlow Condensed), helix and bot
  shifted left to make room; law step sub-lines 31 px Barlow; family-tree labels 27 px; tree and
  DNA stamps bigger; rally axis in Bebas 32/34; result chart labels in Bebas 34-36; finch labels 34.
- twin: the scoreboard's posts reach the floor; its label moved inside the frame.
- piggy: the price plate moved up off the caption bar.

Reverted: nothing yet (first plant drawing, a sparse rubber plant, replaced by the snake plant).

## Iteration 2 (title design, cards, finishing)

What I saw:
- Chapter cards: good type, but they read as a slide, not a finished 1960s title card; the hero's
  coin and hand ran to the frame edge.
- End card: the ribbon's "THE COLONY" was centred, so the mark covered it: a blank ribbon.
- Credits: no sign-off; the film just stopped.
- ch3: Darwin's "I think" in Yellowtail read as "/think".
- Recipe card: the meanings (26 px) and the icons were small for a full-frame card.
- Problem: the office tiles were bare above the people.

What I changed:
- `TitleRule` (frame.tsx): a ruled title-card frame (heavy rule, hairline inside, an orange diamond
  at each corner), boiling gently; on every chapter card with a footer in the margin,
  "AGENT OS · A HANDY HANDBOOK HOW-TO", and on the credits. Chapter hero moved inside the rule.
- End card: the ribbon now reads THE [mark] COLONY (Ribbon takes "THE|COLONY" and offsets).
- Credits: an `Iris` closes on the Watcher over the last 12 frames, ring by ring on twos, into the
  picture tube's dark teal (not black). The segment length is unchanged.
- ch3: "I think" set in Special Elite so it reads.
- Recipe: meanings 31 px; the icons a size up.
- Problem tiles: a chair rail and a wall clock in every office.

Reverted: nothing.

## Iteration 3 (splits, result, twin)

What I saw (stills): every split has an empty paper area under the handbook card, while the TV
side has its plaque; result chart's ON-CHAIN stamp sat on the HBAR label; twin's THRIVE! crossed
the scoreboard's corner.

What I changed:
- Split takes a `fig` caption printed under the handbook card, as a handbook captions its figures
  (FIG. 1 Born with DNA ... FIG. 8 The chain says no). It balances the plaque on the right.
- result: ON-CHAIN stamp raised above the receipts, the HBAR label shows.
- twin: THRIVE! lowered clear of the scoreboard.
- First full render attempt of v6 failed (headless browser timed out at 30 s); rerun with --timeout.
- v6 rendered (out/preview/film-v6.mp4, 5592 frames) from a pre-built bundle; the two earlier
  attempts timed out while starting the headless browser.

## Iteration 4 (sweep of film-v6)

What I saw: the room sets, title rules, figure captions, iris and the end ribbon all read well at
half size and at full size (checked 1:1 crops of podium and names: boil, misregistration and line
weights match the cast). Left over:
- darwin: with a floor under him, the finches' branch now stuck out of thin air.
- piggy: the wall between RULE No. 1 and RULE No. 2 was still bare.
- small print left: the FIG captions (27 px), the cheat card's "THE COLONY'S RULES" (24 px at 78%).

What I changed:
- darwin is out of doors: `Room outdoor` (ground in the darker paper, a horizon line, ink grass
  tufts), and the finches' tree stands at the right edge (brown trunk, a green and mint crown off
  the top of frame); the branch grows out of it.
- piggy: a framed price chart (brown frame, cream mat, an orange line going up) hangs on the wall
  between the two rules, on a picture wire.
- FIG captions 29 px; "THE COLONY'S RULES" 30 px.

Reverted: nothing.

## Iteration 5 (sweep of film-v7 at new moments: 18% and 65% into every segment)

What I saw: v7 (5592 frames) holds together; chapter cards, splits, rooms, result and end read
cleanly. Left over: the title and end cards were the only title cards without the ruled frame;
in a contact sheet the end ribbon's words jumped onto the title ribbon's curve (both used the SVG
id "ribbonPath": harmless in the film, one ribbon per frame, but fragile).

What I changed:
- Title and end cards get the `TitleRule` in deep teal. The rule holds still while the camera
  pushes in behind it (the scene's Cam split in two around the rule), so its corners never leave
  the frame.
- Ribbon text paths get an id per ribbon.
- Title: the Reader lands with its feet inside the rule.

Tried and kept out: putting the rule inside the camera (its corners were pushed off the frame).
- v8 rendered (out/preview/film-v8.mp4, 5592 frames).

## Iteration 6 (sweep of film-v8 at 40% and 85%, motion strips of dna, podium, idea, credits)

What I saw:
- podium: with the speaker raised onto the stage, the idea bulb over its head touched the bottom
  of the COLONY HALL banner.
- problem: the company man's shoes sat under the caption bar (true in v5 too).
- dna: the Watcher, moved left for the bigger gene tags, still points into the helix on each gene.
- idea: the welcome bots hop in, land squashed on the floor and wave; credits iris closes cleanly
  on the Watcher's face.

What I changed:
- podium: the bulb hangs lower and right, clear of the banner.
- problem: the company man and the agents stand higher (feet at y 955, one constant `FEET` for
  the man, the wallet's flight and the runner), the office floor and rail raised to match.

Reverted: nothing.
- twin: the gauge's reading moved under its pivot, where the needle never crosses it (it used to
  sit inside the arc and the needle cut through it); the scoreboard lowered 18 px off the section
  label.
- v9 rendered (out/preview/film-v9.mp4, 5592 frames; two browser-start failures, third attempt ok).

## Iteration 7 (sweep of film-v9 at 55% and 95%)

What I saw:
- credits: the repo URL typed on at one character a frame and was only whole for about 0.8 s
  before the iris; the one line a judge needs to copy.
- rally: "SOLD TOO EARLY" sat on the rising line, and the falling Reader landed on the axis label.
- out: the grave stood in a bare room (two thirds of the frame empty paper).

What I changed:
- credits: the URL types on three characters a frame from frame 18; it is whole from frame 29 to
  the iris (about 1.8 s).
- rally: "SOLD TOO EARLY" is a chart callout: the label up in the clear, a dashed leader down to
  the point where it sold. The Reader's fall is capped above the axis.
- out: a chair rail and a funeral wreath (green, a red bow) on the wall, off to the right so the
  ghost rises clear of it.

Reverted: the wreath's first spot, straight above the grave: the ghost rose through it and its
bow muddled the ghost.
- v10 rendered (out/preview/film-v10.mp4, 5592 frames).

## Iteration 8 (compared the rooms against the reference's offices; sweep of v10)

What I saw: the reference's offices have two-tone walls (a darker band below a rail); ours were
one flat tone above the skirting. The suspects' labels (which) rode up into the section label as
the camera pushed in. The badge's "USD" was 17 px at 1080p.

What I changed:
- `Room`: below the chair rail the wall is a shade darker (the darker paper at 32%), a wainscot.
  Subtle on purpose; it applies to every room with a rail (piggy, which, idea, names, problem, out).
- which: the three suspects' labels sit 28 px lower, clear of THE SUSPECTS label all through the push.
- badge: "USD" 27 px.

Reverted: nothing.
- v11 rendered (out/preview/film-v11.mp4, 5592 frames).

## Iteration 9 (sweep of film-v11 at 8% and 70%)

What I saw: openings and builds read in order (numerals, then CHAPTER, then title; cards fill
beat by beat). The three exhibits (HashScan, ENS, Etherscan) end on the last tick with the
lower right quarter of the frame empty and no closing beat.

What I changed:
- Proof: once the last point is ticked, the clerk stamps the exhibit ON THE RECORD (deep-teal
  rubber stamp, 18 frames after the last tick), in the empty lower right of the notes column.

Reverted: the stamp's first spot (it sat on the manicule's cuff); moved up and right.
- v12 rendered (out/preview/film-v12.mp4, 5592 frames).

## Iteration 10 (sweep of film-v12 at 50% and 90%; final)

What I saw: nothing broken; the exhibits' stamps, rooms, title rules, callouts and iris all hold.
One crowding left on the title card: "A HANDY HANDBOOK HOW-TO" ran into the Reader's antenna.

What I changed: the typed line's tracking 8 -> 6 and its centre 15 px left; it now clears the Reader.

Final preview: out/preview/film-v13.mp4.

---

# Second pass (night of 5-6 Dec 2026): textures, animation, assets, text alignment

Rule for this pass, as before: refine, never redesign. Narration, segment timings, live slots and
test cards, race.json, palette and fonts untouched. Previews: out/preview/film-v14.mp4 onward.

## Iteration 1 (1:1 crops of v13 against the reference's frames)

What I saw:
- Paper: our mottle was soft "clouds" only; the reference's aged stock has sponged blotches with
  firmer edges, taller than wide, over the clouds.
- Fills were flat vector colour; in the reference every cel (the cream faces, the orange suits)
  carries the print's fine tooth and a soft, patchy unevenness.
- Ink: at 3x zoom our outlines were stair-stepped (the boil's displacement map samples without
  smoothing) and lumpy (its second octave); the reference's lines are smooth and soft-edged.
- The flat panels laid out as boxes (handbook card, plaques, word panels, exhibit page, the live
  mat, the chapter cards' rule) had perfectly straight CSS edges next to boiling drawings.
- dna: the gene tags ran under the handbook card's right edge; "MUST EARN A LIVING" was clipped
  by it. podium: "THE MOTION" touched the lectern's sides.

What I changed:
- `Paper`: a third mottle layer (`sponge`: sharper-edged blotches, taller than wide, 10%), the
  clouds a touch lighter (26% -> 22%); over everything, cels included, a fixed `Print` layer in
  soft-light (neutral on average, so the palette stays put): a soft patchy unevenness (20%) and a
  fine paper tooth (20%).
- `BoilDefs`: one octave instead of two (the same boil, without the lumps) and a 0.55 px blur
  after the displacement, so edges are soft printed lines, not stair-steps.
- `EDGE` / `EdgeDefs` (ink.tsx): the same boil for HTML panels, defined once per shot in Paper.
  The handbook card, plaques, Slam's word panels, the exhibit page and its tag, the live mat and
  the chapter cards' orange rule now boil like the drawings; their lettering and the live pictures
  sit on top, unfiltered and crisp.
- dna: gene tags 392 wide (from 420) at x 400; the stamp size 30, inside the card.
- podium: "THE MOTION" 44 px, lower on the lectern where it is wider.
- The company man's flat-top was a plain brown box; now a crew cut with rounded corners, the
  hairline dipping at the front, a few bristles.

Reverted: the first strength of the print layers (55% / 50%, and 16% sponge): it washed the frame
out and the tooth read as heavy noise. Dialled down to the values above after side-by-sides.
- v14 rendered (out/preview/film-v14.mp4, 5592 frames, 7.4 min; the extra layers cost ~20%).

## Iteration 2 (end-state frames of every scene in v14, at half size)

What I saw:
- result: the headline block (+3.6%, its panel and the REPLAYED line) sat inside the plot; the
  orange line ran through the panel's end and the subtitle. With new race data it could land
  anywhere on them.
- darwin: "Mr. Charles Darwin" ran straight on into THICK BEAK / THIN / LONG, one line of type.
- ch3: YOUR FAMILY NAME touched the Watcher's antenna ball.
- recipe: THE COLONY HAS ALL THREE ran to the card's edge and across the header rule.
- end: the tagline sat on the caption bar (18 px gap after the push), the group 23 px right of centre.
- piggy: EVERY TICK. on the caption bar's line.
- problem: 24 copies of one man in one orange suit.

What I changed:
- result: the headline is a row above the plot (+3.6% at left, the panel and the REPLAYED line
  beside it); the plot runs from y 320 to 760 below it, so no data can reach the type.
- darwin: 1859 and the name 100 px left and 18 px up; THIN and LONG go faint (35%) once their
  birds have flown.
- Chapter titles: measure 1060 (from 1150), so long titles stop short of the hero.
- recipe: `Stamp` takes "|" for a line break; the stamp reads THE COLONY / HAS ALL THREE in the
  header's clear corner.
- end: tagline 24 px up and 22 px left. piggy: EVERY TICK. 46 px up.
- problem: each office's man has his own suit (orange, mustard, tan, the Reader's brown, deep
  orange) and hair (brown, ink, light brown); the centre office keeps the hero's orange (`Owner`
  takes `suit` and `hair`).

Reverted: nothing.

## Iteration 3 (motion strips: idea, twin, podium, out)

What I saw:
- idea: after the second shrug the company man held one drawing for 1.3 s (only the "?" there).
- twin: once THRIVE! landed, the live counter froze at $1042 for 2 s.
- podium: the speaker held one pose for the whole motion, mouth shut, hand still.
- out: the stamp landed on the swapper and nothing in it reacted.

What I changed:
- idea: while he waits his eyes go left, back, right (6-frame holds) and the "?" rocks on its point.
- twin: the thriving counter keeps ticking a dollar either way (needle and percentage with it).
- podium: the speaker talks (mouth open and shut on a 6-drawing beat), its raised hand jabs the
  air, the idea bulb's rays flicker orange and ink.
- out: the stamp squashes it (1.08 x 0.9, past itself, settled) and a bead of sweat runs down.

Reverted: nothing.

## Iteration 4 (sweep of film-v15 at 15% and 55% into every segment)

What I saw:
- The panels boil now, but the TV's screen surround, the live mat's inner frame and the exhibit's
  inner frame were still ruler-straight CSS borders inside boiling frames.
- which: in the word-pop card "for" and "ME?" touched ("forME?").
- law: once HELD ON-CHAIN is up, the handbook card sat still for 4 s apart from the ripples.

What I changed:
- TV, LiveFull and Proof: the inner ink frame is drawn over the picture's edge as its own boiling
  ring (`EDGE`); the picture itself stays still and crisp under it.
- which: "for" 12 px left, "ME?" 42 px right.
- law: the padlock rattles now and then (a 4-drawing shake every 30 frames), as if tried.

Reverted: nothing.

## Iteration 5 (1:1 crops of the cast; motion strips of out, rally, ch1)

What I saw:
- Misregistration grew with the drawing: the names baby (drawn x2) had its fill 16 px off its
  line, the outcompeted swapper (x2.6) 21 px; everyone else slips 5-8 px. A press slips its plate
  the same distance whatever the drawing's size.
- out: in the stamp close-up the caption bar sat across the swapper's mouth; the stamp was on its
  eyes, not its forehead.
- ch1: the Watcher stood holding its coin, still, for the last 1.3 s of the card.

What I changed:
- `Reg` / `RegCtx` (ink.tsx): `Ink` multiplies its misregistration by the context's factor; the
  close-ups wrap themselves in it (names 0.6, out 0.45, credits 0.75), so every fill slips by about
  the same few screen pixels.
- out: the swapper 150 px higher, the OUTCOMPETED stamp on its forehead (y 600); its face clears
  the caption.
- ch1: the Watcher flips its coin: the hand dips, flicks up, the coin spins up (turning edge-on on
  twos) and drops back into the hand; its mouth makes an "o" while it is in the air.

Reverted: nothing.

## Iteration 6 (sweep of film-v16 at 35% and 90%; motion strips of brain, chart, recipe)

What I saw:
- brain: "BUY 25%?" and its arrow stood alone for 2 s waiting for the brain, then VETO held 2 s;
  nothing moved but the boil.
- chart: the tree's connector lines stood on the empty card before any name arrived, and the
  three rows were all in by 1.2 s, then 2 s of stillness until the full name.

What I changed:
- brain: while it waits the bubble bobs and the arrow jabs at the brain; the brain shakes its
  head as each verdict is stamped (hardest on VETO); its lamp's rays flicker once lit.
- chart: the child's row lands on "sits under its parent's" (42 frames in, a small drop into its
  slot), and each branch of the tree draws itself on as its row arrives (`Branch`, three drawings).

Reverted: the child's first drop height (120): its first drawing covered the parent's row; 24 now.

## Iteration 7 (text at 1080p: crops of the split's labels, plaque, caption, gene tags)

What I saw:
- FIG captions: "FIG. 1" in deep orange on the olive paper was the faintest type in the film.
- Plaque: Special Elite's capitals sat 5 px high in the plate.
- dna: the helix's widest swing touched the gene tags.

What I changed:
- FIG captions: the number on a small deep-orange plate in cream (inked, boiling, a hard shadow,
  like the exhibit tags), the title beside it in ink, both centred on one line.
- Plaque padding 19 / 13 (from 16 / 16): the capitals optically centred.
- dna: gene tags 382 wide at x 414, their dashed leaders 12 longer, clear of the helix.

Reverted: nothing.

## Iteration 8 (v17 against the reference's locker room and office, side by side at the same scale)

What I saw:
- The reference's wall blotches are 30-90 px; our sponge layer (iteration 1) was 100-300 px, so
  it read as more of the big clouds rather than the sponged stock.
- The reference's floors are dry-brushed: dense light flecks over the floor paint. Ours were a
  flat darker band with faint boards.

What I changed:
- `Paper` sponge layer: frequency 0.024 x 0.015 (from 0.011 x 0.0055), a 1.6 px blur so the
  blotches are soft like the reference's, 12%. Works on the olive, teal and mustard stocks alike.
- `Room` floor: light flecks (paper-light, 50%) sponged over the floor paint; each room's flecks
  seeded by its floor line so no two sets share a pattern.

Reverted: the first flecks, which came out dark (the colour matrix zeroed the RGB, so they printed
black like gravel), then too large and sparse; now light, finer (0.13 x 0.085) and denser.

## Iteration 9 (motion strips of title, end, names)

What I saw:
- end: once the mark landed it held stock-still for 6 s while the three words slammed on beside it.
- names: the newborn held one face ("o", eyes front) for 3.5 s while its sticker filled with a
  number, the number was struck out and NOT A NUMBER slammed on: no reaction to any of it.

What I changed:
- `Mark`: its antenna sways at idle like the agents', and takes `hits`: on the end card it whips
  again as each of EVOLVE. / EARN. / OR ELSE. lands (overlapping action).
- names: the newborn glances over at the sticker as it lands (and back, and over again), frowns
  at the number (flat mouth, worried brows), startles a step back when it is struck out (wide eyes,
  an "o", its antenna whips), then beams at its name as before.

Reverted: nothing.

## Iteration 10 (motion strips of piggy and darwin; 1:1 crops of the badges)

What I saw:
- piggy: the Watcher and the piggy held one drawing for 4 s through RULE No. 1 and its plate.
- darwin: Darwin stood front-on, still, for the first 2.5 s while 1859, his name and his book
  slammed on around him.
- The chest badge's counter ran over its ring when it was long: piggy's "$1000.00" crossed the
  green ring on both sides.

What I changed:
- piggy: the piggy's tail curls and uncurls on a 6-drawing cycle; the Watcher looks at its piggy
  and points up as "at real HBAR prices" lands, then lowers its arm.
- darwin: he glances down at his book as it lands, back out at us, then over to the branch as he
  raises the glass.
- `Bot` badge: the counter is sized for its length (28 / 22 / 19) and a long one is condensed to
  fit inside the ring (textLength 46); every badge in the film now sits inside its ring.

Reverted: the first condensing width (54): still touched the ring at the text's corners.

## Iteration 11 (sweep of film-v18; 1:1 crops of every stamp)

What I saw:
- The stamps were clean vector rectangles with flawless fills: the one prop that most needs the
  print's unevenness (a rubber stamp never inks evenly).
- Stamp text ran edge to edge into the inner rule: DENIED's D and OUTCOMPETED's ends touched it,
  and on the small stamps (MUST EARN A LIVING, THE TREE IS THE NAMESPACE) the fixed 12-unit inset
  left an inner box shorter than the capitals, so the rule ran through the words.
- The gravestone was a plain grey shape.

What I changed:
- `Stamp`: a fixed noise mask per stamp wears the impression (worn patches where the noise
  peaks; a small stamp wears less so its words still read). The inner rule's inset follows the
  stamp's size (min 12, 0.17 x size), and a line that would run into it is set a touch condensed
  (textLength) with a margin; the stamp's outer size is unchanged, so no layout moves.
- `Grave`: a hairline crack down its shoulder and a few blades of grass at its foot.

Reverted: the first wear (holes from noise > 0.68, patch size 0.9/size): DENIED and the small
stamps lost whole letters. Now holes from > 0.74 (> 0.82 on small stamps), finer patches.

## Iteration 12 (the second reference, 2ZVLeD8jguA; credits and result type at 1080p)

What I saw:
- The second reference paints its lower walls in long horizontal dry-brush strokes; our
  wainscot was one flat tone.
- credits: HEDERA · ENS · BLOXCHAIN sat 7 px left of the other three left-aligned lines (Bebas'
  narrow side-bearing against Special Elite's).
- ch2: the hero held its arms-up pose for 1.5 s; title: the Reader stood still after its hop.

What I changed:
- `Room` wainscot: faint horizontal dry-brush streaks (14%, softened), seeded per room.
- credits: the platform line at x 817, optically flush with the others.
- ch2: after the pose the Watcher pumps its fists (arms out of step), eyes popping happy on beats.
- title: the Reader waves at us a beat after the Watcher (overlapping, offset), then opens its eyes.

Reverted: the first streaks (30%, hard-edged): they read as dark speed lines across the wall.

## Iteration 13 (sweep of film-v19 at 45% and 98%; crops of the TV and the paper)

What I saw:
- podium: the four audience heads were one face copied (all "o", looking in).
- brain: the Watcher held still under its own speech bubble for 2.5 s, as if someone else spoke.
- Paper: no fibres in the stock at all (a focus area); the dust never included a hair.
- hashscan: as "RENT UNDER A SPENDING CAP IT SIGNED" slammed on, its overshoot (x1.14) carried
  the line past the right edge of the frame for two frames.
- The TV cabinet's control panel read as flat vector tan.

What I changed:
- podium: a crowd with four reactions: one leans over to whisper (talking, brows up), one frowns,
  one gasps, one frets (wobbly mouth, worried brows), each by the motion.
- brain: once its bubble is up the Watcher talks (mouth on a 6-drawing beat) and gestures.
- `Paper`: 90 fixed fibres in the stock (short curled strands, light and dark, faint); `Dust`: a
  curly hair on the gate for a drawing about one drawing in seventeen.
- Proof: the notes column 480 wide (from 520), so a slam's overshoot stays inside the frame.
- TV: faint wood-grain lines down the control panel, behind the knobs.

Reverted: nothing.

## Iteration 14 (motion strips of birth and cheat; misregistration of the big shapes)

What I saw:
- birth: the winner held one drawing on its podium for 5 s (trophy up) while its child cheered.
- cheat: for 3.7 s between the vault's arrival and DENIED, the cheat only flicked its pencil; it
  never looked at the vault it was cheating.
- The biggest shapes (TV cabinet, scoreboard, recipe card) slipped their fills 13-18 px, twice
  the cast's; a press slips one plate by one amount.

What I changed:
- birth: the winner pumps its trophy (arms on an 8-frame beat), eyes popping open now and then.
- cheat: shifty eyes: it glances over at the vault and back to its card while it scribbles.
- `Ink`: the fill's slip is capped at 9 px whatever the shape's own offset (the cast keeps theirs).

Reverted: nothing.

## Iteration 15 (v13 against v19 side by side at half size: is it still the loved look?)

What I saw: same palette, type, cast and staging; the paper reads more like the reference's aged
stock. But at half size the floor flecks and the wainscot streaks were starting to compete with
the cast's feet and arms, and the sponge layer made the walls a shade busier than they need be.

What I changed: sponge 12% -> 10%, floor flecks 50% -> 42%, wainscot streaks 14% -> 10%.

Reverted: (that is the revert: the texture layers pulled back toward v13's calm).

## Iteration 16 (chapter cards' heroes)

What I saw: ch4's Watcher struck one arms-up pose and held it 1.5 s; it is the only chapter hero
left without business of its own (ch1 flips its coin, ch2 pumps its fists, ch3's baby waves).

What I changed:
- `Gavel` (props.tsx): a judge's gavel whose handle carries on the line of the arm holding it.
- ch4: the Watcher raises the gavel and brings it down twice (eyes shut and an "o" on each
  strike, its antenna whipping), brows knitted: order, order.

Reverted: the first raised angle (-100): the gavel's head covered its eye; now -72.

## Iteration 17 (type at 1080p: exhibits' notes, rally and badge cards)

What I saw:
- Exhibits: each tick's circle sat 6-8 px below the cap-height centre of its line.
- badge: the "-" (Bungee's hyphen) was a sliver, reading as a stray red dash beside the "+".
- The exhibits' ON THE RECORD stamp sits at the same spot in all three (kept: consistent).

What I changed:
- Proof: tick circles 5 px up, centred on the capitals.
- badge: plus and minus drawn as inked bars of one weight (green plus, red minus), 18 px further
  from the card's edge.

Reverted: nothing.

## Iteration 18 (title card at 1080p; a try at brush weight in the ink)

What I saw:
- title: as the Reader waved, its raised hand came within a few px of "HOW-TO".
- The ink is one even weight everywhere; the reference's brush swells and thins.

What I changed:
- title: the Reader's wave is a low flap, out to the side, clear of the typed line.

Tried and reverted: a "drop line" on every outline (a second, thinner stroke offset down-right, so
lines thicken on their lower-right sides). At 1:1 it gave a little swell to the faces; at half
size it was indistinguishable, and it doubled the paths per frame. Not clearly better: out.

## Iteration 19 (sweep of film-v21 at 8% and 62%; optical centring of type in its boxes)

What I saw: v21 holds together (5592 frames). Measured against their boxes, three lines of type
sat high, centred on their em box rather than their capitals: COLONY HALL 8 px high in its
banner, RENT 8 px high on its box, the scoreboard's two dollar readouts 5 px high. And the out
scene's room was the only room in the film without its section label.

What I changed: COLONY HALL, RENT and both readouts moved down to centre their capitals; the out
scene's room shows "§ 2 · THE LAZY TWIN" in the usual place (the stamp close-up stays clean).

Reverted: nothing.

## Iteration 20 (motion strips of badge and law)

What I saw: badge reads well (counter, ring, plus and minus, the sweat drop). law: between its
steps the card waited 2.5 s at a time with nothing moving but the padlock; the dotted spine of
the four steps stood there complete from the first frame, before any step existed.

What I changed: law: the dotted path draws itself on ahead of the law, creeping down from each
step toward the next on twos (90% of the way) and arriving as the next step lands; it starts
with step 1 instead of standing on the empty card.

Reverted: nothing.

## Iteration 21 (sweep of film-v22 at 28% and 85%; the caption bar)

What I saw: v22 (5592 frames) reads cleanly at both moments in every segment. rally: the early
seller just slid off the line, no reaction to selling. The caption bar is now the one panel whose
edge does not boil.

What I changed: rally: the Reader starts (pops up off the line for two drawings, tilting back)
before it falls.

Tried and reverted: the boiling edge on the caption bar. Its 3 px border on the light cream bar
tore into visible gaps at 1080p (the darker panels hide this; the caption cannot). The caption is
a reading aid laid over the film and can be switched off, so it stays crisp.

## Iteration 22 (exposure, measured: the reference against v22)

What I saw: measured frame by frame on a still patch of wall, the reference's print breathes:
its brightness drifts about 1.5% peak to peak over a second, changing on twos. Ours held to 0.2%
(grain only), which reads as a digital still under grain.

What I changed: `Paper`: an exposure drift, a new value every drawing (two slow sines and a little
noise), shown as a faint warm-white or dark-olive veil over the whole print, live slots included;
1.2% at most (measured on a clip: about 1.5% peak to peak, as the reference).

Reverted: the first strength (1.6%: 2% peak to peak, a touch more than the reference).
Also: one clip render hung for 10 minutes (headless browser stalled); killed that render's own
process tree (the colony engine left alone) and gave the clip renders a 300 s timeout.

## Iteration 23 (sweep of film-v23 at 50% and 95%; the caption bar against the drawings)

What I saw:
- idea: the longest caption ("So at Agent OS we don't pick the winners.") ran over the company
  man's shoe and trouser leg.
- darwin: out of doors, but the tree's crown was the one thing outside that never moved.
- The TV is switched on in five splits, yet its power knob never moved.

What I changed:
- idea: the company man 84 px left (his "?" with him), the snake plant 54 px left at the frame's
  edge; the caption now clears his feet.
- darwin: the crown stirs in a breeze (a few px and a fraction of a degree, a 6-pose cycle on a
  slow beat).
- TV: the power knob points off until the set is switched on, then clicks over as the tube warms.

Reverted: the first move (50 px): the caption still touched the shoe.

## Iteration 24 (sweep of film-v24 at 40% and 72%; 1:1 crops of the mark and the chapter titles)

What I saw: v24 (5592 frames) clean at both moments. At 1:1 the Agent OS mark's "AGENT" (Bungee
92) ran onto its own cream ring: the A's foot sat on the ring and the T crossed it, on the title
card and the end card alike; it read as a fit problem, not a deliberate break-out.

What I changed: `Mark`: "AGENT" at 80 px, 4 px higher, inside the ring with a margin either side;
the AGENT / OS pair stays optically centred in the roundel.

Reverted: nothing.

## Iteration 25 (every drawn scene's longest caption against the figures, at 1:1)

What I saw: problem's opening: the company man's shoes sat exactly on the caption bar's top edge
(feet at 955, the bar's top at 961) under "Today, anyone can give an AI agent a wallet". Checked
the rest (which, twin, names, darwin, piggy, result, out, podium): all clear, the couch potato's
chair by 15 px at the tightest.

What I changed: problem: the people stand at y 930 (`FEET`; the man, the wallet's flight and the
runner together), 30 px clear of the bar.

Reverted: nothing.

## Iteration 26 (sweep of film-v25 at 12% and 60%; left margins at 1:1)

What I saw:
- Chapter cards: the title (Bebas) sat 8 px left of "CHAPTER ..." and of the orange rule under it.
- Splits: down the left margin the section label's square stood at x 70 but "THE HANDBOOK'S
  VERSION" and the FIG caption at x 60: a 10 px jog in a left-aligned stack.
- The dust: every fleck was dark; a print also carries pale specks (dirt on the negative).

What I changed:
- Chapter titles at x 680, flush with "CHAPTER ..." and the rule (round S against round C).
- Splits: the heading and the FIG caption on the label's margin (x 70); the card's frame hangs
  14 px outside it, as a ruled box does in a handbook.
- `Dust`: about one drawing in two carries a pale fleck among the dark ones.

Reverted: nothing.
