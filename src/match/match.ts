import * as THREE from "three/webgpu";
import { turnBetween } from "../animals/blend.ts";
import type { Cast } from "../animals/cast.ts";
import { pickBody } from "../board/pick.ts";
import { squareCenter } from "../board/squares.ts";
import { attackersOf, controlMap } from "../chess/attacks.ts";
import { type Game, type SavedGame, createGame, restoreGame } from "../chess/game.ts";
import { type Opponent, SearchCancelled, createOpponent } from "../chess/opponent.ts";
import type { Habits } from "../keepsake.ts";
import type { DrawReason, Move, MoveChoice, PromotionKind, Side } from "../chess/rules.ts";
import { type Script, buried, grown } from "../fights/scene.ts";
import { createBlood } from "../render/blood.ts";
import type { BoardView } from "../render/contracts.ts";
import type { Contest, HudState, Pace, Team } from "../ui/hud.ts";
import { type Farewell, farewellTo } from "./farewell.ts";
import { createMoods, gazeAt } from "./moods.ts";
import { type Stagecraft, execute, haste, perform } from "./moves.ts";
import { outlineOf } from "./outline.ts";
import { type Actor, createTroupe, frontOf } from "./troupe.ts";

export interface Save extends Contest {
  game: SavedGame;
}

export interface Audience {
  changed: () => void;
  keep: (save: Save | null) => void;
  mourn: (farewell: Farewell) => void;
}

export interface Match {
  greet: (team: Team) => void;
  start: (contest: Contest, parade?: boolean) => void;
  begin: () => void;
  resume: (save: Save) => void;
  quit: () => void;
  undo: () => void;
  hint: () => void;
  taunt: () => void;
  promote: (kind: PromotionKind | null) => void;
  press: (ray: THREE.Ray, square: number | null) => void;
  notice: (point: THREE.Vector3 | null) => void;
  point: (ray: THREE.Ray | null, square: number | null) => boolean;
  actors: () => readonly Actor[];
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
const LONGEST_STEP = 1 / 30;
const ASTRAY = 0.3;
const ASKEW = 0.3;
const ARRIVAL = 1.5;
const CURIOUS = 3.4;
const REVIEW = { near: 7, curious: 8, ahead: 0.88 };
const TRACE = 1.6;
const LIGHTING = 14;
const PICKED = 0.55;
const sideOf = (team: Team): Side => (team === "pride" ? "white" : "black");
const teamOf = (side: Side): Team => (side === "white" ? "pride" : "outcast");

export function createMatch(
  scene: THREE.Scene,
  board: BoardView,
  cast: Cast,
  habits: Habits,
  { changed, keep, mourn }: Audience,
  opponent: Opponent = createOpponent(),
): Match {
  const troupe = createTroupe(scene, cast);
  const blood = createBlood(board);
  scene.add(blood.mesh);
  let game: Game = createGame();
  let phase: HudState["phase"] = "title";
  let { team, level, own } = habits;
  let selected: number | null = null;
  let hinted = false;
  let promoting: { from: number; to: number } | null = null;
  let thinking = false;
  let reply: MoveChoice | null = null;
  let thought = 0;
  let onStage: Script | null = null;
  let playing: Move | null = null;
  let players: (Actor | undefined)[] = [];
  let trace = 0;
  let noticed: THREE.Vector3 | null = null;
  let pointed: Actor | undefined;
  let aimed: number | null = null;
  const moods = createMoods(
    troupe,
    (actor) => players.includes(actor) || actor.square === playing?.to,
    board.weather.sky,
  );
  let asides: Script[] = [];
  let parade: Actor[] | null = null;
  let taunting = false;
  let greeting: { king: Actor; wait: number } | null = null;

  const craft: Stagecraft = {
    troupe,
    board,
    blood,
    aside: (script) => {
      script.next();
      asides.push(script);
    },
    startle: moods.startle,
    boast: moods.boast,
  };

  const mine = () => sideOf(team);
  const watched = () => own !== null;
  const yourTurn = () =>
    phase === "playing" &&
    !watched() &&
    !parade &&
    game.turn === mine() &&
    !onStage &&
    !game.isOver();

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

  const choose = () => {
    board.setChosen([aimed, selected].filter((square) => square !== null));
  };

  const select = (square: number | null) => {
    selected = square;
    hinted = false;
    light();
    choose();
    changed();
  };

  const over = () => {
    if (!game.isOver()) return;
    phase = "over";
    moods.hush();
    keep(null);
    const status = game.status();
    if (status.kind === "checkmate") moods.finish(status.winner);
  };

  const heed = () => {
    moods.read(game.position);
    const king = game.status().kind === "check" ? troupe.kingOf(game.turn) : undefined;
    const hunter = king && moods.focusOf(king);
    if (!hunter) return;
    king.beast.perk();
    king.beast.say("alarm");
    moods.boast(hunter, false);
  };

  function* stageMove(move: Move): Script {
    players = [move.from, move.castling?.rookFrom ?? move.from].map((square) => troupe.at(square));
    yield* perform(move, craft);
    heed();
    const { kind } = game.status();
    const king = troupe.kingOf(game.turn);
    if (kind !== "checkmate" || !king) return;
    moods.hush();
    const [from] = attackersOf(game.position, king.square);
    const hunter = from === undefined ? undefined : troupe.at(from);
    if (!hunter) return;
    players = [hunter];
    playing = null;
    yield* execute(hunter, king, craft, (vigil) => {
      mourn(farewellTo(king, hunter, vigil, troupe));
    });
  }

  const think = (tries = 2) => {
    const skill = game.turn === mine() ? own : level;
    if (skill === null || game.isOver()) return;
    thinking = true;
    thought = 0;
    reply = null;
    opponent.choose(game.save(), skill).then(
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

  const settle = () => {
    onStage = playing = promoting = greeting = null;
    players = [];
    asides = [];
    board.thicket.part();
    board.partCanopy(null);
    troupe.settle();
  };

  const safely = (scene: () => void) => {
    try {
      scene();
    } catch (reason) {
      console.error(reason);
      settle();
      troupe.arrange(game.position.pieces());
      over();
      changed();
    }
  };

  const play = (choice: MoveChoice) => {
    selected = aimed = null;
    promoting = null;
    choose();
    const move = game.play(choice);
    keep(game.isOver() ? null : { team, level, own, game: game.save() });
    board.setGlow([]);
    board.setControl(controlMap(game.position));
    if (habits.pace === "instant") {
      safely(() => {
        asides = [];
        troupe.arrange(game.position.pieces());
        if (watched() || game.turn === mine()) {
          board.setGlow([move.from, move.to], move.captured ? [move.to] : []);
          trace = TRACE;
        }
        troupe.at(move.to)?.beast.say(move.captured ? "threat" : "mutter", 0.6);
        heed();
        over();
      });
    } else {
      playing = move;
      onStage = stageMove(move);
      safely(() => onStage?.next());
    }
    think();
    changed();
  };

  const open = (next: Game, parading = false) => {
    opponent.cancel();
    game = next;
    moods.hush();
    thinking = false;
    reply = null;
    settle();
    pointed = undefined;
    aimed = null;
    phase = "playing";
    troupe.arrange(game.position.pieces());
    parade = parading ? troupe.actors().filter(({ kind }) => kind === "king") : null;
    board.setControl(controlMap(game.position));
    heed();
    select(null);
    think();
    over();
    changed();
  };

  const spot = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const regroup = () => {
    const { gone, back } = troupe.match(game.position.pieces());
    for (const actor of gone) {
      troupe.dismiss(actor);
      craft.aside(buried(actor.beast, board));
    }
    for (const actor of troupe.actors()) {
      const { x, z } = squareCenter(actor.square);
      const { x: ahead, z: aside } = actor.beast.goalOr(spot);
      const long = Math.hypot(ahead - x, aside - z);
      const askew = Math.abs(turnBetween(actor.beast.bearing(), frontOf(actor)));
      if (long > ASTRAY || askew > ASKEW)
        actor.beast.walkTo(x, z, frontOf(actor), Math.max(2, haste(actor.beast, long)));
    }
    for (const piece of back) craft.aside(grown(troupe.recruit(piece).beast, board));
  };

  const spots = new Map<Actor, THREE.Vector3>();
  const nearestRival = (actor: Actor) => {
    const here = actor.beast.animal.group.position;
    let nearest = Infinity;
    let rival: Actor | undefined;
    for (const other of troupe.actors()) {
      if (other.side === actor.side) continue;
      const far = other.beast.animal.group.position.distanceTo(here);
      if (far < nearest) [nearest, rival] = [far, other];
    }
    return rival;
  };
  const watch = () => {
    const hero = playing ? troupe.at(playing.to) : players[0];
    const fighting = onStage !== null && playing?.captured !== null;
    for (const actor of troupe.actors()) {
      if (fighting && actor === hero) continue;
      const gaze = spots.get(actor) ?? new THREE.Vector3();
      spots.set(actor, gaze);
      const curious =
        noticed &&
        !hero &&
        noticed.distanceTo(actor.beast.animal.group.position) < (parade ? REVIEW.curious : CURIOUS);
      if (curious && moods.feelingOf(actor) === "calm") {
        actor.beast.watch(gaze.copy(noticed!));
        continue;
      }
      const target =
        (hero === actor ? undefined : hero) ?? moods.focusOf(actor) ?? nearestRival(actor);
      actor.beast.watch(target ? gazeAt(target, gaze) : null);
    }
    for (const actor of spots.keys()) if (!troupe.actors().includes(actor)) spots.delete(actor);
  };

  const review = (camera: THREE.PerspectiveCamera, waiting: readonly Actor[]) => {
    noticed = camera.getWorldPosition(eye);
    camera.getWorldDirection(ahead);
    parade = waiting.filter(({ beast }) => {
      beast.at("head", spot).sub(camera.position);
      if (spot.length() > REVIEW.near || spot.normalize().dot(ahead) < REVIEW.ahead) return true;
      beast.roar();
      return false;
    });
  };

  const bodyAt = (ray: THREE.Ray) => {
    const actors = troupe.actors();
    const hit = pickBody(
      ray,
      actors.map(({ beast }) => outlineOf(beast)),
    );
    return hit === null ? undefined : actors[hit];
  };
  const on = (square: number | null) => (square === null ? undefined : troupe.at(square));

  const goalAt = (body: Actor | undefined, square: number | null) => {
    const moves = selected === null ? [] : game.legalFrom(selected);
    return [body?.square, square].find((at) => moves.some((move) => move.to === at)) ?? null;
  };
  const ownAt = (body: Actor | undefined, square: number | null) =>
    [body, on(square)].find((actor) => actor?.side === mine());
  const shine = (dt: number) => {
    const [under, chosen] = [on(aimed)?.beast, on(selected)?.beast];
    for (const beast of troupe.bodies()) {
      const { wear } = beast.animal;
      const wanted = beast === under ? 1 : beast === chosen ? PICKED : 0;
      wear.lit += (wanted - wear.lit) * (1 - Math.exp(-dt * LIGHTING));
    }
  };

  const naming = (): HudState["pointed"] => {
    if (phase !== "playing" || onStage) return null;
    if (!pointed || !troupe.actors().includes(pointed)) return null;
    return { kind: pointed.kind, team: teamOf(pointed.side) };
  };

  const result = (): HudState["result"] => {
    const status = game.status();
    if (phase !== "over") return null;
    if (status.kind === "checkmate")
      return { winner: status.winner === mine() ? "you" : "rival", how: "Checkmate" };
    if (status.kind === "draw") return { winner: null, how: DRAWS[status.reason] };
    return { winner: null, how: "Stalemate" };
  };

  const advance = (dt: number) => {
    const swift = dt * SPEED[habits.pace];
    thought += dt;
    safely(() => {
      asides = asides.filter((script) => !script.next(swift).done);
      if (!onStage?.next(swift).done) return;
      onStage = playing = null;
      players = [];
      if (watched()) thought = 0;
      over();
      changed();
    });
    if (phase === "playing" && !onStage && !thinking) think();
    if (thinking && reply && !onStage && !parade && thought > LEAST_THOUGHT) {
      const answer = reply;
      thinking = false;
      reply = null;
      safely(() => {
        play(answer);
      });
    }
    if (trace > 0 && (trace -= dt) <= 0 && selected === null) board.setGlow([]);
    if (greeting && (greeting.wait -= dt) < 0) {
      greeting.king.beast.roar();
      greeting = null;
    }
    blood.update(swift);
    moods.update(dt);
    if (taunting !== moods.isTaunting()) {
      taunting = !taunting;
      changed();
    }
    watch();
    for (const beast of troupe.bodies()) beast.update(onStage ? swift : dt);
  };

  troupe.arrange(game.position.pieces());

  return {
    greet: (chosen) => {
      const king = troupe.kingOf(sideOf(chosen));
      if (phase !== "title" || !king) return;
      greeting = { king, wait: ARRIVAL };
    },
    start: (contest, parading = false) => {
      ({ team, level, own } = contest);
      open(createGame(), parading);
      keep({ team, level, own, game: game.save() });
    },
    begin: () => {
      if (!parade) return;
      parade = null;
      noticed = null;
      thought = 0;
      changed();
    },
    resume: (save) => {
      ({ team, level, own } = save);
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
      if (phase === "title" || watched() || game.history.length === 0) return;
      opponent.cancel();
      thinking = false;
      reply = null;
      settle();
      game.undo();
      if (game.turn !== mine() && game.history.length > 0) game.undo();
      phase = "playing";
      regroup();
      heed();
      board.setControl(controlMap(game.position));
      keep({ team, level, own, game: game.save() });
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
          choose();
          board.setGlow([move.from, move.to], move.captured ? [move.to] : []);
          changed();
        },
        () => undefined,
      );
    },
    taunt: () => {
      if (phase !== "playing" || parade || game.isOver()) return;
      if (moods.isTaunting()) moods.hush();
      else moods.taunt(watched() ? null : mine());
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
      const body = bodyAt(ray);
      const goal = goalAt(body, square);
      if (goal !== null && selected !== null) {
        if (game.legalFrom(selected).some((move) => move.to === goal && move.promotion)) {
          promoting = { from: selected, to: goal };
          changed();
        } else play({ from: selected, to: goal });
        return;
      }
      const own = ownAt(body, square);
      const chosen = own && (hinted || own.square !== selected) ? own : null;
      chosen?.beast.perk();
      chosen?.beast.say("mutter", 0.6);
      select(chosen?.square ?? null);
    },
    notice: (point) => {
      noticed = point;
    },
    point: (ray, square) => {
      const body = ray ? bodyAt(ray) : undefined;
      const under = ray && yourTurn() && !promoting;
      const aim = under ? (goalAt(body, square) ?? ownAt(body, square)?.square ?? null) : null;
      if (aim !== aimed) {
        aimed = aim;
        choose();
      }
      const found = ray ? (body ?? on(square)) : undefined;
      if (found !== pointed) {
        pointed = found;
        changed();
      }
      return aimed !== null;
    },
    actors: troupe.actors,
    state: () => {
      const status = game.status();
      const taken: Record<Team, HudState["taken"][Team][number][]> = { pride: [], outcast: [] };
      for (const move of game.history)
        if (move.captured)
          taken[teamOf(move.side === "white" ? "black" : "white")].push(move.captured);
      return {
        phase,
        parading: parade !== null,
        taunting,
        team,
        level,
        own,
        turn: game.turn === mine() ? "you" : "rival",
        thinking: thinking && !onStage && !parade,
        busy: onStage !== null,
        check: status.kind === "check" ? (status.turn === mine() ? "you" : "rival") : null,
        result: result(),
        moves: game.history.map((move) => move.san),
        taken,
        canUndo:
          phase !== "title" && !watched() && game.history.some((move) => move.side === mine()),
        canHint: yourTurn(),
        promoting: promoting !== null,
        pointed: naming(),
        pace: habits.pace,
      };
    },
    update: (dt, camera, pixels) => {
      if (parade) review(camera, parade);
      const steps = Math.max(1, Math.ceil((dt * SPEED[habits.pace]) / LONGEST_STEP));
      for (let i = 0; i < steps; i++) advance(dt / steps);
      shine(dt);
      for (const { animal } of troupe.bodies()) animal.face(camera, pixels);
    },
  };
}
