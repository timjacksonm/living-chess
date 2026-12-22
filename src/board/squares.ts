export const SQUARE_SIZE = 2;

const KNIGHT = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
] as const;

const onBoard = (file: number, row: number) => file >= 0 && file < 8 && row >= 0 && row < 8;

export function squareAt(x: number, z: number): number | null {
  const file = Math.floor(x / SQUARE_SIZE + 4);
  const row = Math.floor(z / SQUARE_SIZE + 4);
  return onBoard(file, row) ? row * 8 + file : null;
}

export function squareCenter(square: number): { x: number; z: number } {
  return {
    x: ((square % 8) - 3.5) * SQUARE_SIZE,
    z: (Math.floor(square / 8) - 3.5) * SQUARE_SIZE,
  };
}

export function knightReach(square: number): number[] {
  const file = square % 8;
  const row = Math.floor(square / 8);
  return KNIGHT.filter(([across, down]) => onBoard(file + across, row + down)).map(
    ([across, down]) => (row + down) * 8 + file + across,
  );
}
