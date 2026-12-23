# Living Chess

Chess against the computer, fought by living, realistic animals on a floating piece of jungle. The
design, the order of work and the quality bar are in [DESIGN.md](DESIGN.md). Everything is made from
nothing: no bought, downloaded or generated models or textures. The one exception is sound, which may be
free CC0 recordings credited in `public/assets/CREDITS.md`.

The game grew up in a private repo as Chess-5.6, and its history came along: `(vibe-games #41)` in an old
commit is a pull request there. The save still lives under the old name (`chess-5.6.game.v1` and its
neighbours in `localStorage`), so renaming those keys would lose everyone's game.

This repo is public. Nothing private goes into a file, a commit message or a pull request: no email
addresses, home folder paths or keys.

## Commands

Node 24 (`.nvmrc`).

```bash
npm ci                   # install
npm run typecheck
npm run lint             # ESLint with typescript-eslint, type-checked rules
npm run format:check     # Prettier; npm run format writes the fixes
npm test                 # Vitest, every src/**/*.test.ts
npm run build            # the site, in dist/
npm run play             # build a copy, serve it and open it
```

Tests never depend on chance: `vitest.setup.ts` gives every test the same sequence from `Math.random`.
`LUCK=2 npm test` runs them with another one, which is worth doing after a change to anything random.
A test may take 30 seconds (`vitest.config.ts`): many play out whole scenes, and GitHub's machine needs
twice as long as Tim's.

CI (`.github/workflows/ci.yml`) runs all but `play` on every pull request. Prettier and ESLint skip
`public/assets/`, which holds generated glTF, pictures and JSON.

## Rules

- **No code comments.** Names and structure carry the meaning. A constraint the code can't show goes in
  this file. Lint and type pragmas aren't comments, but prefer code that needs none.
- Pin exact dependency versions.
- Relative imports name the `.ts` file (`./step.ts`), so Node can run the TypeScript scripts directly. It
  also means no enums, namespaces or parameter properties: `erasableSyntaxOnly` enforces that.

## Hosting

`dist/` is a plain static site, about 110 MB, with no server behind it. `base` is `./`, so it runs from
any folder of any host.

- **GitHub Pages:** `.github/workflows/pages.yml` publishes every push to `main`, but only once Pages is
  switched on for the repo with GitHub Actions as its source. Until then it skips itself.
- Link previews need the site's full address for their picture. The build reads it from `SITE_URL`, which
  the Pages workflow sets, and leaves the picture out without it.
- Where there's no WebGPU, three.js falls back to WebGL 2 by itself, and the game still plays.

## Agents

Tim works with one main agent, which does most of the work itself: design, code, Blender and git. It
starts the others as subagents when they help, and decides what to do with their feedback.

| Agent        | Model and effort | Use it for                                                    |
| ------------ | ---------------- | ------------------------------------------------------------- |
| Main         | Opus 5.6, high   | Everything, with Tim                                          |
| `builder`    | Opus 5.6, low    | A well-defined part: engine, menus, tests, animation variants |
| `reviewer`   | Opus 5.6, medium | Reviewing a finished piece of work before its PR              |
| `playtester` | Opus 5.6, low    | Playing the game in Chrome after a visible change             |
| `researcher` | Opus 5.5, low    | A question that would take more than a few reads to answer    |

They're defined in `.claude/agents/`. Tim has approved starting them without asking. Only the main agent
and `builder` change files. The main agent keeps the art direction, the models and the main animations. A
`builder` gets a brief that names the files it owns, never commits, and only uses background Blender.
Only the main agent uses the Blender that Tim has open.

## A piece of work

1. Agree with Tim in chat on what to build. Small changes need no plan.
2. Branch from the latest `main`: `git fetch origin && git switch -c <slug> origin/main`.
3. Build it, committing as you go. Run the repo's checks.
4. Start `reviewer` with what the change should do, and `playtester` too if it can be seen. Fix the
   must-fixes, and fix or decline the rest with a reason. After large fixes, have it reviewed again,
   two rounds at most.
5. Push and open a PR that says what changed, what the review found and what was left. Get CI green.
6. The main agent squash-merges the PR once it's reviewed and CI is green. Tim has approved this for every
   PR of this game. Never push to `main` or force-push: a hook blocks both.

Tim plays with `npm run play`, which builds a copy and serves that. Never give him `npm run dev` to
play with while you work: every file you save reloads his page in the middle of a game. Never run `play`
yourself either: it replaces the files his game is served from.

## Blender

The `blender` MCP server runs Python in the Blender that Tim has open. Call `get_addon_status` first. If
it can't connect, ask Tim to open Blender.

The server needs the community add-on, **MCP for Blender**. Blender Lab's official add-on, **MCP**, is
installed too and uses the same port (9876) with a different message format. If calls connect but hang,
the official one is probably on: ask Tim to untick it, tick MCP for Blender and restart Blender.

- Most work needs no open Blender: `npm run assets` runs the scripts in background Blender.
- Keep each model's Python in `blender/<theme>/`, so it can be rebuilt from an empty scene, and export it
  to `public/assets/<theme>/`. Commit both.
- Work in a new collection. Never delete or overwrite objects or files that Tim made.
- Model in metres, with the origin where the object meets the ground. The glTF exporter turns Blender's
  Z up into three.js's Y up.
- Anything that spends money or credits (`generate_*`, `rig_model`, `render_cloud`) needs Tim's yes each
  time. Record the source and license of any imported asset in `public/assets/CREDITS.md`.

## Assets

```bash
npm run assets                  # rebuild everything, a few minutes
npm run assets -- board         # rebuild only the named steps, then pack
npm run shot -- "name::cam=0,18.4,29&at=0,-1.7,0.7"
```

- `scripts/assets.ts` lists the steps. They need Blender, and `cwebp` on the PATH. Their raw output stays in
  the temp folder (`ASSET_CACHE` moves it), and a single step needs the earlier steps' output there:
  `board` reads `field`, `moss` and `litter` read `leaves`, and `carpet` reads both of those, so rerun it
  after either. The animal steps and `birds` stand
  alone, and `QUICK=1` builds them at half detail in a third of the time. `scripts/pack.ts` compresses it all into `public/assets/jungle/`.
- `scripts/shot.ts` starts the game, takes screenshots in a headless browser and shuts both down. It
  uses Microsoft Edge, or `BROWSER_BIN`. `--eval` runs JavaScript in the page first, where `__board`,
  `__stage`, `__match`, `__show(dt, time)` (one frame, for filming), `__play("e2", "e4")` and `__look(cam, at)` are available. `__match.resume` starts from any
  position: `{ team, level, own: null, game: { start: "<fen>", moves: [] } }`. Its fps is capped by the headless browser, so to time a
  frame, render by hand and wait on the GPU queue, calling `renderer._nodes.nodeFrame.update()` before
  each frame, or the scene pass is skipped.
- Look at every visual change in a screenshot before calling it done.

## Rendering

- Nothing may compile a shader while the game runs: one built on the spot freezes the whole picture. Behind the
  loading screen `stage.prepare` compiles every material in the background, hidden and out of view ones
  included, and `rehearse` draws one frame in which the shadows and effects that aren't ready are skipped and
  compiled. `veil.ts` turns that into the count. Phones and tablets run out of memory, so
  `turnAwayHandhelds` stops them before any model, texture or sound is downloaded and sends them to a computer.
- A number that differs per species or plant goes into a shader through `dial` or `dye`
  (`src/render/dial.ts`), never as a plain number: a plain one makes a new shader for every value. That was
  266 shaders and 40 seconds on a first start, now 163 and 7.
- `src/render/` knows nothing about jungles. A theme lives in `src/themes/<theme>/` and returns a
  `BoardView` (`src/render/contracts.ts`), which is all the game may use.
- One square is 2 units, the board spans -8 to 8, `x` runs from file a to h and `z` from rank 8 to rank 1.
  Square indexes count from a8: `row * 8 + file`. The Pride (White) sits at +z, and a1 is a moss square.
- The board's height, colors and masks come from one 18-unit map (`blender/jungle/field.py`).
  `heightAt(x, z)` reads it, for feet and anything else that stands on the ground.
- `influence.ts` holds what the board reacts to: who controls each square (-1 Pride to 1 Outcasts), the
  glow of legal squares, footprints and ripples. Shaders read it by world position.
- Frames are smoothed over time (`steady.ts`), which needs true motion for every pixel. A rooted thing with
  its own `positionNode`, such as a plant, wraps it in `swaying` (`src/render/motion.ts`). That throws
  away instance and skinning motion, so never use it on anything that travels, animals included. Sprites
  and other transparent things set `mrtNode` to `leavesNoMotion`.
- A ground pixel samples only the materials that show there: `carpet` and `wrapped` in `ground.ts` skip the
  rest inside `If`, reading textures with `detailWithin` and gradients taken outside the branch. Sampling
  every layer everywhere made the frame twice as slow.
- The glow of the plants below is baked into the rock's `glow` attribute when it loads (`glow.ts`).
- The canvas always has the screen's full resolution (up to 2 per point). `pacer.ts` lowers only the size the
  scene is drawn at (`stage.setDetail`, 1 down to 0.5) when frames run slow, and `steady.ts` rebuilds the
  full picture from the last frames. Never lower the canvas's own resolution: the browser stretches it back
  up and everything turns soft.
- `steady.ts` replaces the resolve shader of three's `TAAUNode` and keeps its jitter and history. Three's own
  version locks old pixels at every edge in brightness, which leaves specks behind on moving stripes and
  shadows, and reads the last frame with a soft filter, which blurs whatever moves. Judge a change to it on
  a walking okapi and a turning camera, enlarged, never on a still picture.
- With 32 animals a frame at 3024 × 1964 on an M3 Pro takes about 22 ms at detail 1 and 14 at 0.6 from the
  chair, and 27 and 18.5 from the low seat, the dearest one. Time it the way the game runs, with two frames
  under way: waiting for the graphics chip after every frame adds 2 ms that players never see. From the low
  seat the fur shells take about 4 ms, the plants 2.5 and the forest 1.6.
- `VEIL` in `stage.ts` thins the haze over the board and lets it grow with the distance from the board's
  middle, never from the camera, and the contact shadows fade out the same way. On misty leaves they show as
  dark smudges.
- `forest.ts` plants the rainforest around the board from the shapes in `blender/jungle/forest.py`. Its
  materials are unlit: light, mist and beams are worked out in the shader, mostly per vertex, and it casts no
  shadows. `castBeams` places the beams, and `poolsOf` paints where they land into one map that lights the leaves, so
  a beam and its pool always agree. Above `EYE_LEVEL` `face` hides the canopy and the beams, because a phone held
  upright pulls the camera over the treetops.
- `src/render/clearing.ts` says where the camera may go. The player's controls turn a camera of their own (`rig`
  in `view.ts`), and only the copy that takes the picture is held inside: holding back the controls themselves
  would lose the distance a player chose. `forest.test.ts` fails
  when a plant grows into it. A seat that would back into the trees on a narrow screen rises instead.
- Thin a leafy plant with `thinned(..., "kept")`, which leaves every outline alone, and an error worked out from
  world units, as `forest.ts` does. Without that, leaves turn into shards.
- A shader that sets `positionNode` must read the untouched shape through `positionGeometry`. By the time a
  `varying` is worked out, `positionLocal` already holds the moved position.
- The jungle lights the animals: `createSurroundings` captures the forest from the middle of the board as
  `scene.environment`. Leave out anything with an `mrtNode`, which can't be drawn into that capture.
- `weather.ts` is the sky's clock and knows nothing of three.js. It turns fair, gathering, shower and clearing in a ring, and
  `influence.sky` holds its values as uniforms. Everything the sun lights multiplies by `sky.sunshine`, so a cloud dims the
  sun, the shafts, the beams and the dust together. `rain.ts` moves every drop in the shader and is hidden when dry.
  Open the game with `?weather=shower` (or `gathering`, `clearing`) to start there. It ignores the pace setting.
- `sky.thunder` is above 0 for the one frame a clap arrives. `sound.ts` plays it and `moods.ts` makes the animals look
  up. The flash comes first, never repeats within seconds, and is off for players who ask for reduced motion.
- The gap over the board is a light mask, not leaves: `canopy.ts` bakes it once. `sunlight(point)` reads it for
  the ground's light, and `beams(point)` for the shafts you see (`src/render/shafts.ts`): a hand-placed list
  (`BEAMS`), because haze that follows every gap in the leaves adds up to a grey wall.
- Build a closed rock in any winding: `outward` in `board.py` turns every piece's faces out. Only front
  faces are drawn, so an inside-out rock looks like torn paper. Small closed shapes (`Body` in `creatures.py`) have to
  face out by themselves: an inside-out eyeball shows its back wall and looks like it's missing.
- `spire` lifts its top edge into the slab wherever `roof` finds a gap, then carves the caves into the neck.
  A rock that only touches a root looks like it hangs from it.
- `field` is an open sheet, so it needs `shadowSide` set to cast a shadow on the rock below.
- Blender's exporter stores `1 - v` for texture coordinates, so a clock kept in `v` runs backwards unless
  the shader flips it (`createWaterfall`).
- Blood in the water is made of parcels (`runoff.ts`) that ride the current in plain JavaScript, so none is lost where
  channels meet. `course.ts` works the current out once from the height map: the way along the channels to the
  falls. `current.ts` draws the parcels into one small map each frame, which the water reads (`dye`). The falls
  read a ledger of what went over the edge how long ago (`fallen`), a ring that `runoff.ts` clears just ahead of itself.
- `board.bleed` decides by itself: a drop in a channel becomes parcels, a drop on stone stains it, seeps if it lies near
  the water and washes in when it rains. `blood.trickle` lets a body bleed out to the nearest channel.
- The waterfall's shape comes from rays cast at the finished rock (`cascade` in `board.py`), so it follows
  any change to the cliff. The flat water ends at the board's edge (`EDGE` in `water.ts`). From there `brook`, made in
  the same function, carries the stream's own look along the gully and over the lip, and thins out as the fall takes
  over. `gully(x)` is the middle of the channel for the rock and the water alike.
- WebGPU's portable limits are 16 textures and 8 vertex buffers per material. The ground is near the
  first and instanced plants near the second.
- The birds are plain pieces. `flock.ts` decides where each bird is and what its wings do, `route.ts` works out
  the way there as arcs and straights that never turn tighter than `TIGHTEST`, and `perching.ts` holds the habits of a
  sitting bird. None of them draws anything: they fill in a `Pose`, and `birds.ts` puts it on a skeleton.
- A flight stays above `ROOF` over the board, so no bird passes through a piece. A flight that can't is tried again with
  other turns and the best one wins. `flock.test.ts` checks heights, turns and landings over ten minutes of flying.
- A bird's feet stay on its perch whatever the body does: `standOn` works the body's place out from the feet. The perches
  come from rays cast at the finished board (`PERCHES` in `board.py`), so run `board` after moving a stump or a rock.
- In `birds.py` every flight feather has its own bone. A vertex carries its place along the chain of bones, as a number in
  the second UV layer that `modelOf` turns into skinning (a whole number is one bone, anything between blends two), and `birds.json` holds how each wing bone lies when the wing is folded.
- Plants pack data in vertex colors: red is how far a vertex sways, green a tint, blue baked shade and
  alpha a phase. Creatures keep real color there and pack motion weights in the UVs.

## Chess

- `src/chess/` is pure rules and search, with no DOM or three.js. `Game` is the one source of truth, and the
  engine runs in a worker behind `createOpponent()`. Weak levels answer in milliseconds, so the match adds a
  pause.
- `own` is the level of the computer that plays the side you sit behind, and `null` when you play it yourself. `level` is
  always the other side's. With `own` set the match is only watched: `yourTurn` is never true, nothing can be taken back,
  and a pause follows every scene so the eye can move on. The title's third choice, "Neither", sets it.
- `levels.ts` makes a level human by adding noise, slips and overlooked replies, never by losing on purpose.
- `src/match/match.ts` owns the game's flow and is the only thing that calls `game.play`. The board follows:
  `perform` (`moves.ts`) turns one played move into a script, and `troupe.ts` knows which animal stands for
  which piece. `moves.test.ts` plays random games and checks every animal ends on its piece's square.
- The game never waits on a scene or on the rival's worker. A scene that throws is dropped and the animals
  are put where the position says (`safely`), a rival whose turn it is always thinks, and a worker that
  doesn't answer within `PATIENCE_MS` is replaced. A reload in the middle of a game goes straight back into it
  (`wasSeated`).
- A piece's square changes the moment its move starts, not when it arrives. Undo can come at any time, so
  `regroup` compares the animals with the position and sends each to where it belongs.
- `troupe.dismiss` takes an animal off its square but keeps it on stage until its body is buried. Anything that
  moves or draws animals uses `troupe.bodies()`, which includes the leaving ones; `actors()` leaves them out.
  `match.test.ts` undoes and quits at many moments of a fight and checks nobody is left behind.
- A long frame is split into steps of at most `LONGEST_STEP` (`match.ts`). Beyond 1/20 of a second the small animals'
  joints blow up, and one position that isn't a number turns the whole screen black for good.
- `moods.ts` reads the position after every move and gives each animal a feeling: afraid, cornered, hunting or
  calm, and proud or beaten at the end. It writes only `beast.mood`, which `beast.ts` adds to the `act` a script sets, so the two
  never fight over a body. An animal in the current script (`players` in `match.ts`) keeps no mood. A hunter may
  creep `CREEP` off its square and back, so nothing may assume an idle animal stands exactly on its centre.
- After a shower some of the animals dry off, spread over half a minute, each in one of several ways (`DRYING` in
  `gestures.ts`). `shiver` is the one mood that rolls the whole body, from the head back, at a speed that follows the
  animal's size.
- `gestures.ts` holds what an idle animal does. Every kind has its own `HABITS`, and no two animals ever make the
  same move at once: `offer` in `moods.ts` gives out only free ones, and an animal that finds none waits. Gestures that look
  alike share a `kin`. A gesture may use the head's `aim` and the forepaws, below the weight that lifts a foot, and `compose`
  hands them back. When a script takes the animal, `relax` lets go over a moment.
- The taunt (`taunt` in `moods.ts`) is the one time a move may be shared: every animal of the player's side (of both sides in a watched
  match) makes one of its kind's `SHOWS`, but never the move of an animal within `BESIDE`. It spreads out from the king, costs no turn, and an
  animal that has to go and fight drops out. The button switches itself off after that one round, and the next press opens
  with other moves. Pressing it during a round stops it.
- A checkmate ends in `execute` (`moves.ts`): the attacker kills the king, who stays lying while moss grows, and only then
  does the phase become `over`. The winner stands watch on `vigilOf`, an empty square beside the king, near where it
  came from and out of his sun if it can, and `board.partCanopy` opens a beam of sun over him until `settle`.
- The camera drifts there through `mourn` (`view.ts`), once before the kill and again when the body lies still. It weighs
  what hides the king and the winner (`veiled` in `farewell.ts`), how far it must turn, facing away from the sun, and lining the two up on narrow screens. It
  stops as soon as the player touches it, and the second aim never takes the camera back.
- A promotion hides behind `board.thicket`, one patch of tall plants per side that moves to the square that needs it.
- Pieces never walk through each other: `routes.ts` leads knights and castling kings along the gaps.
- The animal outlines in the menus (`src/ui/silhouettes.json`) are traced from side views of the models, 80 units
  tall, all facing right. Trace an animal again when its shape changes.
- `src/ui/` is plain DOM and gets everything through `update(state)`. The game in progress and the player's
  habits are saved in `localStorage` (`src/keepsake.ts`).

## Animals

```
blender/jungle/flesh.py    sculpting with distance fields: balls, cords, muscles, lofts, etching
blender/jungle/<kind>.py   one animal's anatomy: +x forward, +y its left, z up. lioness and meerkat start from
                           lion and mongoose and change what differs
blender/jungle/<kind>s.py  its looks for each side: coat, hair and dressing
blender/jungle/breed.py    turns an anatomy and a look into a rigged, dressed model
blender/jungle/animal.py   skin, weights, hair, texture atlas, GLB writer
src/animals/species.ts     every number that differs between animals: size, fur, gait, resting pose, mouth
src/animals/cast.ts        loads every breed and makes pieces from them
src/animals/coat.ts        materials: skin, fur shells, hair ribbons, eyes, blood, moss
src/animals/animal.ts      one piece: its own bones and wear, thinned with distance
src/animals/rig.ts         bones in model axes, and two-bone limbs
src/animals/beast.ts       how a four-legged animal moves, trunk and ears included
src/animals/gallop.ts      the curves of a running stride: how each foot rises, folds and reaches, and how the back works
src/animals/strike.ts      a striking foreleg: one straight line from elbow to toes
src/animals/act.ts         what a fight can ask of a body on top of that: crouch, bite, reach, leap; and moods
src/animals/limp.ts        a dead weight: points, ties and gravity that drive the same bones
src/animals/heavy.ts       the same for big animals, which topple as one body instead of folding
src/fights/                one script per way to kill, and the helpers they share
src/render/blood.ts        flying drops, which stain the board where they land
```

- A body is one distance field of half an animal, mirrored. `sculpt(voxel, lean)` builds it, so the
  Outcast is the same animal with less flesh, never a second sculpt. To change a surface gently (ribs,
  hollows), add to the field with `etch`: carving with `cord` cuts holes.
- In the game an animal faces +x with its left side at -z. Bones rest without rotation, so every turn is
  in model axes and a turn about +z lifts the front.
- All movement is worked out at runtime. A paw on the ground never moves until it's lifted, and the tests
  in `beast.test.ts` hold that for every kind, from sitting to walking and back. Legs reach for paws, never
  the other way round, and a walking body sinks when a leg is too short for its paw. It sinks once and stays down
  (`SINKING`, `RISING`), because a body that dips and rises with every step looks like it marches. Shoulders and hips sink
  apart, and the back follows the ground's slope: a cat with a forepaw in the water keeps its hips up.
- `gait.heel` lets the heel drop back when a hind paw lands far ahead. Without it the cats' knees ride up to the hip and
  the thigh pushes through the flank. `hold` in `lion.py` ties the loose flank skin to the thigh for the same reason. The
  mandrill, whose walk Tim likes, has none.
- The run follows slow-motion film of a cheetah: hind, hind, a stretched flight, fore, fore, a gathered flight. The curves
  in `gallop.ts` are read off that film, so change them against film too. `Run.free` in `species.ts` says how much of it
  an animal takes: 1 is the lioness's sprint, 0 the elephant, which never leaves its walk. In the reach the foreleg is
  straight from shoulder to toes.
- An animal that walks or runs looks where it's going, whatever it's watching. It looks around again once it stands.
- A raised paw sits in one of two ways. With `lined` at 0 it's angled to the ground through `curl`, right for a step or a
  lick. In a blow `lined` is 1 and `strike.ts` takes over: forearm, paw and toes are one straight line, with the palm
  facing away from `normal`. `species.splay` makes up for toes that are sculpted curving toward the pads, so judge the
  line on a close picture, not from the bones. Tim wants no bend there at all, even if the paw goes through the other animal. The arm's roll
  is remembered from frame to frame and turns at a limited speed, because a roll worked out afresh flips over when the
  arm points along `normal`. Hooves and the elephant's stomp are `lined` before they land too. `across` hangs the elbow
  out to the side, for a hand that works on the animal's own chest. A paw waiting for its blow stays in `guard`, never at a fixed spot the body moves past.
- What an animal wears is built by `Dressing` in `breed.py`. A vine is a closed loop (`collar`) with no loose ends, and it
  stays in front of an elephant's ears, which sweep over neck and shoulders. `wrap` ties a vine to the body smoothly along
  its length, and by default only to the neck, because a collar that also follows the chin tears when the animal sits.
  What sits on the head passes `dressing.head`. Flowers lie on the vine: `plants.blossom` has no stem, unlike the orchids
  that grow on the board.
- `SkinnedMesh.count` draws the fur as shells of the same skin. A material that offsets a vertex adds the
  same offset to `positionPrevious` (`shifted` in `coat.ts`), or the fur smears as the animal moves.
- A click or a pointer finds an animal through `outlineOf` (`src/match/outline.ts`) and `pickBody`
  (`src/board/pick.ts`): lines along the bones, a snug fit first, then the closest near miss. That keeps small
  pawns pickable beside big pieces. `distanceSqToSegment` can return a tiny negative number, so clamp it.
- `face(camera, pixels)` picks the number of shells, the share of hair strands and the skin's detail from
  the animal's size on screen. Strands are shuffled at export, so any first part of them covers the
  whole mane. Nothing may assume a full mane.
- Check a face against photos of the real species before calling it done, and an animal's markings with it.
- The coat map's red is fur length, green bare skin and blue hair streaks (0.5 is neutral). On bare
  skin blue is relief instead, which `species.hide` turns into wrinkles. Hair ribbons
  keep their width in the color's alpha, and the color's square root in rgb.
- Files with a skeleton are packed with one scale for the whole scene, because every part shares it.
  `positionGeometry` is in those packed units, so shaders turn it back into metres with `model.frame`.
- `layout` in `animal.py` tries several ways to unwrap a skin and keeps the one that fills the texture best
  without squashing any of it. A squashed patch shows up as a smooth, blurred flank.
- Elephants and okapis have no resting pose (`rest: null`) and stand turned a little toward the middle
  (`frontOf` in `troupe.ts`), so their length fits the square.
- `match.point` finds what a click would act on right now and lights it: the stone through `board.setChosen`
  and the animal through `wear.lit`. Nothing lights up that a click would ignore, and `press` uses the same
  `goalAt` and `ownAt`, so the two can't disagree.
- The screen stays empty while you play. Whose turn it is, the controls, the losses and the moves are all in
  the drawer behind the menu button in the top right corner (`createDrawer` in `ui/playing.ts`), with the taunt
  button to its left; check is the one word that shows by itself.
- Pieces of one breed share materials. Anything that differs per piece (blood, moss, fur layers, wind) lives
  in its `Wear` and reaches the shader with `onObjectUpdate`. The materials outlive every piece, so an
  animal that leaves the board needs `dispose()`, or the renderer keeps its bones and buffers.
- Sunlight fades early on fur (`furShade`). Without it, every muscle the low sun grazes looks like a bald patch.
- Small animals are sculpted at a comfortable size (`SIZE` in Blender, `size` in `species.ts`, both relative
  to the lion) and get their size on the board from `scale`.
- A fight is a generator that yields once a frame and gets the frame's seconds back. It sets `act` channels
  and never touches bones. While it calls `drive`, the feet step after the body by themselves. A paw with a `weight`
  goes to its `at` and turns its sole to `normal`, and above `HELD` its foot goes along, so it steps home from there
  when it's let go. `beast.touch` gives a point and its normal on a body's hide, standing or fallen: aim a grip
  there, never at a bone. `act.perch` raises the ground under an animal that stands on a body. `release` hands the
  body back.
- Get a hunter's distance from `duel.standoff` or `duel.build`, never from a fixed number: an arm that is too short
  hangs in the air. `fights.test.ts` measures every paw in every kill, against its target and from frame to frame.
- Only jaws hold on. A forepaw strikes through `swipe` (`fights/swipe.ts`), which swings past the target and
  returns to the chest; a paw that rests on the other animal looks like a hug, and a test fails it.
- `Clash.hurry` is how fast the hunter comes. From `SPRINT` up, `stalk` skips the halt: a cat coils, runs and leaps
  out of the run. Each species' top speed is `gait.dash`, and the lioness gallops with `gait.sprint`.
- `fight` (`src/fights/index.ts`) picks the script from the hunter's `style` and how big the prey is. `fights.test.ts`
  plays every hunter against every prey and checks that nothing jumps, sinks or stays gripped. Most scripts
  build on `createDuel`. `clash.bury()` says whether the jungle takes the body: it leaves a king lying.
- `battle` (`src/fights/index.ts`) may tell a story before the kill. `taleOf` (`src/match/tales.ts`) picks it by the
  prey's nerve: `chase` lets the prey run to a refuge and `defy` lets it strike first. Both end by handing over to
  `fight`, which measures the two animals where they now stand, so a kill script may never assume the prey is on
  `square`. `refugesOf` offers only ground that is clear of every other piece on the way there, around it and on
  the way home. A counter-attack is a charge, so it needs room: ask `hasRoom` first, or the prey starts out of reach.
- While a chase runs, `hasten` sets the hunter's speed every frame so that it arrives just after the prey.
  `Clash.chased` then makes `stalk` leap straight out of the run.
- The winner walks home through `parade` (`moves.ts`), and `boast` shows its kind's `PRIDE`.
- `drop()` turns an animal into a dead weight for good. `limp.hold` carries it by one point, such as the neck
  in a lion's jaws. The physics moves points and `pose` turns the spine to follow them (`bridge`), so keep the
  drawn hips and chest on their points. `pose` still shifts the whole body the last little bit to a grip; a
  larger shift pushes the legs into the stone.
- The dim forest gives an eye little to reflect, so `coat.ts` draws a patch of sky (`GLINT`) high on every eye.
- A new match opens with a flight (`fly` in `view.ts`, the course in `src/flight.ts`): past your own team, round the board,
  along the rivals and up into the chair. The course is one list of keys, turned round for the Outcasts, and it starts from
  wherever the camera is. `match.start(choice, true)` begins a parade that holds every move until `match.begin`: the
  animals watch the camera, and each king roars when it comes to him. Any click, key or scroll
  calls `skip`, which glides to the chair and keeps the controls away until it is there: otherwise the next notch of the
  same scroll would stop the glide among the animals. There is no flight on resuming a game, or when the system asks for reduced motion.
- `hull.ts` measures how far the slab reaches in every direction, and `view.ts` keeps the camera outside it.

## Sound

- An animal makes its own sounds: `beast.say(call)` speaks with the voice of its `style` (`VOICES` in
  `src/sound/noises.ts`), `beast.sound(noise, loud, at)` plays anything else, and footfalls and the thump of a
  falling body come from `beast.ts` by themselves. Fights report wounds through `wounded` in `scene.ts`. Code in
  `src/animals`, `src/fights` and `src/match` only knows `Ears`, so tests can listen in without an
  `AudioContext`.
- Sound starts at the first press the browser accepts, which isn't always the first one (a touch only counts when it
  lifts, and Escape never does), so `wake` keeps trying.
- `sound/cuts.json` lists every cut as `[source, from, to, rate?, [rise, fall]?]` in seconds, and `sound/sources.json` where each
  recording comes from. `npm run sounds` downloads the originals to a temp folder (`SOUND_CACHE` to keep them),
  cuts them into one file with an index, and writes `CREDITS.md`. It needs `ffmpeg`. Sources must be CC0, from the
  Internet Archive or Freesound (`freesound/<id>` and the path of its preview).
- An animal must never borrow a voice people know from another one: Tim heard at once that the meerkats' growl was a cat.
  With no CC0 recording of the species, take a close relative or a call of the same shape, and match its pitch and rhythm
  to published measurements. A meerkat's bark is noise without a tone, strongest near 1.3 kHz.
- The old studio tapes start with a narrator naming the sound. Look at a spectrogram before cutting:
  `sox in.wav -n spectrogram -o out.png`.
- The browser allows sound only after a click or a key, so `sound.ts` builds its `AudioContext` then. A hidden tab
  and the mute button suspend it. Loops are crossfaded after decoding, since MP3 adds silence at both ends.
- Every clip is cut to the same loudness. How loud a thing is in the game is set where it's played.
- `src/themes/jungle/chorus.ts` decides when a bird calls: one call every few minutes for all of them together, now and then
  an answer from its mate, and nothing in a storm. The beak opens with the sound, so a silent bird keeps it shut. Tim wants
  the calls noticed but never loud: from the chair they stay about level with the forest's own bed, 3 dB above it in the
  band they live in, and softer than any animal on the board.
