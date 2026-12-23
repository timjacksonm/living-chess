# Living Chess, first theme: Jungle

**The aim:** real chess against the computer, played by 32 living animals fighting for territory, on a board so beautiful it's worth looking at empty. Everything is made from nothing.

## The cast

- **King:** a male lion, heavy and unhurried. **Queen:** a lioness, sleek, fast and the deadliest.
- **Rook:** an African forest elephant, the smaller elephant that really lives in the jungle, who charges in straight lines.
- **Bishop:** a mandrill, sly and watchful, with its natural face colors.
- **Knight:** an okapi, the jungle's own horse, who gallops and leaps over others.
- **Pawns:** meerkats on the light side, mongooses on the dark side. Eight of each, varied by build, coat, scars and temperament (brave, nervous, sleepy, show-off...).

## The two sides

- **The Pride (light):** healthy, glossy, warm coats and proud postures, dressed in bright living things: marigolds, orchids, fresh vines, feathers.
- **The Outcasts (dark):** lean, scarred, darker coats and low, prowling postures, dressed in thorns, dead vines, bone and dark feathers. The lion has a black mane and a scarred eye, and the elephant a broken tusk.
- **Telling them apart:** coat brightness, posture and decoration all differ, so a glance is enough, with no colored rings or team tints. I'll test this in grayscale too.
- **Seven animals to model:** lion, lioness, elephant, okapi, mandrill, meerkat and mongoose. The first five also get an Outcast version with its own sculpt changes, coat and idles. Meerkats and mongooses are two separate models.

## The look: the animals

- **Realistic, and past documentary quality:** true anatomy with muscle moving under skin, layered fur, wet eyes and noses, breath, dirt and scars.
- Personality comes from real animal body language (ears, tails, gaze, posture), not human faces or gestures.
- **Sizes:** each animal is modeled at its true size, then scaled as a whole, never squashed. The size order stays true but the range narrows: elephants shrink most and pawns grow most.
- **Weight:** animals move at the pace of their real mass, so a smaller elephant still feels like tons and never like a toy.
- **Fit:** four-legged animals are long and squares aren't, so each rests in a compact natural pose: lions and mandrills sit, pawns stand upright, elephants and okapi stand slightly turned. That also shows you faces and profiles, not a row of backs.

## The look: the board

- **The idea:** a piece of ancient jungle torn out of the earth, floating in the middle of the rainforest it came from. The checker pattern grew there; nobody laid it.
- **Light squares:** pale, weathered limestone, worn smooth, with cracks, lichen and fossils. **Dark squares:** deep moss, wet soil and leaf litter. No two squares are alike.
- **Between the squares:** thin channels of clear water and fine roots, which catch the light and ripple when something heavy steps near.
- **The rim:** buttress roots, ferns, orchids, fungi and a mossy fallen log, kept low so they never hide a piece.
- **Underneath:** an inverted mountain of banded stone, with spires, caves, stalactites, hanging roots and dripping water. A waterfall breaks on the ledges at one edge and turns to mist in the dark.
- **A touch of fantasy, only below:** plants that glow. Amber lantern flowers hang under the Pride, violet ones under the Outcasts, with trailing pearls and luminous fungi. Plants only, no extra creatures.
- **Light:** one warm shaft of sun through a gap in the canopy, with moving leaf shadows, drifting haze and glowing leaf edges.
- **All around:** a dense, dim rainforest. Giants with finned roots, saplings, climbers and hanging vines close off every view, the canopy hides most of the sky, and beams of sun fall through its holes and light the leaves they land on. The ground is never seen: banana, palms, elephant ears and tree ferns cover it, and mist takes the rest. The board stays the brightest thing in the picture.
- **Weather through the canopy:** mostly sun, with clouds that dim it as they pass. Every few minutes the light goes, thunder rolls far away and a shower falls: drops ring in the channels, the stone turns dark and shiny, fur gets wet, butterflies and fireflies hide, and the birds leave for the forest until it clears. Then the sun returns through rising mist and the animals shake themselves dry. It never hides a piece or slows the game.
- **Small life:** leafcutter ants on a root, a few butterflies around the flowers on the rim, fireflies, a frog, falling leaves, dew.
- **Birds:** a pair of grey parrots, a pair of green turacos with crimson wings, and a black-and-white hornbill, all from the okapi's own forest. They cross the board high above the pieces and at different heights, and land on the dead tree, the stump, the fallen log and the rocks, where they preen, stretch and look about. A heavy step close by sends them up. Every few minutes one of them calls, softly.
- **It reacts:** moss holds footprints and slowly recovers, leaves scatter behind a gallop, and legal squares answer with small blooms and light.
- **It takes sides:** the Pride's end is lush and flowering, the Outcasts' end thorned and withered. As one side controls more squares, its growth creeps across the board, always subtle enough to read the squares.

## How it feels alive

- **Always:** breathing, blinking, ears, tails, and heads that follow the cursor, the moving piece or a threat.
- **Watching:** choose neither side and two computers fight it out, each at the level you give it, while you move the camera.
- **Moods from the real position:** a threatened piece cowers, an attacker stalks, neighbors nudge each other, and rivals growl, bare teeth and bluff-charge.
- **The taunt:** a button beside the menu sets your whole side off for one round, roaring, rearing, crowing and digging, and the rivals flinch. It switches itself off again and costs no turn.
- **Moves:** each animal has its own gait, with feet that don't slide.
- **Everything plays out on the board.** No cutscenes and no cuts: the camera stays yours. There are two exceptions, when there's nothing to play: a flight past both teams as a new match begins, which any click or key skips, and a slow drift toward the fallen king at checkmate.
- **Captures are real kills:** stalk, strike, struggle, blood. No two need go the same way: the prey may bolt and be run down squares away, or strike the first blow and draw blood. The winner walks back and takes the square in pride. All six pieces kill their own way and the five that can be captured die their own way, with extra fights for the biggest pairings. Small killers win on speed, going for eyes, throat and tendons. Nobody ever holds, hugs or pins with its forelegs: paws strike and swing away again, and only a bite stays on. A pawn standing on its kill is the one exception.
- **Afterwards:** blood stays on the victor's muzzle and stains the moss. Some of it reaches the channels, drifts between the squares in red threads and goes over the falls, and the water clears again in about a minute. The jungle takes the body within seconds, moss and roots closing over it, so the square is clear.
- **Promotion:** the pawn slips into rising undergrowth and a lioness steps out.
- A speed setting shortens the fights for people who want quick chess.

## Order of work (one PR each)

1. **(Built)** **The board, empty:** the full slab, light, water, plants and small life, plus renaming `next-game` to `chess-5.6`. **You approve the look here.**
2. **(Built)** **Both lions**, face to face on it: model, fur, idle, walk, roar. **You approve the realism and the contrast between sides here.**
3. **(Built)** **One capture:** the Pride's lion kills a mongoose. **You approve the feel here.**
4. **(Built)** **Playable chess:** rules, engine and controls, with simple stand-ins for missing animals.
5. **(Built)** **The rest of the cast:** lioness, okapi, elephant and mandrill for both sides, then the meerkats and the other mongooses.
6. **(Built)** **Life:** moods, taunts, every capture, check, checkmate, promotion and the creeping growth.
7. **(Built)** **Polish:** sound, menus, performance and a full playtest.
