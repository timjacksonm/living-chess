# Living Chess

**Play it here: [timjacksonm.com/living-chess](https://timjacksonm.com/living-chess)**

Best played on a computer, in Chrome or another Chromium browser. The first visit downloads about 80 MB.
It doesn't run on phones or tablets.

Real chess, played by 32 living animals on a piece of jungle torn out of the earth and left floating in the
forest it came from.

![A lion wreathed in marigolds, with a mandrill and a meerkat beside him, on mossy stones in a dim rainforest](public/share.jpg)

Take a side and play against the computer. Your pieces breathe, look around and know when they're in danger.
When one captures another it hunts it down, and you can watch from anywhere you like.

<p align="center">
  <img src="stills/pride.jpg" width="32%" alt="The Pride's lion roaring, a garland of marigolds round his neck, beside a mandrill, a meerkat and a lioness" />
  <img src="stills/outcasts.jpg" width="32%" alt="The Outcasts' dark lion roaring in the rain among thorns and bones, beside a mongoose and a mandrill" />
  <img src="stills/island.jpg" width="32%" alt="The floating island in shafts of sunlight, with both teams on the board and flowers hanging below" />
  <img src="stills/frog.jpg" width="32%" alt="A red-eyed tree frog on a mossy log, with leafcutter ants carrying leaves past its feet" />
  <img src="stills/parrots.jpg" width="32%" alt="Two grey parrots taking off from a mossy log and a rock among ferns and orchids, near a blue butterfly" />
  <img src="stills/falls.jpg" width="32%" alt="The island seen from below, with its waterfall dropping off the edge" />
</p>

## What it's like

**Two sides.** The Pride is golden and glossy, dressed in marigolds and orchids. The Outcasts are lean and
scarred, dressed in thorns and bone. Each end of the board looks like the side that lives there, and as one
side takes control, its growth creeps across the squares.

**Animals with moods.** A threatened animal cowers. One with prey in reach stalks it. Rivals growl, bare their
teeth and bluff. In between they scratch, nudge their neighbors and shake off the rain.

**Every capture is a hunt.** The prey may bolt and be run down squares away, or turn and draw blood first.
Blood stains the moss, drifts down the channels between the stones and goes over the waterfall, and then the
jungle takes the body. It's as graphic as a nature documentary, so it isn't for everyone.

**A forest with its own life.** Every few minutes the light goes, thunder rolls and a shower comes through.
The birds leave until it clears. Look closely and you'll find leafcutter ants carrying leaves along a log, a
tree frog, butterflies, and parrots that land wherever they like.

**A camera that's yours.** Drag to look around and scroll to get close. Go below the board too, where flowers
glow under the rock and the waterfall turns to mist.

**No music.** Only the forest and the animals, so play it with the sound on.

## The animals

| Piece  | Animal                                                |
| ------ | ----------------------------------------------------- |
| King   | Lion                                                  |
| Queen  | Lioness                                               |
| Rook   | African forest elephant                               |
| Bishop | Mandrill                                              |
| Knight | Okapi                                                 |
| Pawns  | Meerkats for the Pride and mongooses for the Outcasts |

## How to play

- Click one of your animals and the squares it can reach light up. Click one of those to send it there.
- There are six rivals, from the Cub, who "pounces on anything that moves and forgets to look back", to the
  Jungle King, who "sees the whole jungle and forgives nothing".
- Or pick neither side, and watch two computers fight it out.
- The menu in the corner has hints, take-backs and a faster pace for quick chess.
- The button beside it sets your whole side off in a taunt. It costs no turn, and the other side flinches.
- You can leave a game and continue it later.

## How it's made

Every model, texture and animation is made from nothing, with Python in Blender and code in three.js. The
sounds are free recordings, credited in [CREDITS.md](public/assets/CREDITS.md).

## Play it on your own computer

You need [Node 24](https://nodejs.org).

```bash
npm ci
npm run play
```

Add `?weather=shower` to the end of the address to start in the rain.

## License

Copyright (c) 2026 Northland Software LLC. Free to view, fork, modify and share for noncommercial
purposes, under the PolyForm Noncommercial License 1.0.0. See [LICENSE.md](LICENSE.md).
