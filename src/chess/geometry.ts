export const WHITE = 0;
export const BLACK = 1;

export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

export const DIRECTIONS = Int8Array.of(-8, 8, -1, 1, -9, -7, 7, 9);
export const FIRST_DIAGONAL = 4;

const DIRECTION_STEPS: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const KNIGHT_STEPS: readonly (readonly [number, number])[] = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

export interface Leaps {
  readonly targets: Uint8Array;
  readonly counts: Uint8Array;
}

function onBoard(row: number, file: number): boolean {
  return row >= 0 && row < 8 && file >= 0 && file < 8;
}

function leaps(steps: readonly (readonly [number, number])[]): Leaps {
  const targets = new Uint8Array(512);
  const counts = new Uint8Array(64);
  for (let square = 0; square < 64; square++) {
    let count = 0;
    for (const [rows, files] of steps) {
      const row = (square >> 3) + rows;
      const file = (square & 7) + files;
      if (onBoard(row, file)) targets[square * 8 + count++] = row * 8 + file;
    }
    counts[square] = count;
  }
  return { targets, counts };
}

export const KNIGHT_LEAPS = leaps(KNIGHT_STEPS);
export const KING_LEAPS = leaps(DIRECTION_STEPS);

export const RAY_LENGTH = new Uint8Array(512);
export const ALIGNED = new Uint8Array(4096);
export const DISTANCE = new Uint8Array(4096);

for (let square = 0; square < 64; square++) {
  DIRECTION_STEPS.forEach(([rows, files], direction) => {
    let row = (square >> 3) + rows;
    let file = (square & 7) + files;
    let length = 0;
    while (onBoard(row, file)) {
      ALIGNED[square * 64 + row * 8 + file] = 1;
      length++;
      row += rows;
      file += files;
    }
    RAY_LENGTH[square * 8 + direction] = length;
  });
  for (let other = 0; other < 64; other++) {
    DISTANCE[square * 64 + other] = Math.max(
      Math.abs((square >> 3) - (other >> 3)),
      Math.abs((square & 7) - (other & 7)),
    );
  }
}

export function squareName(square: number): string {
  return String.fromCharCode(97 + (square & 7)) + String(8 - (square >> 3));
}

export function squareNamed(name: string): number {
  if (!/^[a-h][1-8]$/.test(name)) throw new Error(`Not a square: ${name}`);
  return (8 - Number(name[1])) * 8 + name.charCodeAt(0) - 97;
}
