import * as THREE from "three/webgpu";
import type { Cast } from "../animals/cast.ts";
import { pickBody } from "../board/pick.ts";
import { squareCenter } from "../board/squares.ts";
import { controlMap } from "../chess/attacks.ts";
import { type Game, type SavedGame, createGame, restoreGame } from "../chess/game.ts";
import { type Opponent, SearchCancelled, createOpponent } from "../chess/opponent.ts";
import type { Habits } from "../keepsake.ts";
import type { DrawReason, Move, MoveChoice, PromotionKind, Side } from "../chess/rules.ts";
import { type Script, buried, grown } from "../fights/scene.ts";
import { createBlood } from "../render/blood.ts";
import type { BoardView } from "../render/contracts.ts";
import type { HudState, Pace, Team } from "../ui/hud.ts";
import { type Stagecraft, perform } from "./moves.ts";
import { type Actor, createTroupe, frontOf } from "./troupe.ts";

export interface Save {
  team: Team;
  level: number;
  game: SavedGame;
}

export interface Match {
  start: (choice: { team: Team; level: number }) => void;
  resume: (save: Save) => void;
  quit: () => void;
  undo: () => void;
  hint: () => void;
  promote: (kind: PromotionKind | null) => void;
  press: (ray: THREE.Ray, square: number | null) => void;
  state: () => Omit<HudState, "muted" | "saved">;
  update: (dt: number, camera: THREE.PerspectiveCamera, pixels: number) => void;
}

const SPEED: Record<Pace, number> = { calm: 1, swift: 2, instant: 1 };
const DRAWS: Record<DrawReason, string> = {
  "fifty-moves": "Fifty moves without a fight",
  repetition: "Threefold repetition",
  material: "Nobody left who can win",
};
const LEAST_THOUGHT = 0.9;
const ASTRAY = 0.3;
const sideOf = (team: Team): Side => (team === "pride" ? "white" : "black");
const teamOf = (side: Side): Team => (side === "white" ? "pride" : "outcast");

export function createMatch(
  scene: THREE.Scene,
  board: BoardView,
  cast: Cast,
  habits: Habits,
  changed: () => void,
  keep: (save: Save | null) => void,
  opponent: Opponent = createOpponent(),
): Match {
  const troupe = createTroupe(scene, cast);
  const blood = createBlood(board);
  scene.add(blood.mesh);
  let game: Game = createGame();
  let phase: HudState["phase"] = "title";
  let { team, level } = habits;
  let selected: number | null = null;
  let hinted = false;
  let promoting: { from: number; to: number } | null = null;
  let thinking = false;
  let reply: MoveChoice | null = null;
  let thought = 0;
  let onStage: Script | null = null;
  let playing: Move | null = null;
  let asides: Script[] = [];

  const craft: Stagecraft = {
    troupe,
    board,
    blood,
    aside: (script) => {
      script.next();
      asides.push(script);
    },
  };

  const mine = () => sideOf(team);
  const yourTurn = () => phase === "playing" && game.turn === mine() && !onStage && !game.isOver();

  const light = () => {
    if (selected === null) {
      board.setGlow([]);
      return;
    }
    const moves = game.legalFrom(selected);
    board.setGlow(
      moves.map((move) => move.to),
      moves.filter((move) => move.captured).map((move) => move.to),
    );
  };

  const select = (square: number | null) => {
    selected = square;
    hinted = false;
    light();
    changed();
  };

  const over = () => {
    if (!game.isOver()) return;
    phase = "over";
    keep(null);
    const status = game.status();
    if (status.kind === "checkmate") troupe.kingOf(status.winner)?.beast.roar();
  };

  const think = (tries = 2) => {
    if (game.isOver() || game.turn === mine()) return;
    thinking = true;
    thought = 0;
    reply = null;
    opponent.choose(game.save(), level).then(
      (move) => {
        reply = move;
      },
      (reason: unknown) => {
        if (reason instanceof SearchCancelled) return;
        if (tries > 1) think(tries - 1);
        else reply = game.legalMoves()[0] ?? null;
      },
    );
  };

  const play = (choice: MoveChoice) => {
    selected = null;
    promoting = null;
    const move = game.play(choice);
    keep(game.isOver() ? null : { team, level, game: game.save() });
    board.setGlow([]);
    board.setControl(controlMap(game.position));
    if (habits.pace === "instant") {
      troupe.arrange(game.position.pieces());
      over();
    } else {
      onStage = perform(move, craft);
      onStage.next();
      playing = move;
    }
    think();
    changed();
  };

  const settle = () => {
    onStage = playing = promoting = null;
    asides = [];
    troupe.settle();
  };

  const open = (next: Game) => {
    opponent.cancel();
    game = next;
    thinking = false;
    reply = null;
    settle();
    phase = "playing";
    troupe.arrange(game.position.pieces());
    board.setControl(controlMap(game.position));
    select(null);
    think();
    over();
    changed();
  };

  const spot = new THREE.Vector3();
  const regroup = () => {
    const { gone, back } = troupe.match(game.position.pieces());
    for (const actor of gone) {
      troupe.dismiss(actor);
      craft.aside(buried(actor.beast, board));
    }
    for (const actor of troupe.actors()) {
      const { x, z } = squareCenter(actor.square);
      const { x: ahead, z: aside } = actor.beast.goalOr(spot);
      if (Math.hypot(ahead - x, aside - z) > ASTRAY) actor.beast.walkTo(x, z, frontOf(actor), 2);
    }
    for (const piece of back) craft.aside(grown(troupe.recruit(piece).beast, board));
  };

  const spots = new Map<Actor, THREE.Vector3>();
  const watch = () => {
    const hero = playing ? troupe.at(playing.to) : undefined;
    for (const actor of troupe.actors()) {
      let target = hero === actor ? undefined : hero;
      if (!target) {
        const here = actor.beast.animal.group.position;
        let nearest = Infinity;
        for (const other of troupe.actors()) {
          if (other.side === actor.side) continue;
          const far = other.beast.animal.group.position.distanceTo(here);
          if (far < nearest) [nearest, target] = [far, other];
        }
      }
      if (!target) {
        actor.beast.watch(null);
        continue;
      }
      const spot = spots.get(actor) ?? new THREE.Vector3();
      spots.set(actor, spot);
      const { species, animal } = target.beast;
      actor.beast.watch(
        spot
          .copy(animal.group.position)
          .setY(species.scale * species.size * species.bulk.tall * 0.8),
      );
    }
    for (const actor of spots.keys()) if (!troupe.actors().includes(actor)) spots.delete(actor);
  };

  const result = (): HudState["result"] => {
    const status = game.status();
    if (phase !== "over") return null;
    if (status.kind === "checkmate")
      return { winner: status.winner === mine() ? "you" : "rival", how: "Checkmate" };
    if (status.kind === "draw") return { winner: null, how: DRAWS[status.reason] };
    return { winner: null, how: "Stalemate" };
  };

  troupe.arrange(game.position.pieces());

  return {
    start: (choice) => {
      ({ team, level } = choice);
      open(createGame());
    },
    resume: (save) => {
      ({ team, level } = save);
      open(restoreGame(save.game));
    },
    quit: () => {
      open(createGame());
      opponent.cancel();
      thinking = false;
      phase = "title";
      changed();
    },
    undo: () => {
      if (phase === "title" || game.history.length === 0) return;
      opponent.cancel();
      thinking = false;
      reply = null;
      settle();
      game.undo();
      if (game.turn !== mine() && game.history.length > 0) game.undo();
      phase = "playing";
      regroup();
      board.setControl(controlMap(game.position));
      keep({ team, level, game: game.save() });
      select(null);
      think();
      changed();
    },
    hint: () => {
      if (!yourTurn()) return;
      opponent.hint(game.save()).then(
        (move) => {
          if (!yourTurn()) return;
          selected = move.from;
          hinted = true;
          board.setGlow([move.from, move.to], move.captured ? [move.to] : []);
          changed();
        },
        () => undefined,
      );
    },
    promote: (kind) => {
      if (!promoting) return;
      if (kind) play({ ...promoting, promotion: kind });
      else {
        promoting = null;
        select(null);
      }
    },
    press: (ray, square) => {
      if (!yourTurn() || promoting) return;
      const actors = troupe.actors();
      const hit = pickBody(
        ray,
        actors.map(({ beast: { species, animal } }) => ({
          x: animal.group.position.x,
          z: animal.group.position.z,
          heading: animal.group.rotation.y,
          tall: species.bulk.tall * species.size * species.scale,
          reach: species.bulk.reach * species.size * species.scale,
          girth: species.bulk.girth * species.size * species.scale,
        })),
      );
      const body = hit === null ? undefined : actors[hit];
      const moves = selected === null ? [] : game.legalFrom(selected);
      const goal = [body?.square, square].find((at) => moves.some((move) => move.to === at));
      if (goal !== undefined && goal !== null && selected !== null) {
        if (moves.some((move) => move.to === goal && move.promotion)) {
          promoting = { from: selected, to: goal };
          changed();
        } else play({ from: selected, to: goal });
        return;
      }
      const own = [body, square === null ? undefined : troupe.at(square)].find(
        (actor) => actor?.side === mine(),
      );
      const chosen = own && (hinted || own.square !== selected) ? own : null;
      chosen?.beast.perk();
      select(chosen?.square ?? null);
    },
    state: () => {
      const status = game.status();
      const taken: Record<Team, HudState["taken"][Team][number][]> = { pride: [], outcast: [] };
      for (const move of game.history)
        if (move.captured)
          taken[teamOf(move.side === "white" ? "black" : "white")].push(move.captured);
      return {
        phase,
        team,
        level,
        turn: game.turn === mine() ? "you" : "rival",
        thinking: thinking && !onStage,
        busy: onStage !== null,
        check: status.kind === "check" ? (status.turn === mine() ? "you" : "rival") : null,
        result: result(),
        moves: game.history.map((move) => move.san),
        taken,
        canUndo: phase !== "title" && game.history.some((move) => move.side === mine()),
        canHint: yourTurn(),
        promoting: promoting !== null,
        pace: habits.pace,
      };
    },
    update: (dt, camera, pixels) => {
      const swift = dt * SPEED[habits.pace];
      thought += dt;
      asides = asides.filter((script) => !script.next(swift).done);
      if (onStage?.next(swift).done) {
        onStage = playing = null;
        over();
        changed();
      }
      if (thinking && reply && !onStage && thought > LEAST_THOUGHT) {
        thinking = false;
        play(reply);
      }
      blood.update(swift);
      watch();
      for (const beast of troupe.bodies()) {
        beast.update(onStage ? swift : dt);
        beast.animal.face(camera, pixels);
      }
    },
  };
}
