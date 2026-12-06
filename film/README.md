# The Agent OS film

The demo film, drawn in code with Remotion in the look of a 1960s training film (olive paper, teal,
orange and cream, animated on twos, words that slam on). The real recordings of the app play in the
gaps, as in the Any% demo: a drawn "handbook's version" on the left, the real thing on a TV on the
right, or full frame.

- `src/script.ts`: every segment's length, narration, label and recording slot. The single source
  of truth; `python scripts/narration.py` turns it into `NARRATION.md` (what to read, what to record).
- `src/scenes/`: one component per segment. `src/parts/`: the cast, the props, the layouts.
  `src/lib/`: paper and grain, inked shapes, line boil, slams.
- `src/race.json`: the real race, for the closing chart. Refresh it with
  `python scripts/race-to-film.py` (reads `../colony/data/race.jsonl`).

## Putting the recordings in

Save each clip as `public/live/L1.mp4` ... `public/live/L13.mp4` (landscape; mov and webm work too).
A clip replaces its slot's test card and plays muted from its start. To start it later, add
`trim: <seconds>` to its slot in `src/script.ts`.

## Rendering

    npm ci
    npm run studio                                   # scrub it in the browser
    npx remotion render src/index.ts Film out/film.mp4                 # final, 1920x1080, 24 fps
    npx remotion render src/index.ts Film out/preview.mp4 --scale=0.5  # quick preview
    python stills.py name seg:secs seg:secs ...      # contact sheets of chosen moments

The narrator's lines show as captions; render with `--props='{"captions":false}'` to leave them out.
The VO is recorded separately and laid over the render; no music.
